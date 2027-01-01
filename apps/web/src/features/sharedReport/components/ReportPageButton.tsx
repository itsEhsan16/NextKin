'use client';

import { useState } from 'react';

import { REPORT_CATEGORY_LABEL, type ReportCategory } from '@nextkin/shared/models';
import { useReportSharedReport } from '@nextkin/shared/queries';

import { TextArea } from '@/features/editor/components/fields';
import { Button } from '@/ui/Button';
import { Dialog, DialogHead, dialogBody, dialogFooter } from '@/ui/Dialog';

const CATEGORIES = Object.keys(REPORT_CATEGORY_LABEL) as ReportCategory[];
const MEANING: Record<ReportCategory, string> = {
  impersonation: 'It pretends to be someone else',
  spam: 'It is spam or a scam',
  harassment: 'It is abusive or targets someone',
  copyright: 'It uses work that isn’t theirs',
};

/**
 * "Report this page" on a shared page (audit M30): anyone with the link can tell staff about it,
 * signed in or not. It opens the abuse queue's four reasons and an optional note.
 */
export function ReportPageButton({ token }: { token: string }) {
  const report = useReportSharedReport(token);
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<ReportCategory | null>(null);
  const [reason, setReason] = useState('');

  const show = () => {
    report.reset();
    setCategory(null);
    setReason('');
    setOpen(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={show}
        className="self-center rounded-sm text-caption-m text-text-tertiary underline-offset-2 hover:text-text-secondary hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
      >
        Report this page
      </button>
      <Dialog open={open} onOpenChange={(next) => !report.isPending && setOpen(next)} size="md">
        {report.isSuccess ? (
          <>
            <div className={dialogBody} role="status">
              <DialogHead
                title="Thanks for telling us"
                line="Our team will look at this page. We don’t keep who reported it."
              />
            </div>
            <div className={dialogFooter}>
              <Button size="lg" onClick={() => setOpen(false)}>
                Done
              </Button>
            </div>
          </>
        ) : (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (category) report.mutate({ category, reason: reason.trim() });
            }}
            className="flex min-h-0 flex-col"
          >
            <div className={dialogBody}>
              <DialogHead
                title="Report this page"
                line="Tell us what’s wrong. Our team reviews every report."
              />
              <fieldset className="flex flex-col gap-2.5 py-2">
                <legend className="sr-only">What’s wrong</legend>
                {CATEGORIES.map((key) => (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center gap-2.5 text-body-m text-text-primary"
                  >
                    <input
                      type="radio"
                      name="report-category"
                      value={key}
                      checked={category === key}
                      onChange={() => setCategory(key)}
                      className="size-4 accent-brand-600"
                    />
                    {MEANING[key]}
                  </label>
                ))}
              </fieldset>
              <TextArea
                label="Anything else (optional)"
                value={reason}
                onChange={setReason}
                maxLength={1000}
                rows={3}
              />
              {report.isError && (
                <p role="alert" className="text-body-m text-danger-text">
                  {report.error.name === 'TooManyReportsError' ||
                  report.error.name === 'SharedReportMissingError'
                    ? report.error.message
                    : 'That didn’t send. Check your connection and try again.'}
                </p>
              )}
            </div>
            <div className={dialogFooter}>
              <Button
                variant="secondary"
                size="lg"
                disabled={report.isPending}
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="lg" disabled={!category || report.isPending}>
                {report.isPending ? 'Sending…' : 'Send report'}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </>
  );
}
