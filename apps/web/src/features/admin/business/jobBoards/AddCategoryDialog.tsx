'use client';

import { useState } from 'react';

import { useAddJobCategory } from '@nextkin/shared/queries';

import { showToast } from '@/lib/toast';

import { AdminDialog } from '../../ui/AdminDialog';
import { TextField } from '../../ui/AdminForm';

/**
 * Makes a category from a role name, the way automatic categories are made: seniority words are
 * dropped and job titles with the role's words (and their synonyms) are sorted into it. Its jobs
 * arrive as each board comes round in its cycle.
 */
export function AddCategoryDialog({
  open,
  onOpenChange,
  role,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefilled from the Gaps tab's "Make a category". */
  role?: string;
}) {
  // The screen keys the dialog by the role, so a prefilled role starts a fresh one.
  const [label, setLabel] = useState(role ?? '');
  const add = useAddJobCategory();

  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setLabel(role ?? '');
      add.reset();
    }
  };

  return (
    <AdminDialog
      open={open}
      onOpenChange={close}
      icon="Tag01"
      tone="brand"
      title="Add a category"
      description="Name the role. Board jobs whose titles match it are kept from each board’s next fetch."
      confirm={{
        label: 'Add category',
        icon: 'Plus',
        disabled: label.trim().length < 2,
        busy: add.isPending,
        onConfirm: () =>
          add.mutate(
            { label: label.trim(), ...(role ? { role } : {}) },
            {
              onSuccess: () => {
                showToast(`${label.trim()} added. Its jobs arrive over the next fetch cycle.`);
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
      <TextField
        label="Role"
        required
        placeholder="Data Engineer"
        value={label}
        maxLength={120}
        onChange={(event) => setLabel(event.target.value)}
        hint="A specific role, not just “Engineer”. Seniority such as Senior or Lead is ignored."
      />
    </AdminDialog>
  );
}
