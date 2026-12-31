import type { User } from '@nextkin/shared/models';
import { useUpdateName } from '@nextkin/shared/queries';
import { useState, type FormEvent } from 'react';

import { cn } from '@/lib/cn';
import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';
import { fieldBox } from '@/ui/fieldBox';

import { InfoRow } from './InfoList';

const MAX = 100;

/** The account's name, edited in its own row (toreview §322). Resumes keep the name on their page. */
export function NameRow({ user }: { user: User }) {
  const update = useUpdateName();
  const [draft, setDraft] = useState<{ firstName: string; lastName: string } | null>(null);

  if (!draft) {
    return (
      <InfoRow
        label="Full name"
        trailing={
          <Button
            variant="secondary"
            size="sm"
            aria-label="Edit name"
            onClick={() => setDraft({ firstName: user.firstName, lastName: user.lastName })}
          >
            Edit
          </Button>
        }
      >
        {`${user.firstName} ${user.lastName}`}
      </InfoRow>
    );
  }

  const ready = draft.firstName.trim().length > 0;
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!ready || update.isPending) return;
    update.mutate(
      { firstName: draft.firstName.trim(), lastName: draft.lastName.trim() },
      {
        onSuccess: () => setDraft(null),
        onError: () => showToast('We couldn’t save your name. Try again.', { tone: 'error' }),
      },
    );
  };

  return (
    <InfoRow label="Full name">
      <form onSubmit={save} className="flex w-full flex-wrap items-center gap-2">
        <input
          autoFocus
          aria-label="First name"
          autoComplete="given-name"
          maxLength={MAX}
          value={draft.firstName}
          onChange={(event) => setDraft({ ...draft, firstName: event.target.value })}
          className={cn(fieldBox, 'max-w-44 px-3')}
        />
        <input
          aria-label="Last name"
          autoComplete="family-name"
          maxLength={MAX}
          value={draft.lastName}
          onChange={(event) => setDraft({ ...draft, lastName: event.target.value })}
          className={cn(fieldBox, 'max-w-44 px-3')}
        />
        <Button
          type="submit"
          size="sm"
          disabled={!ready}
          loading={update.isPending}
          busyLabel="Saving…"
        >
          Save
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setDraft(null)}>
          Cancel
        </Button>
      </form>
    </InfoRow>
  );
}
