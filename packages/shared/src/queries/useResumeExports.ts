import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { JdFile, Resume } from '../models';
import { type ExportFormat, repos } from '../repos';

import { qk } from './keys';

/**
 * NextKin V2 spec §7.12 (export and share) and §7.4 (importing an existing resume) — the hooks
 * that move a document out of the app or into it.
 */

/**
 * An export of the current version (V2 §7.12, C-07). On the backend it is a real file behind a
 * presigned URL (`delivery: 'file'`) that the screen downloads; on the mock it is render inputs
 * (`delivery: 'render'`) the screen prints or writes. Either way the device hands the file to the
 * share sheet through `@/lib/exportFile`, because the data layer must not touch a native module.
 * Until the version is confirmed accurate, the repo throws `ExportBlockedError` (reason
 * `accuracy`); the screen asks, calls `useConfirmAccuracy`, and tries again.
 *
 * §13.3 keeps PDF clean and unpaywalled on every plan; DOCX is the gated format and the repo
 * throws `PlanLockedError` if a locked control is reached, which the screen renders as the
 * upgrade sheet rather than an error state.
 *
 * An export is an entry in §7.2's audit trail, and logging one bumps the dashboard counter derived
 * from that trail as well — so BOTH the activity list and Home's "Activities" tile are stale after
 * an export. On success only, because a failed or plan-locked export logs nothing and moves
 * neither cache.
 */
export function useExportResume(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (format: ExportFormat) => repos.resumes.export(id, format),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.user.activity() }),
        queryClient.invalidateQueries({ queryKey: qk.user.dashboardStats() }),
      ]),
  });
}

/**
 * The user confirms the current version is accurate, once per version, before its first export
 * (V2 §15 risk 2). The card comes back with `accuracyConfirmed`, written through to the detail and
 * the list.
 */
export function useConfirmAccuracy(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repos.resumes.confirmAccuracy(id),
    onSuccess: (resume: Resume) => {
      queryClient.setQueryData(qk.resumes.detail(id), resume);
      queryClient.setQueryData<Resume[]>(qk.resumes.list(), (list) => list?.map((r) => (r.id === id ? resume : r)));
    },
  });
}

/**
 * A view-only link to the current version (V2 §7.12). The URL is not cached:
 * goes straight to the share sheet; only the list of links given out is read again.
 */
export function useShareLink(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => repos.resumes.shareLink(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.resumes.shareLinks() }),
  });
}

/** The report links that still open, newest first (audit M16). */
export function useShareLinks() {
  return useQuery({
    queryKey: qk.resumes.shareLinks(),
    queryFn: () => repos.resumes.listShareLinks(),
    select: (links) => links.filter((link) => !link.revokedAt),
  });
}

/** "Stop sharing": the link finds nothing from then on. */
export function useRevokeShareLink() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (linkId: string) => repos.resumes.revokeShareLink(linkId),
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.resumes.shareLinks() }),
  });
}

/**
 * Parses an uploaded resume into a document plus a profile draft (V2 §7.4). The document is real
 * and lands in the library at once, so the list is written through the way a duplicate is.
 *
 * The returned `ProfileDraft` is deliberately NOT applied. §7.4 is explicit that a parse yields a
 * draft and nothing touches the profile until the user accepts rows on the review screen (Phase
 * 9D) — abandoning that screen has to leave the profile exactly as it was.
 */
export function useImportResume() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: JdFile) => repos.resumes.importFromFile(file),
    onSuccess: ({ resume }) => {
      queryClient.setQueryData(qk.resumes.detail(resume.id), resume);
      queryClient.setQueryData<Resume[]>(qk.resumes.list(), (old) =>
        old ? [resume, ...old] : old,
      );
      // Forward-looking, not yet load-bearing: §7.2 wants an "imported" entry in the audit trail,
      // but `importFromFile` does not call the repo's `logActivity` (it writes the resume, its
      // first version and its body, and stops). Until that repo change lands this refetch returns
      // the same list — and no `dashboardStats` invalidation belongs here, because the mock does
      // not bump the counter either.
      return queryClient.invalidateQueries({ queryKey: qk.user.activity() });
    },
    // An import can also move the "Base" flag onto the first document an empty library gets.
    onSettled: () => queryClient.invalidateQueries({ queryKey: qk.resumes.list() }),
  });
}

/**
 * The import refused the file because there is no text to read — a scan or a photo (§7.4). The
 * tailor sheet shows this inline beside the file rather than as a generic failure (TAILOR 01c).
 */
export function isUnreadableFileError(error: unknown): boolean {
  return error instanceof Error && (error as { code?: unknown }).code === 'UNREADABLE_FILE';
}

/**
 * The server's own words for why a resume could not be read, when the fault was not the file's
 * (owner, 2026-11-25). Null for a file with no text or one that cannot be opened: the screen's own
 * line about selectable text is right for those.
 */
/**
 * The server's own words when reading a resume stopped on our side: it took too long, or the
 * reading service was not reachable (owner, 2026-11-25). The screens said "something went wrong"
 * for these, which told the person nothing about trying again.
 */
export function readStalledReason(error: unknown): string | null {
  const failed = error instanceof Error && (error as { code?: unknown }).code === 'UNAVAILABLE';
  return failed && error.message ? error.message : null;
}

export function unreadableReason(error: unknown): string | null {
  if (!isUnreadableFileError(error)) return null;
  const reason = ((error as { details?: unknown }).details as { reason?: unknown } | null)?.reason;
  return typeof reason === 'string' && reason !== 'unreadable' && (error as Error).message ? (error as Error).message : null;
}
