'use client';

import { useState } from 'react';

import { cn } from '@/lib/cn';
import { Button } from '@/ui/Button';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { Dialog, DialogHead, dialogBody, dialogFooter } from '@/ui/Dialog';
import { iconButton } from '@/ui/iconButton';
import { EditIcon, PlusIcon, TrashIcon } from '@/ui/icons';
import { showToast } from '@/lib/toast';

export type Entry = { id: string; title: string; detail: string };

/**
 * A card's list, managed (toreview §294.7): each entry with Edit and Delete, and Add under them.
 * Delete asks first. Editing and adding open the entry's own form over this one.
 */
export function EntriesDialog({
  open,
  onClose,
  title,
  line,
  noun,
  entries,
  onAdd,
  onEdit,
  onRemove,
  removing,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  line: string;
  /** "role", "degree": the buttons and the question say it. */
  noun: string;
  entries: Entry[];
  onAdd: () => void;
  onEdit: (id: string) => void;
  onRemove: (id: string, done: { onSuccess: () => void; onError: () => void }) => void;
  removing: boolean;
}) {
  const [asking, setAsking] = useState<Entry | null>(null);

  const remove = () => {
    if (!asking) return;
    const gone = asking;
    onRemove(gone.id, {
      onSuccess: () => {
        setAsking(null);
        showToast(`${gone.title} removed.`, { tone: 'success' });
      },
      onError: () => {
        setAsking(null);
        showToast(`Couldn't remove ${gone.title}. Try again.`, { tone: 'error' });
      },
    });
  };

  return (
    <>
      <Dialog open={open} onOpenChange={(next) => !next && onClose()} size="lg">
        <div className={dialogBody}>
          <DialogHead title={title} line={line} />
          {entries.length === 0 ? (
            <p className="mt-2 text-body-m text-text-tertiary">Nothing here yet.</p>
          ) : (
            <ul className="mt-2 flex flex-col divide-y divide-border-default">
              {entries.map((entry) => (
                <li key={entry.id} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-l font-semibold text-text-primary">
                      {entry.title}
                    </p>
                    <p className="truncate text-body-m text-text-tertiary">{entry.detail}</p>
                  </div>
                  <button
                    type="button"
                    aria-label={`Edit ${entry.title}`}
                    onClick={() => onEdit(entry.id)}
                    className={cn(iconButton, 'shrink-0 text-text-secondary')}
                  >
                    <EditIcon className="size-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${entry.title}`}
                    onClick={() => setAsking(entry)}
                    className={cn(iconButton, 'shrink-0 text-danger-600')}
                  >
                    <TrashIcon className="size-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className={cn(dialogFooter, 'justify-between')}>
          <Button
            variant="secondary"
            size="lg"
            icon={<PlusIcon className="size-4" />}
            onClick={onAdd}
          >
            Add {noun}
          </Button>
          <Button size="lg" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
      <ConfirmDialog
        open={asking !== null}
        title={`Delete this ${noun}?`}
        message={
          asking ? `${asking.title} comes off your profile. Resumes you already made keep it.` : ''
        }
        confirmLabel="Delete"
        busyLabel="Deleting…"
        busy={removing}
        onConfirm={remove}
        onCancel={() => setAsking(null)}
      />
    </>
  );
}
