import type { Resume } from '@/data/models';
import { pluralize } from '@/lib';

/** What a build starts from: the profile, a resume, or a file being read (§139, §172). */
export type BuildFromSource =
  | { kind: 'profile'; name: string; avatarUrl?: string; roles: number; skills: number }
  | { kind: 'resume'; resume: Resume }
  | { kind: 'scratch' }
  | { kind: 'reading'; fileName: string };

/** "Built from your profile · 4 roles, 12 skills" or "Built from <resume>". */
export function buildFromLabel(source: BuildFromSource): string {
  return source.kind === 'profile'
    ? `Built from your profile · ${pluralize(source.roles, 'role')}, ${pluralize(source.skills, 'skill')}`
    : source.kind === 'resume'
      ? `Built from ${source.resume.title}`
      : source.kind === 'scratch'
        ? 'Built from scratch with AI'
        : `Reading ${source.fileName}…`;
}
