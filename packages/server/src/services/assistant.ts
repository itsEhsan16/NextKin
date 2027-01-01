import { LlmError } from '../ai/types';
import { greetingAnswer } from '@nextkin/shared/assistant/answers';
import { greetingKind, REFUSAL_LINE, type GreetingKind } from '@nextkin/shared/assistant/domain';
import type { AssistantAttachment, AssistantMessage } from '@nextkin/shared/models/assistant';
import { sql } from 'kysely';

import type { AssistantBrain, Turn } from '../assistant/brain';
import type { Database, Identity } from '../db/database';
import { errors } from '../http/errors';
import type { Logger } from '../observability/logger';
import { attachmentsFor, contextFor, MAX_ATTACHED } from './assistantContext';
import { currentSession, titleFor, toMessage, UUID } from './assistantThreads';
import { chargeDaily, refundDaily } from './quotas';
import { requireAiConsent } from './consent';

export { clearConversation, getConversation, getMessage, listThreads, openThread, startNew, titleFor } from './assistantThreads';

/**
 * The AI career assistant (ImBackendImplementationPlan P11-09; V2 §7.16). Read and advise only:
 * nothing here writes a resume, the profile or any other user data; the only writes are the chat
 * itself and the day's message count.
 *
 * A greeting or a thank-you ("Hi", "thanks!") is answered at once with a short hello: no model call,
 * and it does not count (owner, 2026-10-18; toreview §109). Any other message is counted first (the
 * daily cap, atomically; a refused one counts too, as the mock's meter does), then classified by the
 * fast tier. An out-of-scope message gets the fixed refusal at once, with no further model call. An
 * in-scope one is answered against the open document's context (its text, never a contact field or
 * the user's name; the requirement ledger included) and the last few turns, streamed into the reply
 * row, which the client reads as it grows (`GET /assistant/messages/{id}`).
 */

export interface AssistantDeps {
  db: Database;
  brain: AssistantBrain;
  log: Logger;
  /** Replies still being written, so a test (or a draining process) can wait for them. */
  pending?: Set<Promise<void>>;
}

type Attached = Pick<AssistantAttachment, 'kind' | 'id'>;

/** This message's attachments, then the earlier ones, each once. */
function inPlay(now: readonly Attached[], earlier: readonly Attached[]): Attached[] {
  const seen = new Set<string>();
  return [...now, ...earlier].filter(({ kind, id }) => !seen.has(`${kind}:${id}`) && seen.add(`${kind}:${id}`)).slice(0, MAX_ATTACHED);
}

const HISTORY_TURNS = 6;
const TURN_CHARS = 1500;
const FLUSH_MS = 250;

export async function sendMessage(
  deps: AssistantDeps,
  identity: Identity,
  input: { text: string; resumeId?: string; attachments?: AssistantAttachment[] },
): Promise<{ user: AssistantMessage; reply: AssistantMessage }> {
  const { db, brain } = deps;
  await db.withUser(identity, (tx) => requireAiConsent(tx, identity.userId)); // P12-12, before the message counts
  const greeting = greetingKind(input.text);
  if (greeting) return answerGreeting(db, identity, input, greeting);
  await db.withUser(identity, (tx) => chargeDaily(tx, identity.userId, 'assistant_message'));

  const { session, previous, earlier } = await db.withUser(identity, async (tx) => {
    const session = await currentSession(tx, identity.userId);
    const recent = await tx
      .selectFrom('chat_messages')
      .select(['role', 'content', 'attachments', 'context_resume_id'])
      .where('session_id', '=', session.id)
      .where('status', '=', 'complete')
      .where('refusal', 'is', null)
      .orderBy('created_at', 'desc')
      .limit(HISTORY_TURNS)
      .execute();
    // History is truncated: the last few turns, each cut to a paragraph.
    const previous: Turn[] = recent.reverse().map((m) => ({ role: m.role as Turn['role'], text: m.content.slice(0, TURN_CHARS) }));
    // What came with the last few messages still counts: "make it shorter" is about that (audit H10).
    const earlier = [...recent].reverse().flatMap((m): Attached[] => [...(m.context_resume_id ? [{ kind: 'resume' as const, id: m.context_resume_id }] : []), ...((m.attachments ?? []) as unknown as Attached[])]);
    return { session, previous, earlier };
  });

  let verdict: Awaited<ReturnType<AssistantBrain['classify']>>;
  try {
    const hasAttachment = Boolean(input.resumeId) || Boolean(input.attachments?.length);
    verdict = await brain.classify({ text: input.text, previous, userId: identity.userId, hasAttachment });
  } catch (error) {
    // The message was never answered, so it does not count.
    await db.withUser(identity, (tx) => refundDaily(tx, identity.userId, 'assistant_message'));
    deps.log.warn({ event: 'assistant.classify_failed', errorName: error instanceof Error ? error.name : typeof error }, 'assistant classifier failed');
    throw errors.unavailable('The assistant is not available right now. Try again in a moment.');
  }

  const resumeId = input.resumeId && UUID.test(input.resumeId) ? input.resumeId : undefined;
  const written = await db.withUser(identity, async (tx) => {
    const things = verdict.inScope ? inPlay([...(resumeId ? [{ kind: 'resume' as const, id: resumeId }] : []), ...(input.attachments ?? [])], earlier) : [];
    // One resume is the open document, with its score; the rest are read as text.
    const openId = things.find((t) => t.kind === 'resume')?.id;
    const context = openId ? await contextFor(tx, identity.userId, openId) : null;
    const attached = await attachmentsFor(tx, identity.userId, things.filter((t) => !(context && t.kind === 'resume' && t.id === openId)));
    const contextResumeId = context && openId === resumeId ? resumeId : undefined;
    const user = await tx
      .insertInto('chat_messages')
      .values({
        session_id: session.id,
        user_id: identity.userId,
        role: 'user',
        content: input.text,
        status: 'complete',
        context_resume_id: contextResumeId ?? null,
        attachments: input.attachments?.length ? JSON.stringify(input.attachments) : null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    const reply = await tx
      .insertInto('chat_messages')
      .values({
        session_id: session.id,
        user_id: identity.userId,
        role: 'assistant',
        content: verdict.inScope ? '' : REFUSAL_LINE,
        status: verdict.inScope ? 'streaming' : 'complete',
        // §7.16: a refusal is logged by topic class only.
        refusal: verdict.inScope ? null : 'off_topic',
        classification: JSON.stringify({ inScope: verdict.inScope, topic: verdict.topic }),
        context_resume_id: contextResumeId ?? null,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await tx
      .updateTable('chat_sessions')
      .set({ title: session.title ?? titleFor(input.text), updated_at: sql`now()` })
      .where('id', '=', session.id)
      .execute();
    return { user, reply, context, attached };
  });

  if (verdict.inScope && verdict.topic) {
    const job = streamReply(deps, identity, written.reply.id, { text: input.text, previous, userId: identity.userId, topic: verdict.topic, context: written.context, attached: written.attached });
    deps.pending?.add(job);
    void job.finally(() => deps.pending?.delete(job));
  }
  return { user: toMessage(written.user), reply: toMessage(written.reply) };
}

/** A greeting: both turns written complete at once, with the hello; nothing counted, no model. */
async function answerGreeting(db: Database, identity: Identity, input: { text: string; resumeId?: string; attachments?: AssistantAttachment[] }, kind: GreetingKind): Promise<{ user: AssistantMessage; reply: AssistantMessage }> {
  const resumeId = input.resumeId && UUID.test(input.resumeId) ? input.resumeId : undefined;
  return db.withUser(identity, async (tx) => {
    const session = await currentSession(tx, identity.userId);
    const context = resumeId ? await contextFor(tx, identity.userId, resumeId) : null;
    const contextResumeId = context ? resumeId : null;
    const user = await tx
      .insertInto('chat_messages')
      .values({ session_id: session.id, user_id: identity.userId, role: 'user', content: input.text, status: 'complete', context_resume_id: contextResumeId, attachments: input.attachments?.length ? JSON.stringify(input.attachments) : null })
      .returningAll()
      .executeTakeFirstOrThrow();
    const reply = await tx
      .insertInto('chat_messages')
      .values({
        session_id: session.id,
        user_id: identity.userId,
        role: 'assistant',
        content: greetingAnswer(kind, context ?? undefined),
        status: 'complete',
        classification: JSON.stringify({ inScope: true, topic: 'product', greeting: kind }),
        context_resume_id: contextResumeId,
      })
      .returningAll()
      .executeTakeFirstOrThrow();
    await tx.updateTable('chat_sessions').set({ title: session.title ?? titleFor(input.text), updated_at: sql`now()` }).where('id', '=', session.id).execute();
    return { user: toMessage(user), reply: toMessage(reply) };
  });
}

/** Writes the reply into its row as it grows, a few times a second, then marks it complete. */
async function streamReply(deps: AssistantDeps, identity: Identity, id: string, input: Parameters<AssistantBrain['reply']>[0]): Promise<void> {
  let text = '';
  let flushed = 0;
  let last = Date.now();
  let writing: Promise<unknown> = Promise.resolve();
  const write = (status: 'streaming' | 'complete' | 'failed') =>
    deps.db.withUser(identity, (tx) => tx.updateTable('chat_messages').set({ content: text.slice(0, 20_000), status }).where('id', '=', id).execute());
  try {
    const final = await deps.brain.reply(
      input,
      (delta) => {
        text += delta;
        if (Date.now() - last >= FLUSH_MS && text.length > flushed) {
          last = Date.now();
          flushed = text.length;
          writing = writing.then(() => write('streaming')).catch(() => undefined);
        }
      },
      // A retried attempt streams its answer from the start: what the first one showed goes, so
      // the saved reply is never the first half-answer followed by the second (toreview §260).
      () => {
        text = '';
        flushed = 0;
      },
    );
    await writing;
    // The answer the call finished with is the reply, whatever streamed on the way.
    if (final.text.trim()) text = final.text;
    await write(text.trim() ? 'complete' : 'failed');
  } catch (error) {
    await writing;
    deps.log.warn({ event: 'assistant.reply_failed', errorName: error instanceof Error ? error.name : typeof error, failure: error instanceof LlmError ? error.failure : undefined }, 'assistant reply failed');
    await write('failed').catch(() => undefined);
  }
}
