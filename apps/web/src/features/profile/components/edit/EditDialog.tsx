'use client';

import type { ReactNode } from 'react';

import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { Callout } from '@/ui/Callout';
import { Dialog, DialogHead, dialogBody, dialogFooter } from '@/ui/Dialog';

export type EditDialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  line?: ReactNode;
  /** Save stays off until something changed. */
  dirty: boolean;
  busy: boolean;
  /** What went wrong on the last save; the dialog stays open with it. */
  error?: string | null;
  onSave: () => void;
  saveLabel?: string;
  /** Left of the button row: "Remove all", "Delete role". */
  aside?: ReactNode;
  size?: 'md' | 'lg';
  children: ReactNode;
};

/**
 * One editor for the Profile page's cards (toreview §294.7). No board draws it, so it is the app's
 * dialog as every other popup has it: the title and its ×, the form, then Cancel and Save under a
 * rule. Escape, the backdrop and the × cancel; nothing is written before Save.
 */
export function EditDialog({
  open,
  onClose,
  title,
  line,
  dirty,
  busy,
  error,
  onSave,
  saveLabel = 'Save',
  aside,
  size = 'lg',
  children,
}: EditDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && !busy && onClose()}
      size={size}
      {...(line ? {} : { 'aria-describedby': undefined })}
    >
      <div className={dialogBody}>
        <DialogHead title={title} line={line} />
        <div className="mt-2 flex flex-col gap-4">{children}</div>
        {error && (
          <Callout tone="warning" className="mt-1">
            {error}
          </Callout>
        )}
      </div>
      <div className={cn(dialogFooter, aside && 'justify-between')}>
        {aside}
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="secondary" size="lg" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="lg"
            disabled={!dirty || busy}
            loading={busy}
            busyLabel="Saving…"
            onClick={onSave}
          >
            {saveLabel}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

/** What a failed save says. */
export const SAVE_FAILED = "Couldn't save. Check your connection and try again.";
