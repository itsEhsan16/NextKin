import type { ProfileFacts } from '@nextkin/engines/facts';
import { factsOfDocument } from '@nextkin/shared/scoring/documentFacts';
import { CANONICAL_SCHEMA_VERSION, type CanonicalResumeJson } from '@nextkin/shared/schemas/resumeContent';
import { describe, expect, it } from 'vitest';

import { redactContact } from '../src/ai/pii';
import type { FactsSnapshot } from '../src/pipeline/facts';
import type { StageContext } from '../src/pipeline/stages';
import { coverStage, factsInResume } from '../src/pipeline/stages/kinds';
import { letterSnapshot } from '../src/services/letterFacts';

/**
 * A cover letter started from "Your resume is ready" (owner's phone test, 2026-12-11; toreview
 * §278). The resume was tailored from an uploaded one, so its lines cite the upload's ids
 * (`upload-r0#r1`), not the profile's: checked against the profile, every paragraph was unbacked and
 * the run failed. The letter now reads the facts the resume was made from. Synthetic resume (L4).
 */

const line = (id: string, text: string, origin: 'user' | 'generated' = 'user', evidence: string[] = []) => ({ id, text, evidence, origin });

/** The uploaded base, as the file reader stores it: the file's own lines, citing nothing. */
const UPLOADED: CanonicalResumeJson = {
  schemaVersion: CANONICAL_SCHEMA_VERSION,
  headline: 'Backend engineer',
  skills: ['Go', 'PostgreSQL', 'Python'].map((name, i) => ({ id: `k${i}`, name, evidence: [], origin: 'user' as const })),
  roles: [
    { roleId: 'upload-r0', company: 'Lumen Pay', title: 'Senior Backend Engineer', start: '2020-03', end: null, skills: ['Go', 'PostgreSQL'], bullets: [line('u-b0-0', 'Built the settlement service in Go'), line('u-b0-1', 'Reworked PostgreSQL indexes for the ledger API')] },
    { roleId: 'upload-r1', company: 'Cartwheel', title: 'Backend Developer', start: '2015-01', end: '2019-12', skills: ['Python'], bullets: [line('u-b1-0', 'Developed order APIs in Python for merchants')] },
  ],
  education: [{ factId: 'upload-e0', institution: 'TU Example', degree: 'BSc Computer Science', start: null, end: null }],
  certifications: [],
  projects: [],
};

/** The tailored resume: the recent role rewritten (citing the base's lines), the older one as it was. */
const TAILORED: CanonicalResumeJson = {
  ...UPLOADED,
  roles: [
    { ...UPLOADED.roles[0]!, bullets: [line('g0', 'Reworked PostgreSQL indexes behind the ledger API', 'generated', ['upload-r0#r1']), line('g1', 'Built the settlement service in Go', 'generated', ['upload-r0#r0'])] },
    UPLOADED.roles[1]!,
  ],
};

/** The profile the upload filled: its own ids, and its own wording. */
const PROFILE: FactsSnapshot = {
  facts: {
    skills: ['Go', 'PostgreSQL', 'Python'],
    roles: [
      { id: '7d1c0e7e-0000-4000-8000-000000000001', company: 'Lumen Pay', title: 'Senior Backend Engineer', start: { year: 2020, month: 3 }, end: null, responsibilities: ['Payments backend'], skills: ['Go'] },
      { id: '7d1c0e7e-0000-4000-8000-000000000002', company: 'Cartwheel', title: 'Backend Developer', start: { year: 2015, month: 1 }, end: { year: 2019, month: 12 }, responsibilities: ['Order APIs'], skills: ['Python'] },
    ],
    education: [],
    certifications: [],
    projects: [],
  } satisfies ProfileFacts,
  contact: { email: true, phone: true, location: false },
};

/** What the tailor run snapshotted (prepareTailor): the base's own lines. */
const TAILOR_SNAPSHOT: FactsSnapshot = { facts: factsOfDocument(UPLOADED, { redact: redactContact }), contact: PROFILE.contact };

const LETTER = {
  greeting: 'Dear hiring team,',
  paragraphs: [
    { text: 'At Lumen Pay I reworked PostgreSQL indexes behind the ledger API and built the settlement service in Go.', evidence: ['upload-r0#r1', 'upload-r0#r0'] },
    { text: 'Before that, at Cartwheel, I developed order APIs in Python for merchants.', evidence: ['upload-r1#r0'] },
    { text: 'I cut payment latency by 73% across 40 countries with Kubernetes.', evidence: ['upload-r0#r0'] },
  ],
};

function contextFor(snapshot: FactsSnapshot): StageContext {
  return {
    generationId: 'g1',
    userId: 'u1',
    kind: 'cover_letter',
    input: {} as StageContext['input'],
    run: { kind: 'cover_letter', sourceResumeId: 'r1', asOf: { year: 2026, month: 12 }, snapshot },
    outputs: { source: { resumeId: 'r1', versionId: 'v1', document: TAILORED }, jd: null },
    prompt: { id: 'p1', body: { system: ['Write a letter.'] } } as unknown as StageContext['prompt'],
    prompts: {},
    db: {} as StageContext['db'],
    correlationId: null,
    gateway: { extract: async () => ({ data: LETTER, meta: {} }) } as unknown as StageContext['gateway'],
  };
}

describe('a cover letter about a tailored, uploaded resume', () => {
  it('reads the facts the resume was made from, not the profile', () => {
    expect(letterSnapshot({ profile: PROFILE, tailored: TAILOR_SNAPSHOT })).toBe(TAILOR_SNAPSHOT);
    expect(letterSnapshot({ profile: PROFILE, uploaded: UPLOADED }).facts.roles.map((r) => r.id)).toEqual(['upload-r0', 'upload-r1']);
    // Home's path: a resume built from the profile reads the profile, as before.
    expect(letterSnapshot({ profile: PROFILE })).toBe(PROFILE);
  });

  it('failed before: against the profile, no paragraph is backed', async () => {
    await expect(coverStage.run(contextFor(PROFILE))).rejects.toMatchObject({ code: 'letter_unbacked' });
  });

  it('keeps the backed paragraphs and still drops the unbacked one', async () => {
    const { output } = await coverStage.run(contextFor(letterSnapshot({ profile: PROFILE, tailored: TAILOR_SNAPSHOT })));
    const { letter, dropped } = output as { letter: { paragraphs: { text: string }[] }; dropped: number };
    expect(letter.paragraphs.map((p) => p.text)).toEqual([LETTER.paragraphs[0]!.text, LETTER.paragraphs[1]!.text]);
    expect(dropped).toBe(1);
  });

  it('an untouched line of the resume shows its fact; a line it does not have does not', () => {
    const facts = factsInResume(TAILOR_SNAPSHOT.facts, TAILORED);
    expect(facts.roles[1]!.responsibilities).toEqual(['Developed order APIs in Python for merchants']);
    const trimmed = { ...TAILORED, roles: [TAILORED.roles[0]!, { ...TAILORED.roles[1]!, bullets: [line('x', 'Something else entirely')] }] };
    expect(factsInResume(TAILOR_SNAPSHOT.facts, trimmed).roles[1]!.responsibilities).toEqual(['']);
  });
});
