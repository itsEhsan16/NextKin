'use client';

import {
  EXPORT_BLOCK_MESSAGE,
  ExportBlockedError,
  type ExportFormat,
  useConfirmAccuracy,
  useExportResume,
} from '@nextkin/shared/queries';
import { useCallback, useEffect, useRef, useState } from 'react';

import { deliverExport } from '@/lib/deliverExport';
import { showToast } from '@/lib/toast';

/**
 * The web's download (PDF, or Word and plain text from `DownloadFormats`), with V2 §15 risk 2's accuracy confirmation: before a version's first
 * export the repo refuses (`ExportBlockedError`, reason `accuracy`), the screen shows
 * `AccuracyPrompt` (a dialog over the page), and a "yes" records the confirmation and downloads.
 * An unverified email opens `VerifyEmailDialog` (SYS 03); the other refusals come back as a
 * sentence to show. A download that fails for any other reason says so the same way everywhere:
 * an error toast with Try again (toreview §131).
 */
export function useConfirmedDownload(id: string) {
  const exportResume = useExportResume(id);
  const confirm = useConfirmAccuracy(id);
  const [asking, setAsking] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const fileName = useRef<string | undefined>(undefined);
  // Kept too, so a confirmation or Try again goes on with the format that was asked for.
  const wanted = useRef<ExportFormat>('pdf');
  // The failure toast's Try again: the latest `start`, kept here since `start` makes the toast.
  const retry = useRef<() => void>(() => undefined);

  const start = useCallback(
    (name?: string, format: ExportFormat = 'pdf') => {
      fileName.current = name?.replace(/\.pdf$/i, `.${format}`);
      wanted.current = format;
      setBlocked(null);
      exportResume.mutate(format, {
        onSuccess: (result) => deliverExport(result, fileName.current || result.fileName),
        onError: (error) => {
          if (!(error instanceof ExportBlockedError)) {
            // A plan limit or a file that took too long says so; only a plain failure is generic.
            const code = (error as { code?: unknown } | null)?.code;
            const said =
              code === 'PLAN_LOCKED' ||
              /longer than it should/.test(error instanceof Error ? error.message : '');
            showToast(
              said && error instanceof Error ? error.message : 'Couldn’t prepare the download.',
              {
                tone: 'error',
                action: { label: 'Try again', onClick: () => retry.current() },
              },
            );
            return;
          }
          if (error.reason === 'accuracy') setAsking(true);
          else if (error.reason === 'email') setVerifying(true);
          else
            setBlocked(
              error.reason === 'incomplete' ? error.message : EXPORT_BLOCK_MESSAGE[error.reason],
            );
        },
      });
    },
    [exportResume],
  );
  useEffect(() => {
    retry.current = () => start(fileName.current, wanted.current);
  }, [start]);

  const answer = useCallback(
    (confirmed: boolean) => {
      setAsking(false);
      if (!confirmed) return;
      confirm.mutate(undefined, {
        onSuccess: () => start(fileName.current, wanted.current),
        // A confirmation that didn't save says so, with the way back (redesign R6b, RS-56).
        onError: () =>
          showToast('Couldn’t save your confirmation.', {
            tone: 'error',
            action: { label: 'Try again', onClick: () => setAsking(true) },
          }),
      });
    },
    [confirm, start],
  );

  const closeVerify = useCallback(() => setVerifying(false), []);

  const failed =
    (exportResume.isError && !(exportResume.error instanceof ExportBlockedError)) ||
    confirm.isError;
  return {
    id,
    start,
    /** Again, after something was put right: the same file and format. */
    resume: () => start(fileName.current, wanted.current),
    asking,
    answer,
    blocked,
    verifying,
    closeVerify,
    failed,
    busy: exportResume.isPending || confirm.isPending,
  };
}
