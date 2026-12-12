import { Pill } from '@/ui/Pill';

/**
 * The small rounded label on the plan screen: grey for a statement of where the reader stands
 * ("Free plan", "Your plan"), brand tint for a plan's own ribbon ("Save 55%"). The shared `Pill`
 * (UX audit K1).
 */
export function PlanPill({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'brand';
}) {
  return <Pill label={label} tone={tone} />;
}
