'use client';

import type { JdInput } from '@nextkin/shared/models';
import { JD_TEXT_MIN } from '@nextkin/shared/schemas/limits';
import { useRef, useState, type DragEvent, type ReactNode } from 'react';

import { PickedFile } from '@/features/upload/components/PickedFile';
import {
  FILE_ACCEPT,
  fileProblem,
  linkProblem,
  looksLikeLink,
  MAX_JD_CHARS,
  SAMPLE_JD,
} from '@/features/upload/uploadLibrary';
import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { File06, Lightbulb02, Link01, Plus, UploadCloud02, iconSize } from '@/ui/lineIcons';
import { SegmentedControl, type Segment } from '@/ui/SegmentedControl';
import { textLink } from '@/ui/textLink';

import { PanelHead, panel } from './FlowChrome';

export type OtherJob = { text: string; file: File | null };
export const emptyOtherJob: OtherJob = { text: '', file: null };

/** What step 1 can read from the box, or why not yet; `null` while it is empty. */
export function otherJobInput(job: OtherJob): { input: JdInput } | { problem: string } | null {
  if (job.file) {
    const { file } = job;
    return {
      input: {
        source: 'file',
        file: {
          name: file.name,
          uri: URL.createObjectURL(file),
          size: file.size,
          ...(file.type ? { mimeType: file.type } : {}),
        },
        details: { savedToJobs: true },
      },
    };
  }
  const text = job.text.trim();
  if (!text) return null;
  if (looksLikeLink(text)) {
    const why = linkProblem(text);
    return why ? { problem: why } : { input: { source: 'link', url: text } };
  }
  // Said before anything is sent: a paste is never cut short, and one the server would refuse
  // never goes (owner, 2026-11-23).
  if (text.length > MAX_JD_CHARS)
    return {
      problem: `This is ${text.length.toLocaleString('en-US')} characters; up to ${MAX_JD_CHARS.toLocaleString('en-US')} fit. Remove the company introduction or the benefits, then continue.`,
    };
  if (text.length < JD_TEXT_MIN)
    return { problem: 'That’s too short to be a job description. Paste the whole description.' };
  return { input: { source: 'paste', text: job.text } };
}

type Tab = 'paste' | 'link' | 'file';

const TABS: readonly Segment<Tab>[] = [
  {
    id: 'paste',
    label: 'Paste job description',
    icon: <File06 aria-hidden className={iconSize.sm} />,
  },
  { id: 'link', label: 'Paste job link', icon: <Link01 aria-hidden className={iconSize.sm} /> },
  { id: 'file', label: 'Upload file', icon: <UploadCloud02 aria-hidden className={iconSize.sm} /> },
];

const box =
  'rounded-xl border bg-neutral-50/60 transition-[background-color,border-color,box-shadow] duration-base ease-standard focus-within:border-border-selected focus-within:bg-surface-card focus-within:ring-4 focus-within:ring-brand-100';

/** One tab's body, stacked with the others: only the chosen one is seen, heard or focusable. */
function TabPane({ on, children }: { on: boolean; children: ReactNode }) {
  return (
    <div
      aria-hidden={!on}
      inert={!on}
      className={cn('col-start-1 row-start-1 flex min-h-0 flex-col', !on && 'invisible')}
    >
      {children}
    </div>
  );
}

/**
 * W-FLOW 01's "Add a new job" (849:289, redesigned in toreview §150): paste the description, paste
 * its link, or upload a file, one tab each. Writing here picks it over a saved job, and the step's
 * Continue reads it (the box's own Analyze job went, owner, toreview §218).
 * While the step reads it (`busy`) the box is held as it is (toreview §131).
 */
export function OtherJobBox({
  value,
  onChange,
  selected,
  problem,
  busy = false,
  notice,
}: {
  value: OtherJob;
  onChange: (next: OtherJob) => void;
  selected: boolean;
  problem?: string | null;
  busy?: boolean;
  /** A warning about the job the box read (it has closed), said in the message row. */
  notice?: ReactNode;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<Tab>(
    value.file ? 'file' : looksLikeLink(value.text.trim()) ? 'link' : 'paste',
  );

  const pick = (file: File) => {
    if (busy) return;
    const why = fileProblem(file);
    setFileError(why);
    if (!why) onChange({ text: '', file });
  };
  const drop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (dropped) pick(dropped);
  };
  const ready = value.file != null || value.text.trim().length > 0;
  const border = selected || dragging ? 'border-border-brand-strong' : 'border-border-default';
  const typed = value.file ? '' : value.text;
  const said = (fileError ?? problem) ? 'error' : notice ? 'notice' : 'tip';

  return (
    <div className={cn(panel, 'flex-1')}>
      <PanelHead
        icon={<Plus className="size-5" />}
        title="Add a new job"
        subtitle="Don’t see your job? Add it using one of the options below."
      />
      <SegmentedControl
        segments={TABS}
        value={tab}
        onChange={setTab}
        label="How to add the job"
        fill
      />

      {/* Every tab's body in one fixed slot, stacked in one grid cell: the textarea, the link field
          and the drop zone all take the same room, so the panel and the tip stay put as the tabs
          change. The slot keeps the room Analyze job had, so the panel stays as tall (owner,
          toreview §156, §217, §218). */}
      <div className="grid h-60 grid-rows-1">
        <TabPane on={tab === 'paste'}>
          <div className={cn(box, border, 'flex flex-1 p-4')}>
            <textarea
              aria-label="Job description or link"
              value={typed}
              readOnly={busy}
              aria-busy={busy || undefined}
              onChange={(event) => onChange({ text: event.target.value, file: null })}
              placeholder="Paste the full job description here…"
              className="min-h-0 w-full flex-1 resize-none bg-transparent text-prose text-text-primary outline-none placeholder:text-text-tertiary"
            />
          </div>
        </TabPane>

        <TabPane on={tab === 'link'}>
          <label className={cn(box, border, 'flex items-center gap-2.5 px-4 py-3')}>
            <Link01 aria-hidden className={cn(iconSize.sm, 'text-text-tertiary')} />
            <input
              type="url"
              aria-label="Job link"
              value={typed}
              readOnly={busy}
              onChange={(event) => onChange({ text: event.target.value, file: null })}
              placeholder="https://careers.example.com/jobs/123"
              className="min-w-0 flex-1 bg-transparent text-body-l text-text-primary outline-none placeholder:text-text-tertiary"
            />
          </label>
          <p className="mt-2.5 text-body-s text-text-tertiary">
            Paste the link to the job posting and we&apos;ll read the description from it. If the
            site can&apos;t be read, paste the description instead.
          </p>
        </TabPane>

        <TabPane on={tab === 'file'}>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              if (!busy) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={drop}
            className={cn(
              box,
              border,
              'flex min-h-0 flex-1 flex-col items-center justify-center gap-2.5 border-dashed p-4 text-center',
              dragging && 'bg-surface-brand',
            )}
          >
            {value.file ? (
              <div className="w-full">
                <PickedFile
                  file={value.file}
                  reading={busy}
                  onRemove={() => onChange(emptyOtherJob)}
                />
              </div>
            ) : (
              <>
                <Button
                  variant="secondary"
                  disabled={busy}
                  icon={
                    <UploadCloud02 aria-hidden className={cn(iconSize.sm, 'text-text-brand')} />
                  }
                  onClick={() => fileInput.current?.click()}
                >
                  Upload a file
                </Button>
                <span className="text-body-s font-medium text-text-tertiary">
                  or drop one here · PDF, DOC or DOCX
                </span>
              </>
            )}
          </div>
        </TabPane>
      </div>
      {/* The counter's row is kept on every tab, blank off the description, so nothing below it
          moves when the tabs change. */}
      <p
        aria-hidden={tab !== 'paste'}
        className={cn(
          '-mt-2.5 self-end text-body-s font-medium text-text-tertiary',
          typed.trim().length > MAX_JD_CHARS && 'text-danger-600',
          tab !== 'paste' && 'invisible',
        )}
      >
        {typed.length.toLocaleString('en-US')} / {MAX_JD_CHARS.toLocaleString('en-US')}
      </p>
      <input
        ref={fileInput}
        type="file"
        accept={FILE_ACCEPT}
        className="sr-only"
        tabIndex={-1}
        aria-label="Job description file"
        onChange={(event) => {
          const next = event.target.files?.[0];
          if (next) pick(next);
          event.target.value = '';
        }}
      />

      {/* The message row, one cell for all three things it can say (owner, toreview §220): the
          tip, an error, or the closed-posting notice, stacked so the row is as tall whichever
          shows. It keeps two lines' room, so the panel is the same height empty or filled. */}
      <div className="grid min-h-11 text-body-m">
        <p
          aria-hidden={said !== 'tip' || undefined}
          className={cn(
            'col-start-1 row-start-1 flex flex-wrap items-center gap-x-1.5 text-text-tertiary',
            said !== 'tip' && 'invisible',
          )}
        >
          <Lightbulb02 aria-hidden className={iconSize.sm} />
          <span>
            <span className="font-semibold text-text-secondary">Tip:</span> Include the complete job
            description for better suggestions.
          </span>
          {/* One slot for both: a sample while the box is empty, Clear once it holds something. */}
          <button
            type="button"
            disabled={busy}
            tabIndex={said !== 'tip' ? -1 : undefined}
            onClick={() => {
              setFileError(null);
              if (ready) return onChange(emptyOtherJob);
              setTab('paste');
              onChange({ text: SAMPLE_JD, file: null });
            }}
            className={textLink}
          >
            {ready ? 'Clear' : 'Try a sample job'}
          </button>
        </p>
        <p
          role="alert"
          className={cn('col-start-1 row-start-1 text-danger-600', said !== 'error' && 'invisible')}
        >
          {said === 'error' ? (fileError ?? problem) : null}
        </p>
        <p
          role="status"
          className={cn(
            'col-start-1 row-start-1 text-feedback-warning-text',
            said !== 'notice' && 'invisible',
          )}
        >
          {said === 'notice' ? notice : null}
        </p>
      </div>
    </div>
  );
}
