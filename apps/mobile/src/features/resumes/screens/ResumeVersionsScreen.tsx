import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import type { ResumeVersion } from '@/data/models';
import { queryPhase, useRestoreVersion, useResume, useResumeVersions } from '@/data/queries';
import { formatRelativeTimeLong } from '@/lib';
import { useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { ConfirmSheet } from '@/ui/ConfirmSheet';
import { Disclosure } from '@/ui/Disclosure';
import { Screen } from '@/ui/Screen';
import { ScreenHeader } from '@/ui/ScreenHeader';
import { SkeletonListRow } from '@/ui/Skeleton';
import { StateView } from '@/ui/StateView';
import { Text } from '@/ui/Text';
import { showAppToast } from '@/ui/Toast';

import { VersionChangeList } from '../components/VersionChangeList';
import { useResumesActions } from '../hooks/useResumesActions';

export type ResumeVersionsScreenProps = { id: string };

const RESTORE_FAILED = 'Couldn’t restore that version. Try again.';
const LOCKED = 'Kept, but older than your plan can open. Pro opens the last 20.';

const versionTitle = (version: ResumeVersion) =>
  `Version ${version.version} · ${formatRelativeTimeLong(version.createdAt)}`;

/**
 * What changed and why (owner, 2026-11-01, toreview §146.5): the resume's versions, newest first,
 * each opening on the lines it added, reworded or left out, and the reason. The newest starts
 * open, because that's what someone comes here to read. Spec-derived (V2 §7.11) from the app's
 * disclosure rows; web's Versions tab shows the same list.
 *
 * An older version can be restored, as on the web (audit M20): it lands as a new version on top, so
 * nothing is lost. One older than the plan opens is listed and says so, with nothing to press.
 */
export function ResumeVersionsScreen({ id }: ResumeVersionsScreenProps) {
  const { spacing, s } = useTheme();
  const actions = useResumesActions();
  const versions = useResumeVersions(id);
  const resume = useResume(id);
  const restore = useRestoreVersion(id);
  const newest = versions.data?.[0]?.id;
  const [opened, setOpened] = useState<string | null | undefined>(undefined);
  // Kept after closing, so the question's words stay put while its sheet leaves.
  const [asked, setAsked] = useState<ResumeVersion | null>(null);
  const [asking, setAsking] = useState(false);
  const open = opened === undefined ? newest : opened;
  const status = queryPhase(versions);

  const page = (children: ReactNode) => (
    <Screen
      scroll
      edges={['top', 'bottom']}
      header={<ScreenHeader title="Versions" onBack={actions.goBack} />}
      headerStyle={{ paddingBottom: spacing[4] }}
      contentContainerStyle={{ paddingBottom: spacing[8], gap: spacing.stack }}
    >
      {children}
    </Screen>
  );

  if (status === 'pending') {
    return page(
      <View accessible accessibilityLabel="Loading versions" style={{ gap: spacing[3] }}>
        {[0, 1, 2].map((key) => (
          <SkeletonListRow key={key} height={s(64)} thumb={0} trailing divider />
        ))}
      </View>,
    );
  }

  if (status === 'error') {
    return page(
      <StateView
        tone="danger"
        icon="AlertTriangle"
        title="Couldn’t load your versions"
        message="Check your connection and try again."
        actionLabel="Try again"
        onAction={() => void versions.refetch()}
      />,
    );
  }

  if (!versions.data?.length) {
    return page(
      <StateView
        art="noHistory"
        icon="ClockRewind"
        title="No versions yet"
        message="Each change to this resume is kept here."
      />,
    );
  }

  const current = resume.data?.currentVersionId ?? newest;
  const next = Math.max(...versions.data.map((version) => version.version)) + 1;

  const confirmRestore = () => {
    if (!asked || restore.isPending) return;
    restore.mutate(asked.id, {
      onSuccess: () => {
        setOpened(undefined);
        showAppToast(`Restored as version ${next}`);
      },
      onError: () => showAppToast(RESTORE_FAILED, 'error'),
      onSettled: () => setAsking(false),
    });
  };

  const rows = page(
    versions.data.map((version) => (
      <Disclosure
        key={version.id}
        mode="row"
        title={versionTitle(version)}
        expanded={open === version.id}
        onToggle={() => setOpened(open === version.id ? null : version.id)}
      >
        <View style={{ gap: spacing[3] }}>
          {version.changeNote ? <Text variant="footnoteStrong">{version.changeNote}</Text> : null}
          {version.locked ? (
            <Text variant="footnote" color="textSecondary">
              {LOCKED}
            </Text>
          ) : (
            <VersionChangeList resumeId={id} versionId={version.id} />
          )}
          {version.locked || version.id === current ? null : (
            <Button
              label="Restore this version"
              variant="secondary"
              onPress={() => {
                setAsked(version);
                setAsking(true);
              }}
            />
          )}
        </View>
      </Disclosure>
    )),
  );

  return (
    <>
      {rows}
      {/* A sibling of the page, never a child of its scroller. */}
      <ConfirmSheet
        open={asking}
        tone="neutral"
        title={`Restore version ${asked?.version ?? ''}?`}
        message={`It becomes version ${next}. Nothing is lost: every version stays here.`}
        confirmLabel="Restore"
        busy={restore.isPending}
        onConfirm={confirmRestore}
        onCancel={() => {
          if (!restore.isPending) setAsking(false);
        }}
      />
    </>
  );
}
