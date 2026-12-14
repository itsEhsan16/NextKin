'use client';

import { useState } from 'react';

import { BOARD_SOURCE_LABEL, BOARD_SOURCES, type BoardSource } from '@nextkin/shared/models';
import { useAddBoardCompany } from '@nextkin/shared/queries';

import { showToast } from '@/lib/toast';

import { AdminDialog } from '../../ui/AdminDialog';
import { RadioCardGroup, TextField } from '../../ui/AdminForm';

const TOKEN = /^[A-Za-z0-9._-]{1,120}$/;

const SOURCE_HINT: Record<BoardSource, string> = {
  greenhouse: 'job-boards.greenhouse.io/<name>',
  lever: 'jobs.lever.co/<name>',
  ashby: 'jobs.ashbyhq.com/<name>',
};

/**
 * Adds a company's public board. Nothing is fetched here: the worker fetches it within a minute,
 * and a board that doesn't exist is switched off with its reason.
 */
export function AddCompanyDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [source, setSource] = useState<BoardSource>('greenhouse');
  const [token, setToken] = useState('');
  const [name, setName] = useState('');
  const add = useAddBoardCompany();
  const tokenError =
    token && !TOKEN.test(token.trim())
      ? 'Use the name from the board’s URL: letters, numbers, dots and dashes.'
      : undefined;
  const ready = TOKEN.test(token.trim()) && name.trim().length > 0;

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setToken('');
      setName('');
      add.reset();
    }
  };

  return (
    <AdminDialog
      open={open}
      onOpenChange={close}
      icon="Building07"
      tone="brand"
      title="Add a company board"
      description="Its jobs are sorted into the categories and appear in search after the first fetch, within a minute."
      confirm={{
        label: 'Add board',
        icon: 'Plus',
        disabled: !ready,
        busy: add.isPending,
        onConfirm: () =>
          add.mutate(
            { source, token: token.trim(), name: name.trim() },
            {
              onSuccess: () => {
                showToast(`${name.trim()} added. Its first fetch runs within a minute.`);
                close(false);
              },
              onError: (error) =>
                showToast(error instanceof Error ? error.message : 'That didn’t save.', {
                  tone: 'error',
                }),
            },
          ),
      }}
    >
      <div className="flex flex-col gap-4">
        <RadioCardGroup
          label="Board"
          required
          options={BOARD_SOURCES.map((id) => ({
            id,
            label: BOARD_SOURCE_LABEL[id],
            description: SOURCE_HINT[id],
          }))}
          value={source}
          onChange={setSource}
        />
        <TextField
          label="Board name"
          required
          placeholder="stripe"
          value={token}
          onChange={(event) => setToken(event.target.value)}
          hint={`The <name> in ${SOURCE_HINT[source]}`}
          error={tokenError}
          autoComplete="off"
          spellCheck={false}
        />
        <TextField
          label="Company"
          required
          placeholder="Stripe"
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
    </AdminDialog>
  );
}
