import { listingSkills } from '../skills';
import type { NormalizedJob } from '../types';

/**
 * A stored board job as a `NormalizedJob` (toreview §288). The description is the employer's own
 * full text; its requirement and responsibility lines are read from the usual headings so the match
 * score and skill lists see them as they would a provider's structured listing.
 */

export interface StoredBoardJob {
  source_job_id: string;
  apply_url: string;
  apply_url_hash: string;
  title: string;
  department: string | null;
  location: string;
  country: string | null;
  remote: boolean | null;
  employment_type: NormalizedJob['employmentType'];
  description: string;
  categories: string[];
  posted_at: Date | null;
  first_seen_at: Date;
  company_name: string;
  source: string;
  token: string;
}

const REQUIREMENTS = /^(requirements?|qualifications?|minimum qualifications|preferred qualifications|what you('ll| will)? (bring|need)|you have|who you are|about you|skills|you might be a (good|great) fit)/i;
const RESPONSIBILITIES = /^(responsibilities|what you('ll| will)? (do|work on)|in this role|the role|your impact|you will|what the job involves)/i;
const MAX_LINES = 30;

/** Lines under the requirement and responsibility headings, as bullets. */
export function sectionsOf(description: string): { requirements: string[]; responsibilities: string[] } {
  const requirements: string[] = [];
  const responsibilities: string[] = [];
  let into: string[] | null = null;
  for (const raw of description.split('\n')) {
    const bullet = /^\s*[•·\-*–]/.test(raw);
    const line = raw.replace(/^[\s•·\-*–]+/, '').trim();
    if (!line) continue;
    // A bullet is content, never a heading, however short.
    const heading = !bullet && line.length <= 80 && !/[.;,]$/.test(line);
    if (heading && REQUIREMENTS.test(line)) {
      into = requirements;
      continue;
    }
    if (heading && RESPONSIBILITIES.test(line)) {
      into = responsibilities;
      continue;
    }
    // Another short heading ends the section ("Benefits", "About us").
    if (heading && line.length <= 40 && /^[A-Z]/.test(line) && !/\b(and|with|in|of)\s*$/i.test(line) && line.split(' ').length <= 5) {
      into = null;
      continue;
    }
    if (into && into.length < MAX_LINES && line.length >= 8) into.push(line.slice(0, 1000));
  }
  return { requirements, responsibilities };
}

/** The seniority a title names; "mid" when it names none. */
export function experienceOf(title: string): NormalizedJob['experienceLevel'] {
  const t = title.toLowerCase();
  if (/\b(intern|internship|new grad|graduate|junior|jr\.?|entry|associate)\b/.test(t)) return 'entry';
  if (/\b(lead|principal|distinguished|architect)\b/.test(t)) return 'lead';
  if (/\b(senior|sr\.?|staff)\b/.test(t)) return 'senior';
  return 'mid';
}

export function toNormalizedJob(row: StoredBoardJob, rank: number): NormalizedJob {
  const { requirements, responsibilities } = sectionsOf(row.description);
  const tags = row.department ? [row.department.slice(0, 120)] : [];
  const skills = listingSkills({ tags: [], requirements, responsibilities, description: row.description });
  return {
    provider: 'boards',
    providerJobId: `${row.source}:${row.token}:${row.source_job_id}`.slice(0, 200),
    applyUrl: row.apply_url,
    applyUrlHash: row.apply_url_hash,
    title: row.title,
    company: row.company_name,
    location: row.location,
    // ZZ is the "unknown" code: the board's location text didn't name a country we recognise.
    country: row.country ?? 'ZZ',
    remote: row.remote === true ? 'remote' : 'onsite',
    ...(row.remote === null ? { workplaceUnstated: true } : {}),
    employmentType: row.employment_type,
    experienceLevel: experienceOf(row.title),
    postedAt: (row.posted_at ?? row.first_seen_at).toISOString(),
    descriptionKind: 'full',
    description: row.description,
    responsibilities,
    requirements,
    tags,
    requiredSkills: skills.requiredSkills,
    preferredSkills: skills.preferredSkills,
    companyProfile: { industry: '', size: '', website: new URL(row.apply_url).hostname },
    attribution: { label: row.company_name.slice(0, 80) },
    rank,
  };
}
