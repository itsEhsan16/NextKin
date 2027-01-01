'use client';

import type { CareerDocument, CareerDocumentKind } from '@nextkin/shared/models';
import { useEditDocument, useRemoveDocument } from '@nextkin/shared/queries';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { useId, useState } from 'react';

import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { ConfirmDialog } from '@/ui/ConfirmDialog';
import { fieldBox } from '@/ui/fieldBox';
import { MenuItem } from '@/ui/FilterDropdown';
import { iconButton } from '@/ui/iconButton';
import { RenameIcon, TrashIcon } from '@/ui/icons';
import { DotsVertical, Download01 } from '@/ui/lineIcons';
import { menuSurfaceMotion } from '@/ui/menuMotion';

import { KIND_LABEL } from '../documentLibrary';
import { useDocumentFile } from '../useDocumentFiles';

const glyph = 'size-4 shrink-0 text-text-secondary';
const KINDS = Object.entries(KIND_LABEL) as [CareerDocumentKind, string][];

/** A document's kebab: its name and kind, the file itself, and Delete behind a confirmation. */
export function DocumentMenu({ document }: { document: CareerDocument }) {
  const edit = useEditDocument();
  const remove = useRemoveDocument();
  const file = useDocumentFile(document);
  const [editing, setEditing] = useState<{ title: string; kind: CareerDocumentKind } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const nameId = useId();
  const kindId = useId();

  const save = () => {
    const title = editing?.title.trim();
    if (!editing || !title) return;
    if (title === document.title && editing.kind === document.kind) return setEditing(null);
    edit.mutate(
      { id: document.id, title, kind: editing.kind },
      {
        onSuccess: () => setEditing(null),
        onError: () => showToast('We couldn’t save that. Try again.', { tone: 'error' }),
      },
    );
  };

  return (
    <>
      <Dropdown.Root>
        <Dropdown.Trigger asChild>
          <button
            type="button"
            aria-label={`More options for ${document.title}`}
            className={cn(
              iconButton,
              'pointer-events-auto -mr-2 -mt-1.5 self-start text-text-tertiary hover:text-text-primary',
            )}
          >
            <DotsVertical className="size-4" />
          </button>
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            align="end"
            sideOffset={6}
            className={cn(
              'z-dropdown min-w-52 rounded-lg border border-border-subtle bg-surface-card p-1.5 shadow-popover outline-none',
              menuSurfaceMotion,
            )}
          >
            <MenuItem onSelect={() => setEditing({ title: document.title, kind: document.kind })}>
              <RenameIcon aria-hidden className={glyph} />
              Name and type
            </MenuItem>
            <MenuItem disabled={file.busy} onSelect={file.download}>
              <Download01 aria-hidden className={glyph} />
              Download
            </MenuItem>
            <Dropdown.Separator className="my-1 h-px bg-border-subtle" />
            <MenuItem tone="danger" onSelect={() => setConfirming(true)}>
              <TrashIcon aria-hidden className="size-4 shrink-0" />
              Delete
            </MenuItem>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>

      <ConfirmDialog
        open={editing !== null}
        tone="brand"
        title="Name and type"
        message="Only how it is listed changes. The file stays as it is."
        confirmLabel="Save"
        busyLabel="Saving…"
        busy={edit.isPending}
        onCancel={() => setEditing(null)}
        onConfirm={save}
      >
        <label htmlFor={nameId} className="text-body-m font-semibold text-text-primary">
          Name
        </label>
        <input
          id={nameId}
          value={editing?.title ?? ''}
          maxLength={200}
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => setEditing((old) => old && { ...old, title: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              save();
            }
          }}
          className={cn(fieldBox, 'mt-1.5 h-control-lg px-3.5 text-body-l')}
        />
        <label htmlFor={kindId} className="mt-4 block text-body-m font-semibold text-text-primary">
          Type
        </label>
        <select
          id={kindId}
          value={editing?.kind ?? document.kind}
          onChange={(e) =>
            setEditing((old) => old && { ...old, kind: e.target.value as CareerDocumentKind })
          }
          className={cn(fieldBox, 'mt-1.5 h-control-lg px-3.5 text-body-l')}
        >
          {KINDS.map(([kind, label]) => (
            <option key={kind} value={kind}>
              {label}
            </option>
          ))}
        </select>
      </ConfirmDialog>
      <ConfirmDialog
        open={confirming}
        title={`Delete “${document.title}”?`}
        message="The file is deleted for good. This can’t be undone."
        confirmLabel="Delete document"
        busyLabel="Deleting…"
        busy={remove.isPending}
        onCancel={() => setConfirming(false)}
        onConfirm={() =>
          // Awaited rather than passed to mutate: this menu leaves with its row, callbacks and all.
          void remove.mutateAsync(document.id).then(
            () => showToast(`Deleted “${document.title}”.`, { tone: 'success' }),
            () => showToast('We couldn’t delete it. Try again.', { tone: 'error' }),
          )
        }
      />
    </>
  );
}
