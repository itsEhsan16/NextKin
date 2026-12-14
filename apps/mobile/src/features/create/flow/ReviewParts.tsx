import { useEffect, useState } from 'react';
import { View } from 'react-native';

import type { FigureDraft } from '@/data/models';
import {
  figureKey,
  setFigure,
  setFix,
  type CustomizeChoices,
  type PlanStep,
} from '@/data/models/customize';
import { useAiConsent, useDraftFigure } from '@/data/queries';
import { scaledSheet, useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { OptionSheetHeader } from '@/ui/OptionSheet';
import { Pressable } from '@/ui/Pressable';
import { SegmentedControl } from '@/ui/SegmentedControl';
import { Sheet } from '@/ui/Sheet';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';

import { PlanFigureEditor } from '../components/PlanFigureEditor';
import { FlowCard, FlowDivider, FlowRow, IconTile } from './FlowKit';

/** The round tick at the end of an AI-plan row: solid when on, an empty ring when off. */
function PlanTick({ on }: { on: boolean }) {
  const { colors, sizes, u } = useTheme();
  return on ? (
    <IconTile name="Check" size={24} tone="solid" />
  ) : (
    <View
      style={{
        width: u(24),
        height: u(24),
        borderRadius: u(12),
        borderWidth: sizes.borderThick,
        borderColor: colors.progressTrack,
      }}
    />
  );
}

const FIX_ROWS = [
  {
    fixes: ['headline', 'summary'],
    icon: 'Edit03',
    title: (c: string) => `Summary aimed at ${c}`,
    body: 'Headline and summary for this job',
  },
  {
    fixes: ['skills'],
    icon: 'FilterLines',
    title: () => 'Skills ordered for this job',
    body: 'What it asks for comes first',
  },
  {
    fixes: ['experience'],
    icon: 'Briefcase01',
    title: () => 'Bullets reworded for this job',
    body: 'Your own facts, its words',
  },
] as const;

/**
 * "AI's plan": what the AI will change, each already picked (owner, 2026-11-06). A tap turns one
 * off. Steps that need a real number show the AI's guess to accept, or a field to type it.
 */
export function AiPlanCard({
  company,
  choices,
  onChange,
}: {
  company: string;
  choices: CustomizeChoices;
  onChange: (next: CustomizeChoices) => void;
}) {
  return (
    <FlowCard style={{ paddingVertical: 4 }}>
      {FIX_ROWS.map((row, index) => {
        const on = row.fixes.every((f) => choices.fixes.includes(f));
        return (
          <View key={row.title(company)}>
            {index > 0 ? <FlowDivider /> : null}
            <FlowRow
              icon={row.icon}
              title={row.title(company)}
              body={row.body}
              trailing={<PlanTick on={on} />}
              accessibilityLabel={`${row.title(company)}, ${on ? 'on' : 'off'}`}
              onPress={() =>
                onChange(row.fixes.reduce((next, fix) => setFix(next, fix, !on), choices))
              }
            />
          </View>
        );
      })}
    </FlowCard>
  );
}

/** The bullets the plan offers a real result for — at most three. */
export const resultSteps = (steps: readonly PlanStep[]): PlanStep[] =>
  steps.filter((s) => s.kind === 'number' && s.bullet).slice(0, 3);

/**
 * "Add a result to a bullet", in its own card after "Did you use these?" (owner, 2026-12-10):
 * these ask the reader for a real figure, which is theirs to give, not something the AI changes,
 * so they no longer sit inside "What the AI will change".
 */
export function ResultStepsCard({
  resumeId,
  steps,
  choices,
  onChange,
}: {
  resumeId: string;
  steps: readonly PlanStep[];
  choices: CustomizeChoices;
  onChange: (next: CustomizeChoices) => void;
}) {
  return (
    <FlowCard style={{ paddingVertical: 4 }}>
      {steps.map((step, index) => (
        <View key={step.id}>
          {index > 0 ? <FlowDivider /> : null}
          <NumberStep step={step} resumeId={resumeId} choices={choices} onChange={onChange} />
        </View>
      ))}
    </FlowCard>
  );
}

/**
 * One "add a real result" step (owner, 2026-11-07): a tick like every other plan row. Ticking it
 * opens a sheet with the AI's suggested figure and a field for the real one; unticking drops it.
 * The draft is fetched with the plan, so the sheet opens ready.
 */
function NumberStep({
  step,
  resumeId,
  choices,
  onChange,
}: {
  step: PlanStep;
  resumeId: string;
  choices: CustomizeChoices;
  onChange: (next: CustomizeChoices) => void;
}) {
  const { u } = useTheme();
  const styles = useStyles();
  const bullet = step.bullet!;
  const saved = choices.figures?.[figureKey(bullet.roleId, bullet.index)];
  const draftFigure = useDraftFigure();
  const [draft, setDraft] = useState<FigureDraft | null>(null);
  const [editing, setEditing] = useState(false);

  const { mutate, isIdle } = draftFigure;
  // Drafted ahead only once AI use is agreed: without it, every row's background ask raised the
  // consent dialog while the user was only looking (toreview §262). The editor still asks when
  // they open it, which is a tap of theirs.
  const consented = useAiConsent().data?.granted === true;
  useEffect(() => {
    if (saved || !isIdle || !consented) return;
    mutate(
      { resumeId, roleId: bullet.roleId, line: bullet.index, text: bullet.text },
      { onSuccess: setDraft },
    );
  }, [bullet, consented, isIdle, mutate, resumeId, saved]);

  const save = (text: string | null) =>
    onChange(setFigure(choices, bullet.roleId, bullet.index, text));
  const quoted = `“${bullet.text.length > 60 ? `${bullet.text.slice(0, 58).trim()}…` : bullet.text}”`;
  const body =
    saved ?? (draft?.suggestion ? `${quoted} · AI suggests ${draft.suggestion}` : quoted);

  return (
    <>
      <FlowRow
        icon="Target"
        title={saved ? 'Result added' : 'Add a result to a bullet'}
        body={body}
        trailing={<PlanTick on={!!saved} />}
        accessibilityLabel={`Add a result to a bullet, ${saved ? 'on' : 'off'}`}
        onPress={() => (saved ? save(null) : setEditing(true))}
      />
      {saved ? (
        <Pressable
          feedback="subtle"
          accessibilityRole="button"
          accessibilityLabel="Change the result"
          onPress={() => setEditing(true)}
          style={styles.changeResult}
        >
          <Text variant="footnote" color="brand">
            Change
          </Text>
        </Pressable>
      ) : null}
      <Sheet
        open={editing}
        onClose={() => setEditing(false)}
        height={u(380)}
        avoidKeyboard
        accessibilityLabel="Add a result"
        contentStyle={styles.sheetPad}
      >
        <OptionSheetHeader variant="card" title="Add a result" onClose={() => setEditing(false)} />
        <View style={styles.sheetBody}>
          {editing ? (
            <PlanFigureEditor
              resumeId={resumeId}
              bullet={bullet}
              saved={saved}
              draft={draft}
              onSave={save}
              onDone={() => setEditing(false)}
            />
          ) : null}
        </View>
      </Sheet>
    </>
  );
}

/** The rare settings, out of the way: which roles, length and projects. */
export function MoreOptionsSheet({
  open,
  onClose,
  choices,
  onChange,
}: {
  open: boolean;
  onClose: () => void;
  choices: CustomizeChoices;
  onChange: (next: CustomizeChoices) => void;
}) {
  const { u } = useTheme();
  const styles = useStyles();
  return (
    <Sheet
      open={open}
      onClose={onClose}
      height={u(380)}
      accessibilityLabel="More options"
      contentStyle={styles.sheetPad}
    >
      <OptionSheetHeader title="More options" onClose={onClose} />
      <View style={styles.sheetBody}>
        <Text variant="bodyLgStrong" color="ink">
          Experience
        </Text>
        <SegmentedControl
          segments={[
            { key: 'full', label: 'Every role' },
            { key: 'quick', label: 'Latest 2 roles' },
          ]}
          value={choices.experience}
          onChange={(experience) => onChange({ ...choices, experience })}
        />
        <View style={styles.toggleRow}>
          <View style={styles.flex}>
            <Text variant="bodyLgStrong" color="ink">
              Trim the length
            </Text>
            <Text variant="footnote" color="textSecondary">
              To the pages recruiters read
            </Text>
          </View>
          <Toggle
            label="Trim the length"
            value={choices.fixes.includes('length')}
            onChange={(on) => onChange(setFix(choices, 'length', on))}
          />
        </View>
        <View style={styles.toggleRow}>
          <View style={styles.flex}>
            <Text variant="bodyLgStrong" color="ink">
              Projects
            </Text>
            <Text variant="footnote" color="textSecondary">
              Only the ones that fit
            </Text>
          </View>
          <Toggle
            label="Projects"
            value={choices.fixes.includes('projects')}
            onChange={(on) => onChange(setFix(choices, 'projects', on))}
          />
        </View>
        <Button label="Done" size="xl" block onPress={onClose} />
      </View>
    </Sheet>
  );
}

const useStyles = scaledSheet((_s, u) => ({
  flex: { flex: 1 },
  changeResult: {
    alignSelf: 'flex-start',
    marginLeft: u(56),
    marginTop: -u(6),
    paddingBottom: u(12),
  },
  sheetPad: { paddingHorizontal: u(24), paddingBottom: u(12) },
  sheetBody: { paddingTop: u(8), paddingBottom: u(12), gap: u(16) },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: u(12) },
}));
