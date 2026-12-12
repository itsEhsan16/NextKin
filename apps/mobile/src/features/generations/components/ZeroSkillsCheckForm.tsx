import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { ZeroResolution } from '@/data/models';
import { scaledSheet, useTheme } from '@/theme';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Text } from '@/ui/Text';
import { Toggle } from '@/ui/Toggle';

import { CheckHeader } from './ZeroCheckParts';

// ZERO 04's spacing at 390, in artboard units (as the one-guess forms).
const HEADER_TO_LIST = 14 / 0.75;
const LIST_TO_SAVE = 20 / 0.75;

/**
 * Every guessed skill on one screen (UX audit C3, owner 2026-12-07): a switch per skill, on as the
 * draft wrote it, and one Save. Each skill still resolves on its own (kept, or removed when its
 * switch is off), so the repo, the progress count and the download lock work as before; only the
 * one-screen-per-skill walk is gone. Roles, projects and schools stay one per screen. Renaming a
 * skill moved to the resume editor, where every other skill is edited.
 */
export function SkillsCheckForm({
  skills,
  subtitle,
  busy,
  error,
  onResolveAll,
}: {
  skills: readonly string[];
  subtitle: string;
  busy: boolean;
  error?: string;
  onResolveAll: (resolutions: ZeroResolution[]) => void;
}) {
  const { colors, spacing } = useTheme();
  const styles = useStyles();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const kept = skills.length - off.size;

  const flip = (skill: string, keep: boolean) =>
    setOff((current) => {
      const next = new Set(current);
      if (keep) next.delete(skill);
      else next.add(skill);
      return next;
    });

  const save = () =>
    onResolveAll(
      skills.map((skill) =>
        off.has(skill)
          ? { kind: 'skill', skill, remove: true }
          : { kind: 'skill', skill, name: skill },
      ),
    );

  return (
    <View>
      <CheckHeader title="Do you have these skills?" subtitle={subtitle} />
      <Card radius="card" padding={0} style={styles.list}>
        {skills.map((skill, index) => (
          <View key={skill}>
            {index > 0 ? (
              <View
                style={[
                  styles.rule,
                  { marginHorizontal: spacing.cardPad, backgroundColor: colors.divider },
                ]}
              />
            ) : null}
            <View
              style={[
                styles.row,
                { paddingHorizontal: spacing.cardPad, paddingVertical: spacing[3] },
              ]}
            >
              <Text variant="bodyLgStrong" style={styles.name}>
                {skill}
              </Text>
              <Toggle
                value={!off.has(skill)}
                onChange={(keep) => flip(skill, keep)}
                label={`Keep ${skill}`}
              />
            </View>
          </View>
        ))}
      </Card>
      {error ? (
        <Text variant="footnote" color="danger" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Button
        size="xl"
        label={
          kept === skills.length
            ? 'Keep all and next'
            : kept === 0
              ? 'Remove all and next'
              : `Keep ${kept} and next`
        }
        block
        loading={busy}
        onPress={save}
        style={styles.save}
      />
    </View>
  );
}

const useStyles = scaledSheet((s, _u, space) => ({
  list: { marginTop: s(HEADER_TO_LIST) },
  rule: { height: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[3] },
  name: { flex: 1 },
  error: { marginTop: space[2] },
  save: { marginTop: s(LIST_TO_SAVE) },
}));
