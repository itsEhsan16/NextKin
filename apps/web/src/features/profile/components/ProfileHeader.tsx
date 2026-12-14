'use client';

import type { LinkKind, Profile, User } from '@nextkin/shared/models';
import { useState } from 'react';

import {
  AVAILABILITY_PILL,
  displayUrl,
  experienceBand,
  preferredJobType,
} from '@/features/account/accountLibrary';
import { cn } from '@/lib/cn';
import { buttonClass } from '@/ui/Button';
import { cardPad, cardSurface } from '@/ui/Card';
import {
  CameraIcon,
  EditIcon,
  GlobeIcon,
  LinkIcon,
  LocationOutlineIcon,
  MailIcon,
  PhoneIcon,
  PlusIcon,
} from '@/ui/icons';
import { pressable } from '@/ui/pressable';
import { Soon, soonControl } from '@/ui/Soon';
import { Tag } from '@/ui/Tag';
import { UserAvatar } from '@/ui/UserAvatar';

import { sectionElementId } from '../profileLibrary';
import { DetailsDialog } from './edit/DetailsDialog';
import { LinksDialog } from './edit/LinksDialog';

const isSite = (kind: LinkKind | undefined): boolean => kind === 'website' || kind === 'portfolio';

const META = 'flex min-w-0 items-center gap-1.5';

/**
 * The top of the profile (toreview §295): who this is at a glance. It takes the place of the
 * board's Profile information, Key information and Social links cards, which repeated each other;
 * one Edit covers the lines and a second the links.
 */
export function ProfileHeader({ user, profile }: { user: User; profile: Profile }) {
  const [editing, setEditing] = useState<'details' | 'links' | null>(null);
  const name = `${user.firstName} ${user.lastName}`.trim();
  const jobType = preferredJobType(profile);
  const facts = [
    profile.yearsExperience != null ? `${experienceBand(profile.yearsExperience)} experience` : '',
    jobType,
  ].filter(Boolean);

  return (
    <section
      id={sectionElementId('details')}
      aria-label="Profile details"
      className={cn(cardSurface, cardPad, 'scroll-mt-below-topbar')}
    >
      <div className="flex flex-wrap items-start gap-5">
        <div className="relative shrink-0">
          <UserAvatar
            name={name}
            avatarUrl={user.avatarUrl}
            className="size-20 rounded-full bg-neutral-100 text-h2"
          />
          {/* No picker behind it yet; inert until uploads exist. */}
          <Soon>
            <button
              aria-disabled="true"
              type="button"
              aria-label="Change profile photo"
              className={cn(
                'absolute -bottom-0.5 -right-0.5 flex size-7 items-center justify-center rounded-full border border-border-subtle bg-surface-card text-text-secondary shadow-card',
                soonControl,
              )}
            >
              <CameraIcon className="size-3.5" />
            </button>
          </Soon>
        </div>

        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-h2 text-text-primary">{name}</h2>
            <Tag tone="success" shape="pill" className="gap-1.5">
              <span aria-hidden className="size-1.5 rounded-full bg-success-600" />
              {AVAILABILITY_PILL[profile.preferences.availability]}
            </Tag>
          </div>
          <p className="mt-1 text-body-l font-semibold text-text-secondary">
            {profile.headline || 'Add your job title'}
          </p>
          {profile.tagline && (
            <p className="mt-1 text-body-m italic text-text-tertiary">“{profile.tagline}”</p>
          )}

          <ul
            aria-label="Key facts"
            className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-body-m text-text-secondary"
          >
            {profile.location && (
              <li className={META}>
                <LocationOutlineIcon aria-hidden className="size-4 shrink-0 text-text-tertiary" />
                {profile.location}
              </li>
            )}
            {facts.map((fact) => (
              <li key={fact} className={META}>
                <span aria-hidden className="size-1 rounded-full bg-neutral-300" />
                {fact}
              </li>
            ))}
          </ul>
          <ul
            aria-label="Contact details"
            className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1.5 text-body-m text-text-tertiary"
          >
            <li className={META}>
              <MailIcon aria-hidden className="size-4 shrink-0" />
              <span className="truncate">{user.email}</span>
            </li>
            {profile.phone && (
              <li className={META}>
                <PhoneIcon aria-hidden className="size-4 shrink-0" />
                {profile.phone}
              </li>
            )}
          </ul>
        </div>

        <button
          type="button"
          onClick={() => setEditing('details')}
          aria-label="Edit profile details"
          className={cn(buttonClass({ variant: 'secondary', size: 'sm' }), 'shrink-0', pressable)}
        >
          <EditIcon className="size-3.5" />
          Edit
        </button>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-border-subtle pt-4">
        <ul aria-label="Links" className="contents">
          {profile.links.map((link) => {
            const Icon = isSite(link.kind) ? GlobeIcon : LinkIcon;
            return (
              <li key={link.id}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex max-w-64 items-center gap-1.5 rounded-full bg-surface-brand px-3 py-1.5 text-body-s font-semibold text-brand-700 transition-colors duration-press ease-standard hover:bg-surface-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                >
                  <Icon aria-hidden className="size-3.5 shrink-0" />
                  <span className="truncate">{displayUrl(link.url)}</span>
                </a>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          onClick={() => setEditing('links')}
          className={cn(buttonClass({ variant: 'ghost', size: 'sm' }), pressable)}
        >
          {profile.links.length === 0 ? (
            <>
              <PlusIcon className="size-3.5" />
              Add your LinkedIn or portfolio
            </>
          ) : (
            <>
              <EditIcon className="size-3.5" />
              Edit links
            </>
          )}
        </button>
      </div>

      <DetailsDialog
        open={editing === 'details'}
        profile={profile}
        onClose={() => setEditing(null)}
      />
      <LinksDialog
        open={editing === 'links'}
        links={profile.links}
        onClose={() => setEditing(null)}
      />
    </section>
  );
}
