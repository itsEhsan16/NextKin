import type { Route } from 'next';
import Link from 'next/link';
import { useId, type ComponentType, type ReactNode, type SVGProps } from 'react';

import { cn } from '@/lib/cn';
import { EditIcon } from '@/ui/icons';
import { pressable } from '@/ui/pressable';
import { buttonClass } from '@/ui/Button';
import { cardPad, cardSurface } from '@/ui/Card';

export type ProfileCardProps = {
  title: string;
  /** The duotone glyph before the title (476:648, 667, 718, 878, 913, 1017). */
  Art?: ComponentType<SVGProps<SVGSVGElement>>;
  /** The line under the title: Profile information's "This information is used across…". */
  description?: string;
  /** The header's "Edit": opens the card's editor (toreview §294.7), or a page that edits it. */
  action?: { kind: 'edit'; onClick: () => void } | { kind: 'editAt'; href: Route };
  /** More header buttons, drawn before Edit: Experience's "Add". */
  actions?: ReactNode;
  /** How many the section holds, beside its title: "Skills 14". */
  count?: number;
  /** The section's anchor, which the page's section nav scrolls to (toreview §295). */
  id?: string;
  children: ReactNode;
  className?: string;
};

/**
 * One section of the Profile page (476:645-1014, reworked in toreview §295): a duotone glyph and a
 * title on the left, its buttons on the right, and the section under them. Its top clears the
 * pinned top bar when the section nav scrolls to it.
 */
export function ProfileCard({
  title,
  Art,
  description,
  action,
  actions,
  count,
  id,
  children,
  className,
}: ProfileCardProps) {
  const titleId = useId();

  return (
    <section
      id={id}
      aria-labelledby={titleId}
      className={cn(cardSurface, cardPad, 'scroll-mt-below-topbar', className)}
    >
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 id={titleId} className="flex items-center gap-3 text-title-l text-text-primary">
            {Art && <Art aria-hidden className="h-auto w-8 shrink-0" />}
            {title}
            {count !== undefined && count > 0 && (
              <span
                aria-hidden
                className="rounded-full bg-surface-muted px-2 py-0.5 text-body-s font-semibold text-text-tertiary"
              >
                {count}
              </span>
            )}
          </h2>
          {description && <p className="mt-1 text-body-s text-text-tertiary">{description}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2 self-start">
          {actions}
          {action?.kind === 'edit' && (
            <button
              type="button"
              onClick={action.onClick}
              aria-label={`Edit ${title.toLowerCase()}`}
              className={cn(buttonClass({ variant: 'secondary', size: 'sm' }), pressable)}
            >
              <EditIcon className="size-3.5" />
              Edit
            </button>
          )}
          {action?.kind === 'editAt' && (
            <Link
              href={action.href}
              aria-label={`Edit ${title.toLowerCase()}`}
              className={cn(buttonClass({ variant: 'secondary', size: 'sm' }), pressable)}
            >
              <EditIcon className="size-3.5" />
              Edit
            </Link>
          )}
        </div>
      </div>
      {children}
    </section>
  );
}

/** The full-width lavender-edged action under a list: "Manage experience" (476:712). */
export const cardFooterAction = cn(
  buttonClass({ variant: 'secondary', size: 'lg' }),
  'mt-5 w-full',
);
