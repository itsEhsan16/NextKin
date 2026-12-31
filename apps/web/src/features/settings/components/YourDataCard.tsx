'use client';

import { useDataExport, useDataExportLink, useRequestDataExport } from '@nextkin/shared/queries';

import { AccountCard } from '@/features/account/components/AccountCard';
import { cn } from '@/lib/cn';
import { exportLine } from '@/lib/dataExport';
import { showToast } from '@/lib/toast';
import {
  NavDocumentsIllustration,
  SettingsDeleteIllustration,
  SettingsExportIllustration,
} from '@/ui/illustrations';

import { SETTING_LIST, SettingRow } from './SettingRow';
import { BUTTON_VARIANT } from '@/ui/buttonStyles';

const ACTION = 'h-control-sm min-w-32 shrink-0 rounded-md px-3.5 text-body-s font-semibold';

const WAITING = 'aria-disabled:cursor-default aria-disabled:opacity-60';

/** The download row's own line until an archive has been asked for (the mockup's). */
const EXPORT_IDLE = 'Get a copy of your profile, resumes, and activity data.';

/**
 * "Your data" (Privacy & data mockup). Download runs the data export (V2 §8.5), and the row's line says where it has got to. Once it is ready the button
 * downloads the zip, by a link asked for on the press, and a second one makes a newer copy. While
 * the archive builds, the button stays focusable but does nothing (`aria-disabled`), so a keyboard user keeps their place.
 * "Delete my data" is the account's deletion, which Settings → Delete account carries. The mockup's
 * "Manage data preferences" had nowhere to go and is gone (`toreview.md` §30, §321).
 */
export function YourDataCard({ onOpenDelete }: { onOpenDelete: () => void }) {
  const dataExport = useDataExport();
  const requestExport = useRequestDataExport();
  const link = useDataExportLink();
  const status = dataExport.data?.status;
  const preparing = status === 'preparing' || requestExport.isPending;
  const ready = status === 'ready' && !requestExport.isPending;
  const busy = preparing || link.isPending;
  // The link answers as an attachment, so the page stays where it is.
  const download = () =>
    link.mutate(undefined, {
      onSuccess: ({ url }) => window.location.assign(url),
      onError: () =>
        showToast('We couldn’t get the download. Try again, or prepare a new copy.', {
          tone: 'error',
        }),
    });

  return (
    <AccountCard
      Art={NavDocumentsIllustration}
      title="Your data"
      description="Download your data or delete it."
    >
      <ul className={SETTING_LIST}>
        <SettingRow
          Icon={SettingsExportIllustration}
          title="Download your data"
          line={<span role="status">{exportLine(dataExport.data, EXPORT_IDLE)}</span>}
          control={(lineId) => (
            <div className="flex flex-wrap justify-end gap-2">
              {ready && (
                <button
                  type="button"
                  aria-describedby={lineId}
                  aria-disabled={busy}
                  onClick={() => {
                    if (!busy) requestExport.mutate();
                  }}
                  className={cn(BUTTON_VARIANT.secondary, ACTION, WAITING)}
                >
                  Prepare a new copy
                </button>
              )}
              <button
                type="button"
                aria-describedby={lineId}
                aria-disabled={busy}
                onClick={() => {
                  if (busy) return;
                  if (ready) download();
                  else requestExport.mutate();
                }}
                className={cn(BUTTON_VARIANT['brand-secondary'], ACTION, WAITING)}
              >
                {ready ? 'Download zip' : 'Prepare my data'}
              </button>
            </div>
          )}
        />
        <SettingRow
          Icon={SettingsDeleteIllustration}
          title="Delete my data"
          line="Deleting your account deletes your data with it."
          // One way to delete, the Delete account section (ST-19).
          control={(lineId) => (
            <button
              type="button"
              aria-describedby={lineId}
              onClick={onOpenDelete}
              className={cn(BUTTON_VARIANT['danger-secondary'], ACTION)}
            >
              Delete account
            </button>
          )}
        />
      </ul>
    </AccountCard>
  );
}
