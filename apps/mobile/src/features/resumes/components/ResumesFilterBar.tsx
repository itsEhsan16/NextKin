import { StyleSheet, View } from 'react-native';

import { RESUME_SORT_LABEL, type ResumeSort } from '@/data/models';
import { useTheme } from '@/theme';
import { FilterChip } from '@/ui/Chip';
import { SortControl } from '@/ui/SortControl';

import type { ResumeTypeFilter } from '../resumesStore';

export type ResumesFilterBarProps = {
  typeFilter: ResumeTypeFilter;
  onChangeTypeFilter: (filter: ResumeTypeFilter) => void;
  sort: ResumeSort;
  onPressSort: () => void;
};

/** All / Resumes / Cover Letters (Figma 1:1378). */
const TYPE_PILLS: readonly { key: ResumeTypeFilter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'resume', label: 'Resumes' },
  { key: 'cover_letter', label: 'Cover letters' },
];

/**
 * The part of the Resumes chrome that scrolls: type pills + sort. The usage meter moved after the
 * list (UX audit R2).
 *
 * Split out of `ResumesHeader` so the title and search rows above it can be pinned; that
 * component is the other half. The wrapper deliberately carries no `gap` — the children bring
 * their own margins and a gap would add to them rather than replace them.
 */
export function ResumesFilterBar({
  typeFilter,
  onChangeTypeFilter,
  sort,
  onPressSort,
}: ResumesFilterBarProps) {
  const { sizes, spacing } = useTheme();

  return (
    <View>
      <View style={[styles.filterRow, { marginTop: sizes.headerContentGap }]}>
        <View style={[styles.pills, { gap: spacing[2] }]}>
          {TYPE_PILLS.map((pill) => (
            <FilterChip
              key={pill.key}
              label={pill.label}
              variant="select"
              selected={typeFilter === pill.key}
              onPress={() => onChangeTypeFilter(pill.key)}
            />
          ))}
        </View>
        <SortControl
          label={RESUME_SORT_LABEL[sort]}
          hint="Changes the document order"
          onPress={onPressSort}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  filterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pills: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', flexShrink: 1 },
});
