import { parsePay } from '@nextkin/shared/jobs/jdParse';
import { payIn, postingLines, readPosting, workplaceIn } from '@nextkin/shared/jobs/posting';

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

const MAX_LINES = 60;
const lines = (all: string[], length = 1000) => all.slice(0, MAX_LINES).map((l) => l.slice(0, length));

/** Said to be a bonus inside a list of requirements: "Experience with Go is a plus". */
const PLUS = /\b(?:is|are|would be|as) (?:an? )?(?:\w+ )?(?:plus|bonus|nice to have|advantage)\b|\b(?:is|are) preferred\b|\((?:preferred|nice to have|a plus|optional)\)/i;

/** What a posting asks for, does and offers, read from its own headings (toreview §314). */
export function sectionsOf(description: string): { requirements: string[]; preferred: string[]; responsibilities: string[]; benefits: string[]; about: string } {
  const posting = readPosting(description);
  return {
    requirements: lines(postingLines(posting, 'requirements')),
    preferred: lines(postingLines(posting, 'preferred')),
    responsibilities: lines(postingLines(posting, 'responsibilities')),
    benefits: lines(postingLines(posting, 'benefits'), 500).slice(0, 40),
    // The text about the job itself: a skill named only in the benefits or the legal part isn't asked for.
    about: postingLines(posting, 'overview', 'other').join('\n'),
  };
}

/** Hybrid, remote or on site, and whether the board or the posting said so at all. */
function workplaceOf(row: StoredBoardJob): Pick<NormalizedJob, 'remote' | 'workplaceUnstated'> {
  if (row.remote === true) return { remote: 'remote' };
  const said = workplaceIn(row.description);
  if (said === 'hybrid') return { remote: 'hybrid' };
  if (row.remote === false) return { remote: 'onsite' };
  return said ? { remote: said } : { remote: 'onsite', workplaceUnstated: true };
}

const DOLLAR_ELSEWHERE = /^\s*\$/;

/** The stated pay as figures, for the pay filter: only where currency and period are certain. */
function salaryOf(pay: string, country: string | null): NormalizedJob['salary'] {
  const read = parsePay(pay);
  if (!read?.min || !read.currency) return undefined;
  // "$" alone is US dollars only in the US.
  if (DOLLAR_ELSEWHERE.test(pay) && !/\b(?:USD|AUD)\b/.test(pay) && country !== 'US') return undefined;
  const currency = (['USD', 'EUR', 'AUD', 'INR'] as const).find((c) => c === read.currency);
  const period = (['year', 'month', 'hour'] as const).find((p) => p === read.period) ?? (!read.period && read.min >= 10_000 && currency !== 'INR' ? 'year' : undefined);
  if (!currency || !period) return undefined;
  return { min: read.min, ...(read.max ? { max: read.max } : {}), currency, period };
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
  const { requirements, preferred, responsibilities, benefits, about } = sectionsOf(row.description);
  const skills = listingSkills({
    tags: [],
    requirements: requirements.filter((l) => !PLUS.test(l)),
    responsibilities: [...requirements.filter((l) => PLUS.test(l)), ...preferred, ...responsibilities],
    description: about,
  });
  const pay = payIn(row.description);
  const salary = pay ? salaryOf(pay, row.country) : undefined;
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
    ...workplaceOf(row),
    employmentType: row.employment_type,
    experienceLevel: experienceOf(row.title),
    ...(salary ? { salary } : {}),
    ...(pay ? { payText: pay.slice(0, 120) } : {}),
    postedAt: (row.posted_at ?? row.first_seen_at).toISOString(),
    descriptionKind: 'full',
    description: row.description,
    responsibilities,
    requirements,
    ...(benefits.length ? { benefits } : {}),
    // The skills the posting asks for; the department ("Early Talent") is not one.
    tags: skills.requiredSkills.length ? skills.requiredSkills : skills.preferredSkills,
    requiredSkills: skills.requiredSkills,
    preferredSkills: skills.preferredSkills,
    // The apply link's host is the job board's, not the employer's own site.
    companyProfile: { industry: '', size: '', website: '' },
    attribution: { label: row.company_name.slice(0, 80) },
    rank,
  };
}
