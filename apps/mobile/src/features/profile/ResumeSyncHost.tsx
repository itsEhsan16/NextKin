import { useQueryClient } from '@tanstack/react-query';
import { usePathname } from 'expo-router';
import { useEffect, useRef, useState } from 'react';

import type { ResumeSyncStatus } from '@/data/models';
import { qk, useDecideResumeSync, useResumeSync } from '@/data/queries';
// Deep: the navigation barrel mounts the create sheet, which drags every create screen in.
import { TAB_PATHS, useTabPrompt } from '@/navigation/tabPrompt';
import { useTheme } from '@/theme';
import { ConfirmSheetBody } from '@/ui/ConfirmSheet';
import { Sheet } from '@/ui/Sheet';
import { showAppToast } from '@/ui/Toast';

import { resumeSyncLines } from './resumeSyncLines';

export const RESUME_SYNC_TITLE = 'Add your resume updates to your profile?';
const UP_TO_DATE = 'Your profile is up to date with your resume.';
const NOT_SAVED = 'That didn’t save. Try again.';

/** Lets a burst of resume reads settle before the status is asked for again. */
const REREAD_MS = 600;
/** A moment after the tab settles, and ahead of the offer popup's own wait. */
const ASK_MS = 500;

const message = (status: ResumeSyncStatus) =>
  [
    status.resumeTitle
      ? `“${status.resumeTitle}” has something your profile doesn’t.`
      : 'Your resume has something your profile doesn’t.',
    ...(status.changes ? resumeSyncLines(status.changes) : []),
    'Nothing you’ve typed is changed. We only add and fill blanks.',
  ].join('\n');

/**
 * The profile, kept filled from the base resume, as the web does it (its `ResumeSyncHost`; audit
 * L11). The first time there is a base resume to read, the profile is filled without asking and a
 * toast says so. After that each new version holding something the profile doesn't raises one
 * question: Yes fills it, No is remembered for that version, and closing the sheet means "not now".
 *
 * Hosted in the tabs layout, and only ever acts over a tab's own page: on a pushed screen the
 * person is busy with the resume itself. `hold` is true while another sheet is up.
 */
export function ResumeSyncHost({ hold = false }: { hold?: boolean }) {
  const { sizes } = useTheme();
  const onTab = TAB_PATHS.includes(usePathname());
  const queryClient = useQueryClient();
  const sync = useResumeSync();
  const decide = useDecideResumeSync();
  const claim = useTabPrompt((state) => state.claim);
  // Another pop-up has the floor: the question takes its turn after it.
  const taken = useTabPrompt((state) => state.showing === 'offer');
  const release = useTabPrompt((state) => state.release);

  const filling = useRef<string | null>(null);
  const setAside = useRef<string | null>(null);
  // Kept after closing, so the words stay put while the sheet leaves.
  const [asking, setAsking] = useState<ResumeSyncStatus | null>(null);
  const [open, setOpen] = useState(false);

  // A resume saved, imported or made the base anywhere moves the status: read it again.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated' || event.action.type !== 'success') return;
      if (event.query.queryKey[0] !== 'resumes') return;
      clearTimeout(timer);
      timer = setTimeout(
        () => void queryClient.invalidateQueries({ queryKey: qk.profile.resumeSync() }),
        REREAD_MS,
      );
    });
    return () => {
      clearTimeout(timer);
      unsubscribe();
    };
  }, [queryClient]);

  const status = sync.data;
  const { mutate } = decide;

  useEffect(() => {
    if (!onTab || status?.state !== 'first' || !status.versionId) return;
    if (filling.current === status.versionId) return;
    filling.current = status.versionId;
    const title = status.resumeTitle;
    mutate(
      { versionId: status.versionId, accept: true },
      {
        onSuccess: () =>
          showAppToast(
            title
              ? `Your profile is filled in from “${title}”.`
              : 'Your profile is filled in from your resume.',
          ),
      },
    );
  }, [mutate, onTab, status]);

  useEffect(() => {
    if (open || hold || taken || !onTab || status?.state !== 'changed' || !status.versionId) return;
    if (setAside.current === status.versionId) return;
    const timer = setTimeout(() => {
      if (!claim('resume-sync')) return;
      setAsking(status);
      setOpen(true);
    }, ASK_MS);
    return () => clearTimeout(timer);
  }, [claim, hold, onTab, open, status, taken]);

  useEffect(() => () => release('resume-sync'), [release]);

  const close = () => {
    setAside.current = asking?.versionId ?? null;
    setOpen(false);
    release('resume-sync');
  };

  const answer = (accept: boolean) => {
    if (!asking?.versionId || decide.isPending) return;
    mutate(
      { versionId: asking.versionId, accept },
      {
        onSuccess: () => {
          close();
          if (accept) showAppToast(UP_TO_DATE);
        },
        onError: () => showAppToast(NOT_SAVED, 'error'),
      },
    );
  };

  if (!asking) return null;
  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!decide.isPending) close();
      }}
      height={sizes.sheetPickerHeight}
      accessibilityLabel={RESUME_SYNC_TITLE}
    >
      <ConfirmSheetBody
        tone="neutral"
        title={RESUME_SYNC_TITLE}
        message={message(asking)}
        confirmLabel="Yes, add them"
        cancelLabel="No"
        busy={decide.isPending}
        onConfirm={() => answer(true)}
        onCancel={() => answer(false)}
      />
    </Sheet>
  );
}
