'use client';

import type { KbChange } from '@nextkin/shared/models';

import { cn } from '@/lib/cn';
import { AdminIcon, useIconHover } from '@/ui/animated/AdminIcon';

import { AdminCard } from '../../ui/AdminCard';
import { adminButton } from '../../ui/adminButton';
import { FieldChanges } from './FieldChanges';
import { ChangeSummary, UserReports } from './ReviewParts';

/**
 * The change in focus (Figma 410:1771): its summary, its field changes and any user reports.
 */
export function ReviewDetails({
  change,
  position,
  total,
  onStep,
}: {
  change: KbChange;
  position: number;
  total: number;
  onStep: (step: 1 | -1) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-6">
      <AdminCard
        icon="File06"
        title="Change details"
        trailing={
          <div className="flex items-center gap-2">
            <span className="text-caption-m font-normal text-text-tertiary">
              {position} of {total}
            </span>
            <StepButton
              icon="ArrowUp"
              label="Previous change"
              disabled={position <= 1}
              onClick={() => onStep(-1)}
            />
            <StepButton
              icon="ArrowDown"
              label="Next change"
              disabled={position >= total}
              onClick={() => onStep(1)}
            />
          </div>
        }
      >
        <ChangeSummary change={change} />
      </AdminCard>
      <FieldChanges change={change} />
      <UserReports change={change} />
    </div>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onClick,
}: {
  icon: 'ArrowUp' | 'ArrowDown';
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  const { iconRef, hoverProps } = useIconHover();
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      {...hoverProps}
      className={cn(adminButton.small, 'relative w-[38px] px-0 after:absolute after:-inset-1')}
    >
      <AdminIcon ref={iconRef} name={icon} />
    </button>
  );
}
