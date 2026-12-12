import { SegmentedControl } from '@/ui/SegmentedControl';

import type { Period } from './PlanPeriodRow';

export type PeriodSwitchProps = {
  value: Period;
  onChange: (period: Period) => void;
  /** "−55%" beside Yearly, when there is a saving to show. */
  yearlyBadge?: string;
};

/**
 * Monthly / Yearly on the plan screen (§200): the shared segmented control (UX audit K5), with the
 * saving folded into the Yearly label.
 */
export function PeriodSwitch({ value, onChange, yearlyBadge }: PeriodSwitchProps) {
  return (
    <SegmentedControl<Period>
      segments={[
        { key: 'monthly', label: 'Monthly' },
        { key: 'annual', label: yearlyBadge ? `Yearly ${yearlyBadge}` : 'Yearly' },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
