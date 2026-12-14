'use client';

import type { Experience } from '@nextkin/shared/models';
import { useState } from 'react';

import { cn } from '@/lib/cn';
import { buttonClass } from '@/ui/Button';
import { CollapseFade } from '@/ui/CollapseFade';
import { ChevronDownIcon, MoreVerticalIcon, PlusIcon } from '@/ui/icons';
import { ProfileExperienceIllustration } from '@/ui/illustrations';
import { iconButton } from '@/ui/iconButton';
import { pressable } from '@/ui/pressable';
import { textLink } from '@/ui/textLink';

import { roleDates, sectionElementId } from '../profileLibrary';
import { ProfileCard } from './ProfileCard';
import { useExperienceEditors } from './edit/ProfileListEditors';

/**
 * The employer's initial on a tile (476:695, 704). The board alternates a pale tile and an ink
 * one down the list rather than drawing logos, so the page does the same by position.
 */
export function InitialTile({ letter, index }: { letter: string; index: number }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-md text-body-l font-semibold',
        index % 2 === 0 ? 'bg-neutral-100 text-text-primary' : 'bg-neutral-900 text-neutral-0',
      )}
    >
      {letter.charAt(0).toUpperCase()}
    </span>
  );
}

/** A role's bullets, folded behind "Show details" so the page stays short (toreview §295). */
function RoleDetails({ role }: { role: Experience }) {
  const [open, setOpen] = useState(false);
  const lines = role.highlights ?? [];
  if (lines.length === 0) return null;
  return (
    <div className="mt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((was) => !was)}
        className={cn(textLink, 'flex items-center gap-1 text-body-m')}
      >
        {open ? 'Hide details' : `Show details (${lines.length})`}
        <ChevronDownIcon
          aria-hidden
          className={cn(
            'size-4 transition-transform duration-base ease-standard',
            open && 'rotate-180',
          )}
        />
      </button>
      <CollapseFade open={open} axis="vertical" inert={!open}>
        <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-4.5 text-body-m text-text-secondary marker:text-text-tertiary">
          {lines.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      </CollapseFade>
    </div>
  );
}

/**
 * "Experience" (476:664): each role with its employer's initial, where and when, and its bullets
 * folded. Add opens a new role; Edit, the whole list; a role's ⋮, that role (toreview §294.7).
 */
export function ExperienceCard({ roles }: { roles: Experience[] }) {
  const { editors, openList, openRole, openNew } = useExperienceEditors(roles);
  return (
    <ProfileCard
      id={sectionElementId('experience')}
      title="Experience"
      count={roles.length}
      Art={ProfileExperienceIllustration}
      actions={
        <button
          type="button"
          onClick={openNew}
          aria-label="Add a role"
          className={cn(buttonClass({ variant: 'ghost', size: 'sm' }), pressable)}
        >
          <PlusIcon className="size-3.5" />
          Add
        </button>
      }
      action={roles.length > 0 ? { kind: 'edit', onClick: openList } : undefined}
    >
      {roles.length === 0 ? (
        <p className="mt-3 text-body-m text-text-tertiary">
          Add the roles you&apos;ve held. Job matches and tailored resumes draw on them.
        </p>
      ) : (
        <ul className="mt-5 flex flex-col divide-y divide-border-subtle">
          {roles.map((role, index) => (
            <li key={role.id} className="flex items-start gap-3.5 py-4 first:pt-0 last:pb-0">
              <InitialTile letter={role.company} index={index} />
              <div className="min-w-0 flex-1">
                <p className="text-body-l font-semibold text-text-primary">{role.title}</p>
                <p className="mt-0.5 text-body-m text-text-secondary">
                  <span className="font-semibold">{role.company}</span>
                  {role.location && <span className="text-text-tertiary"> · {role.location}</span>}
                </p>
                <p className="mt-0.5 whitespace-pre text-body-s text-text-tertiary">
                  {roleDates(role)}
                </p>
                {role.summary && (
                  <p className="mt-1.5 text-body-m text-text-secondary">{role.summary}</p>
                )}
                <RoleDetails role={role} />
              </div>
              <button
                type="button"
                aria-label={`Edit ${role.title} at ${role.company}`}
                onClick={() => openRole(role.id)}
                className={cn(iconButton, '-mr-2 -mt-1 shrink-0 text-text-secondary')}
              >
                <MoreVerticalIcon className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {editors}
    </ProfileCard>
  );
}
