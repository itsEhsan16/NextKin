import { useCallback, useRef, useState } from 'react';

import type { ExportReceipt } from '@/data/models';
import { startErrorLine } from '@/data/models/customize';
import { EXPORT_BLOCK_MESSAGE, ExportBlockedError, type ResumeExport } from '@/data/queries';
import { ExportCancelledError, materialize, useConfirmedExport } from '@/features/resumes';
import { saveToDevice, savedToFolder } from '@/lib';

import { markExported } from './sessionExports';

/** The same sentences the editor's export says (useDocumentExport), for the same failures. */
export const TAILOR_DOWNLOAD_FAILED = 'The download failed. Check your connection and try again.';
export const TAILOR_BUILD_FAILED = "We couldn't build that file. Try again.";
export const TAILOR_SHARE_UNAVAILABLE = "This device can't share files right now.";

/**
 * TAILOR 05's one-tap "Download PDF" (toreview §56.2: PDF only; other formats stay in the
 * editor's export). The file is downloaded (backend) or printed (mock) and saved through
 * `saveToDevice`, exactly as the export sheet's PDF row does, after the same accuracy
 * confirmation: on Android straight into the folder picked once, elsewhere (or when the picker is
 * cancelled) through the share sheet. `onSaved` gets the written file's name so TAILOR 06 can show
 * it and, after a direct save, the line saying where it went ("Saved to Download"); `onError` gets
 * a sentence to toast.
 */
export function useTailorDownload(
  resumeId: string,
  onSaved: (fileName: string, receipt?: ExportReceipt, savedTo?: string) => void,
  onError: (message: string) => void,
) {
  const exportDoc = useConfirmedExport(resumeId);
  const [busy, setBusy] = useState(false);
  // Read at the press, not from the render: two taps in one frame both saw `busy` false (§262).
  const inFlight = useRef(false);
  // An unverified address is not a failure to toast: the bar says so in place, with a resend
  // and the retry (toreview §114).
  const [emailBlocked, setEmailBlocked] = useState(false);

  const download = useCallback(() => {
    if (resumeId.length === 0 || busy || inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setEmailBlocked(false);
    void (async () => {
      let result: ResumeExport;
      try {
        result = await exportDoc('pdf');
      } catch (error) {
        if (error instanceof ExportCancelledError) return;
        if (error instanceof ExportBlockedError && error.reason === 'email') {
          setEmailBlocked(true);
          return;
        }
        // A plan limit, the day's cap or a busy service says so, not "check your connection".
        onError(
          error instanceof ExportBlockedError
            ? EXPORT_BLOCK_MESSAGE[error.reason]
            : startErrorLine(error, TAILOR_DOWNLOAD_FAILED),
        );
        return;
      }
      // Making and handing over the file can fail on the phone itself: said, never a spinner that
      // just stops (toreview §262).
      try {
        const { file } = await materialize(result, result.fileName);
        if (!file) return onError(TAILOR_BUILD_FAILED);
        const saved = await saveToDevice(file.uri, {
          name: file.name,
          mimeType: result.mimeType,
          dialogTitle: `Save ${file.name}`,
        });
        if (saved.kind === 'unavailable') return onError(TAILOR_SHARE_UNAVAILABLE);
        markExported(resumeId, file.name);
        onSaved(
          file.name,
          result.delivery === 'file' ? result.receipt : undefined,
          saved.kind === 'saved' ? savedToFolder(saved.folder) : undefined,
        );
      } catch {
        onError(TAILOR_BUILD_FAILED);
      }
    })().finally(() => {
      inFlight.current = false;
      setBusy(false);
    });
  }, [busy, exportDoc, onError, onSaved, resumeId]);

  return { download, busy, emailBlocked };
}
