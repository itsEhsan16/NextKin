import type { ResumeSyncChanges } from '@/data/models';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const FIELD_LABEL: Record<ResumeSyncChanges['fields'][number], string> = {
  headline: 'headline',
  summary: 'summary',
  phone: 'phone',
  location: 'location',
  years: 'years of experience',
};

/** "Phone, location and summary". */
const listed = (words: string[]) =>
  words.length <= 1 ? (words[0] ?? '') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/** One line per kind of change, in the profile's order, worded as the web's popup words them. */
export function resumeSyncLines(changes: ResumeSyncChanges): string[] {
  const fields = listed(changes.fields.map((field) => FIELD_LABEL[field]));
  return [
    changes.roles ? plural(changes.roles, 'new role') : '',
    changes.updates ? `More detail on ${plural(changes.updates, 'entry', 'entries')}` : '',
    changes.skills ? plural(changes.skills, 'new skill') : '',
    changes.education ? plural(changes.education, 'school') : '',
    changes.certifications ? plural(changes.certifications, 'certification') : '',
    changes.projects ? plural(changes.projects, 'project') : '',
    changes.links ? plural(changes.links, 'link') : '',
    fields ? fields.charAt(0).toUpperCase() + fields.slice(1) : '',
  ].filter(Boolean);
}
