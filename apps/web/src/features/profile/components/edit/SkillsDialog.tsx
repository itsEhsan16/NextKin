'use client';

import { useResumeContent, useResumeSync, useUpdateSkills } from '@nextkin/shared/queries';
import { useState } from 'react';

import { SkillListField } from '@/features/jd/components/SkillListField';
import { showToast } from '@/lib/toast';
import { Button } from '@/ui/Button';

import { EditDialog, SAVE_FAILED } from './EditDialog';

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/**
 * The profile's skills, edited as one list (toreview §294.7): remove a chip, type one in, or start
 * again from the base resume's own skills list. Job matches weigh every skill here, so the person
 * keeps only what is theirs. Nothing is written before Save.
 */
export function SkillsDialog({
  open,
  skills,
  onClose,
}: {
  open: boolean;
  skills: string[];
  onClose: () => void;
}) {
  // A fresh draft each time it opens.
  return open ? <SkillsEditor skills={skills} onClose={onClose} /> : null;
}

function SkillsEditor({ skills, onClose }: { skills: string[]; onClose: () => void }) {
  const [draft, setDraft] = useState<string[]>(skills);
  const [error, setError] = useState<string | null>(null);
  const save = useUpdateSkills();
  const base = useBaseResumeSkills();

  const onSave = () => {
    setError(null);
    save.mutate(draft, {
      onSuccess: () => {
        showToast('Skills saved.', { tone: 'success' });
        onClose();
      },
      onError: () => setError(SAVE_FAILED),
    });
  };

  return (
    <EditDialog
      open
      onClose={onClose}
      title="Skills"
      line={`${draft.length} on your profile. Job matches weigh every one, so keep the ones that are yours.`}
      dirty={!same(draft, skills)}
      busy={save.isPending}
      error={error}
      onSave={onSave}
      aside={
        <div className="flex flex-wrap items-center gap-2">
          {base.skills && base.skills.length > 0 && (
            <Button
              variant="ghost"
              size="lg"
              disabled={save.isPending}
              onClick={() => setDraft(base.skills!)}
            >
              Keep only my base resume&apos;s skills
            </Button>
          )}
          {draft.length > 0 && (
            <Button
              variant="danger-secondary"
              size="lg"
              disabled={save.isPending}
              onClick={() => setDraft([])}
            >
              Remove all
            </Button>
          )}
        </div>
      }
    >
      <SkillListField label="Your skills" values={draft} onChange={setDraft} />
    </EditDialog>
  );
}

/** The skills list of the base resume, when there is one. */
function useBaseResumeSkills(): { skills: string[] | null } {
  const status = useResumeSync().data;
  const resumeId = status && status.state !== 'none' ? (status.resumeId ?? '') : '';
  const data = useResumeContent(resumeId).data as { skills?: unknown } | undefined;
  if (!Array.isArray(data?.skills)) return { skills: null };
  const skills = data.skills.filter((s): s is string => typeof s === 'string');
  return { skills: [...new Map(skills.map((s) => [s.toLowerCase(), s])).values()] };
}
