'use client';

import type { Profile } from '@nextkin/shared/models';
import { useUpdateProfile } from '@nextkin/shared/queries';
import Link from 'next/link';
import { useState } from 'react';

import { FieldRow, TextArea, TextField } from '@/features/editor/components/fields';
import { showToast } from '@/lib/toast';
import { textLink } from '@/ui/textLink';

import { EditDialog, SAVE_FAILED } from './EditDialog';

type Draft = {
  headline: string;
  location: string;
  phone: string;
  years: string;
  tagline: string;
  bio: string;
};

const draftOf = (p: Profile): Draft => ({
  headline: p.headline ?? '',
  location: p.location ?? '',
  phone: p.phone ?? '',
  years: p.yearsExperience == null ? '' : String(p.yearsExperience),
  tagline: p.tagline ?? '',
  bio: p.bio ?? '',
});

/**
 * The profile's own lines (toreview §294.7): job title, place, phone, years, motto and About me,
 * one form for the three cards that show them. The name and email belong to the account, so the
 * form points there instead of repeating them.
 */
export function DetailsDialog({
  open,
  profile,
  onClose,
}: {
  open: boolean;
  profile: Profile;
  onClose: () => void;
}) {
  return open ? <DetailsEditor profile={profile} onClose={onClose} /> : null;
}

function DetailsEditor({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const initial = draftOf(profile);
  const [draft, setDraft] = useState<Draft>(initial);
  const [error, setError] = useState<string | null>(null);
  const save = useUpdateProfile();
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const years = draft.years.trim() === '' ? null : Number(draft.years);
  const yearsBad = years !== null && (!Number.isInteger(years) || years < 0 || years > 70);

  const onSave = () => {
    if (yearsBad) {
      setError('Years of experience is a whole number from 0 to 70.');
      return;
    }
    setError(null);
    save.mutate(
      {
        headline: draft.headline.trim(),
        location: draft.location.trim(),
        phone: draft.phone.trim(),
        tagline: draft.tagline.trim(),
        bio: draft.bio.trim(),
        ...(years !== null ? { yearsExperience: years } : {}),
      },
      {
        onSuccess: () => {
          showToast('Profile saved.', { tone: 'success' });
          onClose();
        },
        onError: () => setError(SAVE_FAILED),
      },
    );
  };

  return (
    <EditDialog
      open
      onClose={onClose}
      title="Profile details"
      line={
        <>
          Your name and email are in{' '}
          <Link href="/settings?tab=account" className={textLink}>
            Settings
          </Link>
          .
        </>
      }
      dirty={JSON.stringify(draft) !== JSON.stringify(initial)}
      busy={save.isPending}
      error={error}
      onSave={onSave}
    >
      <FieldRow>
        <TextField
          label="Job title"
          value={draft.headline}
          onChange={(headline) => set({ headline })}
          autoFocus
        />
        <TextField
          label="Years of experience"
          value={draft.years}
          onChange={(value) => set({ years: value.replace(/[^\d]/g, '') })}
          maxLength={2}
          invalid={yearsBad}
        />
      </FieldRow>
      <FieldRow>
        <TextField
          label="Location"
          value={draft.location}
          onChange={(location) => set({ location })}
        />
        <TextField
          label="Phone"
          type="tel"
          value={draft.phone}
          onChange={(phone) => set({ phone })}
          maxLength={40}
        />
      </FieldRow>
      <TextField label="Motto" value={draft.tagline} onChange={(tagline) => set({ tagline })} />
      <TextArea
        label="About me"
        value={draft.bio}
        onChange={(bio) => set({ bio })}
        maxLength={4000}
        rows={5}
      />
    </EditDialog>
  );
}
