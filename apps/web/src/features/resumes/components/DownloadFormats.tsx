'use client';

import type { ExportFormat } from '@nextkin/shared/queries';
import { useSubscription } from '@nextkin/shared/queries';
import * as Dropdown from '@radix-ui/react-dropdown-menu';
import { useRouter } from 'next/navigation';

import { cn } from '@/lib/cn';
import { PLANS_LINK } from '@/lib/sales';
import { buttonClass } from '@/ui/Button';
import { MenuItem } from '@/ui/FilterDropdown';
import { ChevronDownIcon } from '@/ui/icons';
import { Clipboard, File06 } from '@/ui/lineIcons';
import { menuSurfaceMotion } from '@/ui/menuMotion';
import { Tag } from '@/ui/Tag';

type OtherFormat = Exclude<ExportFormat, 'pdf'>;

/**
 * The formats besides PDF, as menu rows (audit H12; the phone's export sheet): Word for a portal
 * that asks for one, on Pro, and plain text for a portal's paste box, on every plan. On Free the
 * Word row stays and leads to the plan (V2 §13.5).
 */
export function DownloadFormatItems({
  onSelect,
  disabled = false,
}: {
  onSelect: (format: OtherFormat) => void;
  disabled?: boolean;
}) {
  const router = useRouter();
  const locked = useSubscription().data?.plan === 'free';
  const glyph = 'size-4 shrink-0 text-text-secondary';
  return (
    <>
      <MenuItem
        disabled={disabled}
        onSelect={() => (locked ? router.push(PLANS_LINK.href) : onSelect('docx'))}
      >
        <File06 aria-hidden className={glyph} />
        <span className="flex-1">Download Word</span>
        {locked && <Tag tone="brand">Pro</Tag>}
      </MenuItem>
      <MenuItem disabled={disabled} onSelect={() => onSelect('txt')}>
        <Clipboard aria-hidden className={glyph} />
        Download plain text
      </MenuItem>
    </>
  );
}

/** The arrow beside a "Download PDF" button: PDF stays one press, the other formats open here. */
export function DownloadFormats({
  onSelect,
  disabled,
  size = 'md',
  className,
}: {
  onSelect: (format: OtherFormat) => void;
  disabled?: boolean;
  size?: 'md' | 'lg';
  className?: string;
}) {
  return (
    <Dropdown.Root>
      <Dropdown.Trigger asChild>
        <button
          type="button"
          aria-label="Other formats"
          title="Other formats"
          disabled={disabled}
          className={cn(
            buttonClass({ variant: 'secondary', size }),
            size === 'lg' ? 'size-control-lg' : 'size-control-md',
            'shrink-0 px-0',
            className,
          )}
        >
          <ChevronDownIcon aria-hidden className="size-4" />
        </button>
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content
          align="end"
          sideOffset={6}
          className={cn(
            'z-dropdown min-w-56 rounded-lg border border-border-subtle bg-surface-card p-1.5 shadow-popover outline-none',
            menuSurfaceMotion,
          )}
        >
          <DownloadFormatItems onSelect={onSelect} />
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
}
