import { sql } from 'kysely';
import type { AiGateway } from '../ai/gateway';
import { runFollowUps, runInterviewReminders } from '../services/applications';
import { runMatchAlerts } from '../services/jobAlerts';
import { runCategoryDiscovery } from '../jobs/boards/discover';
import type { BoardSorter } from '../jobs/boards/aiSort';
import { runJobMatching } from '../jobs/matching/run';
import { runBoardAiSort } from '../jobs/boards/aiSortRun';
import { runBoardFetch } from '../jobs/boards/fetchRun';
import type { BoardFetch } from '../jobs/boards/sources';
import { purgePushMessages, runWeeklyDigest, sendDuePushes } from '../services/push';
import { runKbCandidates } from '../services/kbCandidates';
import { purgeEvents, purgeSecurityEvents } from '../services/events';
import { expireEndedGrants } from '../services/plan';
import { purgeNotifications, runClosingAlerts } from '../services/notifications';
import { computeSkillTrends } from '../services/skillsExplorer';
import type { ForgetAnalytics } from '../services/analyticsErasure';
import { purgeDeletedAccounts, purgeExpiredExports } from '../services/privacy';
import { exportAuditDay } from '../services/admin/audit';
import type { Database } from '../db/database';
import { createFlags } from '../flags/flags';
import type { Logger } from '../observability/logger';
import { cleanupOutbox } from '../outbox/outbox';
import type { EventPublisher } from '../pipeline/events';
import type { MaintenanceJob } from '../queue/envelope';
import type { PushPort } from '../push/push';
import type { StoragePort } from '../storage/storage';
import { sweepStuckGenerations } from '../services/generations';
import { sweepStuckParses } from '../services/resumeParse';
import { purgeDocuments, TRASH_DAYS } from '../services/resumes';
import { purgeTeasers } from '../services/teaser';
import { sweepDocuments } from '../services/files';
import { sweepOrphanUploads, type UploadDeps } from '../services/uploads';
import { cleanupSchedulerRuns } from './scheduler';

/**
 * The maintenance jobs (P6-06). Each is idempotent: running one twice for a window changes nothing
 * the second time. Jobs whose data does not exist yet say so in the log rather than pretend.
 */
export interface JobDeps {
  db: Database;
  log: Logger;
  publisher: EventPublisher;
  generationTimeoutSeconds: number;
  /** How long a run may wait in the queue before the sweep fails it; defaults to the run timeout. */
  generationQueueTimeoutSeconds?: number;
  /** P7: storage for the orphan sweep and the anonymous purge. */
  uploads?: UploadDeps & { anonymousBucket: string };
  /** P9-07: the KB candidates job asks the fast tier. Without it, the job does nothing. */
  gateway?: AiGateway;
  /** P10-03: the trash purge deletes exported files by reference. Without storage it does nothing. */
  documents?: { storage: StoragePort; exportsBucket: string };
  /** Deletes a purged account's analytics (toreview §322). */
  forgetAnalytics?: ForgetAnalytics;
  /** P12-02: the bucket the nightly audit export writes to (Object Lock at X-05). */
  auditBucket?: string;
  /** Null where push is off: what's due is closed as `off`, so it doesn't wait for ever. */
  push?: PushPort | null;
  /** Job boards (toreview §288): the board fetch. Without it the fetch does nothing (BOARD_FETCH off). */
  boards?: { fetchBoard: BoardFetch } | null;
  /** The AI sort of generic-title board jobs (toreview §289); null where BOARD_AI_SORT is off. */
  boardSorter?: BoardSorter | null;
  /** The clock, injectable so the 30-day boundary can be tested (day 29 kept, day 31 gone). */
  now?: () => Date;
}

export async function runMaintenanceJob(job: MaintenanceJob, deps: JobDeps): Promise<number> {
  const { db, log } = deps;
  switch (job) {
    case 'generation_sweep':
      {
      const queued = deps.generationQueueTimeoutSeconds ?? deps.generationTimeoutSeconds;
      // Resume parses ride the same sweep and limits: a crashed parse must not read for ever.
      const parses = await sweepStuckParses(db, deps.generationTimeoutSeconds, queued, log).catch(() => 0);
      return parses + (await sweepStuckGenerations(db, deps.publisher, deps.generationTimeoutSeconds, queued, log));
    }
    case 'upload_orphan_sweep':
      return deps.uploads ? (await sweepOrphanUploads(deps.uploads)) + (await sweepDocuments(deps.uploads)) : 0;
    case 'anonymous_upload_purge':
      return deps.uploads ? purgeTeasers({ db, storage: deps.uploads.storage, anonymousBucket: deps.uploads.anonymousBucket }) : 0;
    case 'outbox_cleanup':
      return (await cleanupOutbox(db)) + (await cleanupSchedulerRuns(db));
    case 'trash_purge': {
      // §7.11: 30 days in the trash, then a hard purge; files by reference, never a lifecycle rule.
      if (!deps.documents) {
        log.warn({ event: 'maintenance.skipped', job }, 'trash purge needs storage to delete exported files; skipped');
        return 0;
      }
      const documents = deps.documents;
      const cutoff = new Date((deps.now?.() ?? new Date()).getTime() - TRASH_DAYS * 24 * 3600 * 1000);
      const due = await db.withSystem('maintenance: find resumes past the 30-day trash', (tx) => tx.selectFrom('resumes').select('id').where('trashed_at', '<', cutoff).limit(500).execute());
      // One at a time: a file that won't delete keeps its own resume for tomorrow, not everyone's.
      let purged = 0;
      for (const { id } of due) {
        purged += await db.withSystem('maintenance: purge a resume past the 30-day trash', (tx) => purgeDocuments(tx, documents, [id])).catch((error: unknown) => {
          log.error({ event: 'privacy.purge_failed', errorName: error instanceof Error ? error.name : typeof error }, 'a trashed resume was not purged; it is tried again tomorrow');
          return 0;
        });
      }
      return purged;
    }
    case 'closing_alerts':
      return runClosingAlerts(db, log, deps.now?.());
    case 'application_follow_ups':
      return runFollowUps(db, deps.now?.());
    case 'interview_reminders':
      return runInterviewReminders(db, deps.now?.());
    case 'match_alerts':
      return runMatchAlerts(db, log, deps.now?.());
    case 'push_send':
      return sendDuePushes({ db, log, push: deps.push ?? null }, deps.now?.());
    case 'push_purge':
      return purgePushMessages(db, deps.now?.());
    case 'weekly_digest':
      return runWeeklyDigest(db, deps.now?.());
    case 'notification_purge':
      return purgeNotifications(db, deps.now?.());
    case 'event_purge':
      return (await purgeEvents(db, deps.now?.())) + (await purgeSecurityEvents(db, deps.now?.()));
    case 'jobs_cache_expiry': {
      const result = await db.withSystem('maintenance: delete expired job listings', (tx) =>
        tx.deleteFrom('jobs_cache').where('expires_at', '<', sql<Date>`now()`).executeTakeFirst(),
      );
      return Number(result.numDeletedRows);
    }
    case 'kb_candidates':
      return deps.gateway ? runKbCandidates({ db, gateway: deps.gateway, log }) : 0;
    case 'audit_export':
      // P12-02: yesterday's audit rows, one object per day; re-running a day rewrites the same object.
      return deps.documents && deps.auditBucket ? exportAuditDay({ db, storage: deps.documents.storage, bucket: deps.auditBucket }) : 0;
    case 'account_purge': {
      // P12-11: deleted accounts and expired export archives; files by reference, never a lifecycle rule.
      if (!deps.documents || !deps.uploads) {
        log.warn({ event: 'maintenance.skipped', job }, 'account purge needs storage to delete files; skipped');
        return 0;
      }
      const privacyDeps = { db, storage: deps.documents.storage, exportsBucket: deps.documents.exportsBucket, uploadsBucket: deps.uploads.bucket, log, ...(deps.forgetAnalytics ? { forgetAnalytics: deps.forgetAnalytics } : {}) };
      return (await purgeDeletedAccounts(privacyDeps)) + (await purgeExpiredExports(privacyDeps));
    }
    case 'comp_expiry':
      return expireEndedGrants(db);
    case 'board_fetch':
      return deps.boards ? runBoardFetch({ db, log, fetchBoard: deps.boards.fetchBoard }) : 0;
    case 'job_matching':
      // toreview §290: stored per-user matches over board jobs; no model call, so it runs everywhere.
      return runJobMatching({ db, log, ...(deps.now ? { now: deps.now() } : {}) });
    case 'board_ai_sort':
      // Its senders call the model outside the gateway, so the emergency switch is read here (audit M30).
      return deps.boardSorter && (await createFlags(db).isEnabled('ai')) ? runBoardAiSort({ db, log, sorter: deps.boardSorter }) : 0;
    case 'category_discovery':
      return runCategoryDiscovery(db, log, deps.now?.());
    case 'trending':
      // §7.14: anonymous aggregates only, each at or above the threshold (P11-07).
      return computeSkillTrends(db);
    case 'eval_nightly': {
      const owner = 'X-11 (until then the golden set runs on demand: pnpm eval)';
      log.info({ event: 'maintenance.not_built', job, owner }, `nothing to do until ${owner}`);
      return 0;
    }
  }
}
