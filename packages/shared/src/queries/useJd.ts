import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { JdDraft, JdDraftPatch, JdInput } from '../models';
import { JD_FAILURE_REASONS, type JdFailureReason } from '../models/jd';
import { repos } from '../repos';
import { isDailyLimit } from '../tailor/customize';

import { qk } from './keys';
import { track } from './track';

/**
 * Reads a pasted, uploaded or job-board JD into editable fields (V2 §7.5). Write-through: the
 * intake screen navigates straight to the review screen for the draft that comes back, so its
 * detail cache is seeded rather than refetched behind the transition.
 */
export function useExtractJd() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: JdInput) => repos.jd.extract(input),
    onSuccess: (draft, input) => {
      queryClient.setQueryData(qk.jd.detail(draft.id), draft);
      track('job_added', { how: input.source });
    },
    onError: (error) => {
      if (isUnreadableLinkError(error)) track('link_unreadable');
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.jd.all }),
  });
}

/** How often a draft still being read is fetched again (toreview §131). */
export const JD_READING_POLL_MS = 2000;

/**
 * Re-opens a saved extraction: the review screen and a generation both read it (V2 §7.5). While
 * the reading is still running it is fetched again every couple of seconds, so a page opened mid
 * read moves on by itself when it lands (toreview §131).
 */
export function useJdDraft(id: string) {
  return useQuery({
    queryKey: qk.jd.detail(id),
    queryFn: () => repos.jd.get(id),
    enabled: id.length > 0,
    refetchInterval: (query) =>
      query.state.data?.status === 'extracting' ? JD_READING_POLL_MS : false,
  });
}

/**
 * Saves the review screen's edits (V2 §7.5). Optimistic, because the screen moves a skill chip
 * between the required and preferred groups: the chip has to land in the other group under the
 * finger, not after the extraction latency, or the tap reads as dropped.
 */
export function useUpdateJdDraft(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: JdDraftPatch) => repos.jd.update(id, patch),
    onMutate: async (patch) => {
      // First: an in-flight refetch that resolves after the write below would land the
      // pre-edit draft on top of it and snap the chip back.
      await queryClient.cancelQueries({ queryKey: qk.jd.detail(id) });
      const previous = queryClient.getQueryData<JdDraft>(qk.jd.detail(id));
      queryClient.setQueryData<JdDraft>(qk.jd.detail(id), (old) =>
        old ? { ...old, ...patch } : old,
      );
      return { previous };
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(qk.jd.detail(id), context.previous);
    },
    onSuccess: (draft) => {
      queryClient.setQueryData(qk.jd.detail(id), draft);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.jd.all }),
  });
}

/**
 * A resume measured against a job on NextKin (TAILOR 02, toreview §56): the ATS score for that
 * job, its keywords and what to improve. Disabled until both ids are known, so the screen can
 * mount before the resume is picked.
 */
export function useTailorComparison(resumeId: string, jobId: string) {
  return useQuery({
    queryKey: qk.jd.compare(resumeId, jobId),
    queryFn: () => repos.jd.compare(resumeId, jobId),
    enabled: resumeId.length > 0 && jobId.length > 0,
  });
}

/** A job on NextKin as read for a build (BUILD 04b): the extraction the run will read too. */
export function useJobJd(jobId: string) {
  return useQuery({
    queryKey: qk.jd.forJob(jobId),
    queryFn: () => repos.jd.forJob(jobId),
    enabled: jobId.length > 0,
  });
}

/** The job page refused to be read — the site blocks fetching (BUILD 05b). Paste instead. */
export function isUnreadableLinkError(error: unknown): boolean {
  return error instanceof Error && (error as { code?: unknown }).code === 'UNREADABLE_LINK';
}

/** Why a link could not be read, in the server's words: each says what the candidate can do next. */
export const unreadableLinkMessage = (error: unknown): string | null =>
  isUnreadableLinkError(error) ? (error as Error).message : null;

/**
 * Which failure a job description's reading ended in (toreview §206): a list of jobs, a posting
 * that was taken down, a site that refused. Null when the error is not a reading failure.
 */
export function jdFailureReason(error: unknown): JdFailureReason | null {
  const details = (error as { details?: unknown } | null)?.details;
  const reason = (details as { reason?: unknown } | null)?.reason;
  return JD_FAILURE_REASONS.find((known) => known === reason) ?? null;
}

/** The server's sentence for a job description it could not read, whatever the source was. */
export function jdFailureMessage(error: unknown): string | null {
  const code = (error as { code?: unknown } | null)?.code;
  return error instanceof Error &&
    (code === 'UNREADABLE_LINK' || code === 'UNREADABLE_FILE' || isDailyLimit(error))
    ? error.message
    : null;
}
