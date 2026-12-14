import { useState } from 'react';

import { SCORE_LABEL, SKILL_SUGGESTIONS, searchSkills } from '@/data/models';
import { useConfirmFacts, useProfile, useUpdateSkills } from '@/data/queries';

import { countOf, listsEqual } from '../chipEdits';
import { ChipListEditor } from '../components/ChipListEditor';
import { FactSource } from '../components/FactSource';
import { useProfileActions } from '../hooks/useProfileActions';
import { PROFILE_ROW_ART } from '../profileRowArt';
import { showActionFailed } from '@/ui/Toast';

/** A claim about our own rubric — never about any employer's software. */
const NOTE = `Skills are what the ${SCORE_LABEL} counts when it reads a resume.`;

/**
 * The skill list on the career profile (V2 §7.3, PROFILE 09 577:7976). Uncapped: the summary says
 * how many there are and leaves the judgement to the reader.
 */
export function SkillsScreen() {
  const actions = useProfileActions();
  const profile = useProfile();
  const save = useUpdateSkills();
  const confirm = useConfirmFacts();
  const [draft, setDraft] = useState<string[] | null>(null);

  // The draft is compared against the profile as it stands *now*, not against the copy it was
  // seeded from. An optimistic write makes the two agree the instant it starts, and a rollback
  // makes them disagree again — so a failed save leaves the edit on screen and Save live.
  const saved = profile.data?.skills;
  const items = draft ?? saved ?? [];
  const dirty = draft != null && saved != null && !listsEqual(draft, saved);
  const toConfirm = profile.data?.skillsToConfirm?.length ?? 0;

  return (
    <ChipListEditor
      title="Skills"
      summary={{
        art: PROFILE_ROW_ART.skills,
        artWidth: 52,
        title: `${countOf(items.length, 'skill')} on your profile`,
        lede: items.length > 0 ? 'Tap a skill to remove it.' : 'Add the skills you work with.',
      }}
      listTitle="Your skills"
      noun="skill"
      items={items}
      suggestions={SKILL_SUGGESTIONS}
      suggest={searchSkills}
      suggestionsIn="card"
      placeholder="Type a skill"
      addLabel="Add a skill"
      note={NOTE}
      onChange={setDraft}
      below={
        toConfirm > 0 ? (
          <FactSource
            provenance="parsed_confirmed"
            label={`${countOf(toConfirm, 'skill')} from your resume`}
            what="the skills from your resume"
            busy={confirm.isPending}
            onConfirm={() => confirm.mutate({ kind: 'skills' }, { onError: showActionFailed })}
          />
        ) : undefined
      }
      loading={profile.isPending}
      error={profile.isError}
      onRetry={() => void profile.refetch()}
      dirty={dirty}
      saving={save.isPending}
      failed={save.isError}
      onSave={() => {
        if (draft) save.mutate(draft, { onSuccess: () => actions.backWith('Skills saved') });
      }}
      onClose={actions.goBack}
    />
  );
}
