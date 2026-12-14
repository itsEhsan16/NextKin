import type { MailClassification, MailKind, MailMessage } from './types';

type Rule = { pattern: RegExp; weight: number };

/**
 * Phrases that say what an email is about, each with how much it counts. A strong phrase is 1 and
 * decides alone; a weak one ("unfortunately") needs company. Read case-insensitively; a phrase in
 * the subject counts a quarter more, because a subject is written to say exactly this.
 */
const RULES: Record<Exclude<MailKind, 'other'>, Rule[]> = {
  rejection: [
    { pattern: /\bnot (?:to )?(?:be )?mov(?:e|ing) forward\b/, weight: 1 },
    { pattern: /\bwill not be (?:moving|proceeding)\b/, weight: 1 },
    { pattern: /\bwon[’']t be (?:moving|proceeding)\b/, weight: 1 },
    { pattern: /\bdecided (?:not to proceed|to (?:move|go) forward with other)\b/, weight: 1 },
    {
      pattern:
        /\b(?:pursue|proceed with|mov(?:e|ing) forward with|go(?:ing)? with) other (?:candidates|applicants)\b/,
      weight: 1,
    },
    { pattern: /\bother (?:candidates|applicants) whose\b/, weight: 0.8 },
    { pattern: /\bregret to inform\b/, weight: 1 },
    { pattern: /\b(?:position|role) has (?:now )?been filled\b/, weight: 1 },
    { pattern: /\bnot (?:been )?selected\b/, weight: 0.8 },
    { pattern: /\bunable to offer you\b/, weight: 1 },
    { pattern: /\bnot (?:a|the right) (?:fit|match) (?:for|at) this time\b/, weight: 0.8 },
    { pattern: /\bunfortunately\b/, weight: 0.4 },
  ],
  offer: [
    { pattern: /\b(?:pleased|delighted|excited|happy) to (?:extend|offer you)\b/, weight: 1 },
    { pattern: /\boffer (?:letter|of employment)\b/, weight: 1 },
    { pattern: /\bextend (?:you )?an offer\b/, weight: 1 },
    { pattern: /\bjob offer\b/, weight: 0.7 },
    { pattern: /\bwelcome (?:you )?(?:to|aboard)\b.*\bteam\b/, weight: 0.4 },
  ],
  interview: [
    { pattern: /\binvite you (?:to|for) an? (?:\w+ )?interview\b/, weight: 1 },
    { pattern: /\binterview invitation\b/, weight: 1 },
    {
      pattern: /\bschedul(?:e|ing) (?:an? |your )?(?:\w+ )?(?:interview|call|chat|phone screen)\b/,
      weight: 1,
    },
    {
      pattern: /\b(?:phone|video|technical|onsite|on-site|final) (?:screen|interview)\b/,
      weight: 0.8,
    },
    // "Next step" also heads assessments and offers, so it only adds to other evidence.
    { pattern: /\bnext (?:round|step|stage)s?\b/, weight: 0.3 },
    { pattern: /\byour availability\b/, weight: 0.5 },
    { pattern: /\b(?:book|pick|choose|select) a (?:time|slot)\b/, weight: 0.6 },
    { pattern: /\binterview\b/, weight: 0.4 },
  ],
  assessment: [
    { pattern: /\b(?:online |skills? |technical |coding )?assessment\b/, weight: 0.8 },
    { pattern: /\bcoding (?:challenge|exercise|test)\b/, weight: 1 },
    { pattern: /\btake[- ]home\b/, weight: 0.8 },
    {
      pattern: /\b(?:complete|start) (?:the|your|this|a) (?:test|challenge|exercise|assessment)\b/,
      weight: 1,
    },
  ],
  confirmation: [
    { pattern: /\bthanks? (?:you )?for (?:applying|your application|your interest)\b/, weight: 1 },
    { pattern: /\b(?:we(?:[’']ve| have)? )?received your application\b/, weight: 1 },
    { pattern: /\bapplication (?:has been |was )?(?:received|submitted)\b/, weight: 1 },
    { pattern: /\byour application (?:for|to)\b/, weight: 0.5 },
  ],
};

/** Mail about jobs that isn't about this candidate's application: alerts, digests, marketing. */
const NOT_ABOUT_AN_APPLICATION: RegExp[] = [
  /\bjob alerts?\b/,
  /\bjobs? (?:you may|you might|for you|matching)\b/,
  /\brecommended (?:jobs|for you)\b/,
  /\bnew jobs?\b.*\bfor you\b/,
  /\bis hiring\b/,
  /\bnewsletter\b/,
  /\bwebinar\b/,
];

/** Which wins when two kinds both pass: a rejection mentions the interview it follows. */
const PRECEDENCE: Exclude<MailKind, 'other'>[] = [
  'rejection',
  'offer',
  'interview',
  'assessment',
  'confirmation',
];

/** A kind is only offered at this confidence or above. */
export const MIN_CONFIDENCE = 0.6;

const SUBJECT_BOOST = 1.25;

function score(rules: Rule[], subject: string, body: string) {
  let total = 0;
  const evidence: string[] = [];
  for (const { pattern, weight } of rules) {
    const inSubject = pattern.exec(subject);
    const found = inSubject ?? pattern.exec(body);
    if (!found) continue;
    total += weight * (inSubject ? SUBJECT_BOOST : 1);
    evidence.push(found[0]);
  }
  return { confidence: Math.min(1, Math.round(total * 100) / 100), evidence };
}

/** What one email says, from its subject and text alone. */
export function classifyMessage(
  message: Pick<MailMessage, 'subject' | 'text'>,
): MailClassification {
  const subject = message.subject.toLowerCase();
  const body = message.text.toLowerCase();
  if (NOT_ABOUT_AN_APPLICATION.some((pattern) => pattern.test(subject))) {
    return { kind: 'other', confidence: 0, evidence: [] };
  }

  const scored = PRECEDENCE.map((kind) => ({ kind, ...score(RULES[kind], subject, body) }));
  const winner = scored.find((entry) => entry.confidence >= MIN_CONFIDENCE);
  if (!winner) return { kind: 'other', confidence: 0, evidence: [] };
  return { kind: winner.kind, confidence: winner.confidence, evidence: winner.evidence };
}
