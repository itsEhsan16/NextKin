'use client';

import type { LinkKind, ProfileLink } from '@nextkin/shared/models';
import { useRemoveLink, useUpsertLink } from '@nextkin/shared/queries';
import { useState } from 'react';

import { TextField } from '@/features/editor/components/fields';
import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';
import { iconButton } from '@/ui/iconButton';
import { PlusIcon, TrashIcon } from '@/ui/icons';

import { EditDialog, SAVE_FAILED } from './EditDialog';

type Row = { id: string; url: string };

const KIND_LABEL: Record<LinkKind, string> = {
  linkedin: 'LinkedIn',
  github: 'GitHub',
  portfolio: 'Portfolio',
  website: 'Website',
  other: 'Link',
};

/** A typed address as the profile keeps it: https added when left off. */
export function normaliseUrl(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return url.hostname.includes('.') ? url.toString().replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}

/** What a link is, read from its host. */
export function kindOf(url: string): LinkKind {
  const host = new URL(url).hostname.replace(/^www\./, '');
  if (host.endsWith('linkedin.com')) return 'linkedin';
  if (host.endsWith('github.com')) return 'github';
  return 'website';
}

/** The profile's links (toreview §294.7): change, remove or add one; the kind is read from the address. */
export function LinksDialog({
  open,
  links,
  onClose,
}: {
  open: boolean;
  links: ProfileLink[];
  onClose: () => void;
}) {
  return open ? <LinksEditor links={links} onClose={onClose} /> : null;
}

function LinksEditor({ links, onClose }: { links: ProfileLink[]; onClose: () => void }) {
  const initial: Row[] = links.map((l) => ({ id: l.id, url: l.url }));
  const [rows, setRows] = useState<Row[]>(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const upsert = useUpsertLink();
  const remove = useRemoveLink();
  const setUrl = (id: string, url: string) =>
    setRows((r) => r.map((row) => (row.id === id ? { ...row, url } : row)));

  const onSave = async () => {
    const filled = rows.filter((row) => row.url.trim());
    const parsed = filled.map((row) => ({ row, url: normaliseUrl(row.url) }));
    if (parsed.some((p) => p.url === null)) {
      setError('One of these isn’t a web address. Check it, or remove it.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const kept = new Set(filled.map((row) => row.id));
      for (const link of links) if (!kept.has(link.id)) await remove.mutateAsync(link.id);
      for (const { row, url } of parsed) {
        const before = links.find((l) => l.id === row.id);
        if (before?.url === url) continue;
        const kind = kindOf(url!);
        await upsert.mutateAsync({ id: row.id, url: url!, kind, label: KIND_LABEL[kind] });
      }
      showToast('Links saved.', { tone: 'success' });
      onClose();
    } catch {
      setError(SAVE_FAILED);
    } finally {
      setBusy(false);
    }
  };

  return (
    <EditDialog
      open
      onClose={onClose}
      title="Social links"
      line="LinkedIn, GitHub, a portfolio or your own site."
      dirty={JSON.stringify(rows) !== JSON.stringify(initial)}
      busy={busy}
      error={error}
      onSave={() => void onSave()}
      size="md"
    >
      {rows.map((row, index) => (
        <div key={row.id} className="flex items-end gap-2">
          <TextField
            label={`Link ${index + 1}`}
            type="url"
            value={row.url}
            onChange={(url) => setUrl(row.id, url)}
            placeholder="linkedin.com/in/you"
            className="flex-1"
            maxLength={2000}
          />
          <button
            type="button"
            aria-label={`Remove link ${index + 1}`}
            onClick={() => setRows((r) => r.filter((x) => x.id !== row.id))}
            className={cn(iconButton, 'mb-1 shrink-0 text-danger-600')}
          >
            <TrashIcon className="size-4" />
          </button>
        </div>
      ))}
      <Button
        variant="secondary"
        size="md"
        className="self-start"
        icon={<PlusIcon className="size-4" />}
        onClick={() => setRows((r) => [...r, { id: `new-${Date.now().toString(36)}`, url: '' }])}
      >
        Add a link
      </Button>
    </EditDialog>
  );
}
