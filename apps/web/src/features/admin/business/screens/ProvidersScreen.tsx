'use client';

import { useAdminJobProviders } from '@nextkin/shared/queries';

import { Skeleton } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';

import { CardEmpty } from '../../ui/AdminCard';
import { AdminPage } from '../../ui/AdminPage';
import { ProviderCard } from '../providers/ProviderCard';
import { NoteBar } from '../ui/BusinessParts';

/**
 * Job providers (Figma 408:3596): each search source with its health and on/off switch, its
 * write-only key, today's calls against the daily ceiling, its error rate and the attribution it
 * asks for. Every change is audited.
 */
export function ProvidersScreen() {
  const providers = useAdminJobProviders();

  return (
    <AdminPage
      title="Job providers"
      subtitle="Job search sources, their keys, daily call ceilings and attribution rules. Every change is audited."
    >
      {providers.isPending ? (
        <div aria-hidden className="grid gap-4 @admin-lg/admin:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-[415px] rounded-lg" />
          ))}
        </div>
      ) : providers.isError ? (
        <StateView
          tone="danger"
          title="Couldn’t load the job providers"
          message="Search keeps running on its current settings."
          actionLabel="Try again"
          onAction={() => void providers.refetch()}
        />
      ) : providers.data.length === 0 ? (
        <div className="rounded-lg border border-neutral-200 bg-surface-card">
          <CardEmpty title="No job providers" message="Job search has no sources set up yet." />
        </div>
      ) : (
        <div className="grid gap-4 @admin-lg/admin:grid-cols-2">
          {providers.data.map((provider, index) => (
            <ProviderCard key={provider.provider} provider={provider} index={index} />
          ))}
        </div>
      )}

      <NoteBar icon="Lock01" title="Provider keys">
        Keys are write-only. Once saved, nobody can see them again; replace a key to change it.
      </NoteBar>
    </AdminPage>
  );
}
