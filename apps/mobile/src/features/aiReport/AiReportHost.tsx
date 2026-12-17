import { renderText } from '@nextkin/shared/repos/exportRender';

import { AI_REPORT_REASON_LABEL, AI_REPORT_REASON_ORDER, type AiReportReason } from '@/data/models';
import { useReportAiOutput, useResumeContent } from '@/data/queries';
import { OptionSheet, type SheetOption } from '@/ui/OptionSheet';
import { showAppToast } from '@/ui/Toast';

import { useAiReportStore, type AiReportTarget } from './aiReportStore';

export const AI_REPORT_TITLE = 'Report AI content';
export const AI_REPORT_FOOTNOTE = 'Our team reads every report. The reported text is sent with it.';
export const AI_REPORT_THANKS = 'Thanks. We’ll look into it.';
export const AI_REPORT_FAILED = 'Couldn’t send the report. Try again.';

const OPTIONS: readonly SheetOption<AiReportReason>[] = AI_REPORT_REASON_ORDER.map((key) => ({
  key,
  label: AI_REPORT_REASON_LABEL[key],
}));

/** The text a report carries: the answer as shown, or the document as plain text. */
function reportedText(
  target: AiReportTarget,
  content: Parameters<typeof renderText>[1] | undefined,
): string {
  if (target.surface === 'assistant') return target.text;
  return content ? renderText(target.title, content) : target.title;
}

/**
 * Reporting what the AI wrote, from inside the app (Google Play's AI-generated content policy;
 * toreview §306). One tap on a reason sends it as a support ticket with the reported text; the
 * sheet closes at once and a toast says how it went. Mounted once, for signed-in people.
 */
export function AiReportHost() {
  const target = useAiReportStore((state) => state.target);
  const closeReport = useAiReportStore((state) => state.closeReport);
  const documentId = target && target.surface !== 'assistant' ? target.ref : '';
  const content = useResumeContent(documentId);
  const report = useReportAiOutput();

  const send = (reason: AiReportReason) => {
    if (!target) return;
    const excerpt = reportedText(target, content.data);
    closeReport();
    report.mutate(
      { surface: target.surface, reason, ref: target.ref, excerpt },
      {
        onSuccess: () => showAppToast(AI_REPORT_THANKS),
        onError: () => showAppToast(AI_REPORT_FAILED),
      },
    );
  };

  return (
    <OptionSheet
      open={target !== null}
      title={AI_REPORT_TITLE}
      options={OPTIONS}
      selectedKey={undefined}
      onSelect={send}
      onClose={closeReport}
      footnote={AI_REPORT_FOOTNOTE}
    />
  );
}
