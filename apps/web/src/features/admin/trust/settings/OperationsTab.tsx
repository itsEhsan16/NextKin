'use client';

import { useState } from 'react';

import {
  APP_PLATFORM_LABEL,
  APP_VERSION,
  compareAppVersions,
  type AdminOperations,
  type AppPlatform,
} from '@nextkin/shared/models';
import { useAdminOperations, useSetAiEnabled, useSetAppVersions } from '@nextkin/shared/queries';

import { showToast } from '@/lib/toast';
import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { errorMessage } from '../../content/format';
import { AdminBadge } from '../../ui/AdminBadge';
import { AdminCard, CardEmpty } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { AdminDialog } from '../../ui/AdminDialog';
import { TextArea, TextField } from '../../ui/AdminForm';
import { formatReceived, formatShortDay } from '../trustFormat';

const LEGAL_LABEL: Record<AdminOperations['legal'][number]['key'], string> = {
  terms: 'Terms of service',
  privacy: 'Privacy policy',
  faq: 'Help answers',
};
const PLATFORMS: AppPlatform[] = ['ios', 'android'];

/**
 * Settings › Operations (audit M30): the switch that turns every AI feature off, the app versions
 * phones are asked to run, and the published versions of the legal text. Both changes ask a second
 * time before they are sent, and the server audits them.
 */
export function OperationsTab() {
  const operations = useAdminOperations();
  if (operations.isPending) {
    return (
      <div aria-hidden className="grid gap-6 @admin-xl/admin:grid-cols-[minmax(0,1fr)_440px]">
        <Skeleton className="h-[420px] rounded-lg" />
        <Skeleton className="h-[320px] rounded-lg" />
      </div>
    );
  }
  if (operations.isError) {
    return (
      <StateView
        tone="danger"
        title="Couldn’t load operations"
        actionLabel="Try again"
        onAction={() => void operations.refetch()}
      />
    );
  }
  const { ai, versions, legal } = operations.data;
  return (
    <div className="grid items-start gap-6 @admin-xl/admin:grid-cols-[minmax(0,1fr)_440px]">
      <div className="flex min-w-0 flex-col gap-6">
        <AiCard ai={ai} />
        <AdminCard icon="Monitor01" title="App versions" bodyClassName="gap-6">
          <p className="text-body-s text-text-secondary">
            Phones below the oldest version can only open the update screen.
          </p>
          {PLATFORMS.map((platform) => (
            <VersionForm
              // Starts again from what was saved.
              key={`${platform}:${versions[platform].minimum}:${versions[platform].latest}`}
              platform={platform}
              saved={versions[platform]}
            />
          ))}
        </AdminCard>
      </div>
      <LegalCard legal={legal} />
    </div>
  );
}

function AiCard({ ai }: { ai: AdminOperations['ai'] }) {
  const setAi = useSetAiEnabled();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState('');
  const next = !ai.enabled;

  const confirm = () =>
    setAi.mutate(
      { enabled: next, reason: reason.trim() },
      {
        onSuccess: () => {
          setAsking(false);
          showToast(next ? 'AI is back on' : 'AI is off');
        },
        onError: (error) => showToast(errorMessage(error), { tone: 'error' }),
      },
    );

  return (
    <AdminCard
      icon="Stars02"
      title="AI features"
      trailing={
        <AdminBadge tone={ai.enabled ? 'success' : 'danger'} dot>
          {ai.enabled ? 'On' : 'Off'}
        </AdminBadge>
      }
      bodyClassName="gap-4"
    >
      <p className="text-body-s text-text-secondary">
        {ai.enabled
          ? 'Turning AI off stops every new AI request. People see that AI is paused, and nothing is taken from their plan.'
          : 'AI is paused for everyone. Saved resumes, jobs and downloads still work.'}
        {ai.changedAt && ` Last changed ${formatReceived(ai.changedAt)}.`}
      </p>
      <button
        type="button"
        onClick={() => {
          setReason('');
          setAsking(true);
        }}
        className={`${ai.enabled ? adminButton.danger : adminButton.primary} self-start`}
      >
        {ai.enabled ? 'Turn AI off' : 'Turn AI back on'}
      </button>
      <AdminDialog
        open={asking}
        onOpenChange={setAsking}
        icon={next ? 'Stars02' : 'AlertTriangle'}
        tone={next ? 'brand' : 'danger'}
        title={next ? 'Turn AI back on?' : 'Turn AI off for everyone?'}
        description={
          next
            ? 'People can start AI requests again straight away. This is recorded in the audit log.'
            : 'Every new AI request is refused until someone turns it back on. This is recorded in the audit log.'
        }
        confirm={{
          label: next ? 'Turn AI on' : 'Turn AI off',
          variant: next ? 'primary' : 'danger',
          onConfirm: confirm,
          disabled: reason.trim().length < 3,
          busy: setAi.isPending,
        }}
      >
        <TextArea
          label="Reason"
          required
          maxLength={500}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          hint="Only staff see this."
        />
      </AdminDialog>
    </AdminCard>
  );
}

function VersionForm({
  platform,
  saved,
}: {
  platform: AppPlatform;
  saved: AdminOperations['versions'][AppPlatform];
}) {
  const setVersions = useSetAppVersions();
  const [minimum, setMinimum] = useState(saved.minimum ?? '');
  const [latest, setLatest] = useState(saved.latest ?? '');
  const [asking, setAsking] = useState(false);
  const name = APP_PLATFORM_LABEL[platform];

  const bad = (value: string) => value !== '' && !APP_VERSION.test(value);
  const complete = APP_VERSION.test(minimum) && APP_VERSION.test(latest);
  const inverted = complete && compareAppVersions(minimum, latest) > 0;
  const changed = minimum !== (saved.minimum ?? '') || latest !== (saved.latest ?? '');

  const confirm = () =>
    setVersions.mutate(
      { platform, minimum, latest },
      {
        onSuccess: () => {
          setAsking(false);
          showToast(`${name} versions saved`);
        },
        onError: (error) => showToast(errorMessage(error), { tone: 'error' }),
      },
    );

  return (
    <form
      aria-label={`${name} versions`}
      onSubmit={(event) => {
        event.preventDefault();
        if (complete && !inverted && changed) setAsking(true);
      }}
      className="flex flex-col gap-3 border-t border-neutral-100 pt-5"
    >
      <p className="text-body-s font-semibold text-text-primary">{name}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Oldest version allowed"
          placeholder="1.0.0"
          value={minimum}
          onChange={(event) => setMinimum(event.target.value.trim())}
          error={
            bad(minimum)
              ? 'Use three numbers, like 1.4.0.'
              : inverted
                ? 'This can’t be newer than the latest version.'
                : undefined
          }
        />
        <TextField
          label="Latest version in the store"
          placeholder="1.0.0"
          value={latest}
          onChange={(event) => setLatest(event.target.value.trim())}
          error={bad(latest) ? 'Use three numbers, like 1.4.0.' : undefined}
        />
      </div>
      <button
        type="submit"
        disabled={!complete || inverted || !changed}
        className={`${adminButton.secondary} self-start`}
      >
        Save {name} versions
      </button>
      <AdminDialog
        open={asking}
        onOpenChange={setAsking}
        icon="AlertTriangle"
        tone="warning"
        title={`Change the ${name} versions?`}
        description={`Anyone on ${name} below ${minimum} has to update before they can use the app. Check that ${latest} is in the store first. This is recorded in the audit log.`}
        confirm={{ label: 'Save versions', onConfirm: confirm, busy: setVersions.isPending }}
      />
    </form>
  );
}

function LegalCard({ legal }: { legal: AdminOperations['legal'] }) {
  return (
    <AdminCard icon="Scale02" title="Published text">
      {legal.length === 0 ? (
        <CardEmpty title="Nothing published" message="Published versions show here." />
      ) : (
        <ul className="flex flex-col">
          {legal.map((entry) => (
            <li
              key={`${entry.key}:${entry.version}`}
              className="flex items-center justify-between gap-3 border-b border-neutral-100 py-3 text-body-s last:border-b-0"
            >
              <span className="font-medium text-text-primary">{LEGAL_LABEL[entry.key]}</span>
              <span className="text-text-secondary">
                Version {entry.version}
                {entry.publishedAt && ` · ${formatShortDay(entry.publishedAt)}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="pt-3 text-body-s text-text-tertiary">
        New versions ship with a release. Who accepted which version isn’t recorded.
      </p>
    </AdminCard>
  );
}
