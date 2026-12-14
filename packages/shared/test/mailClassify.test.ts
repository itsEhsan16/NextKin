import { describe, expect, it } from 'vitest';

import { classifyMessage, type MailKind } from '../src/mail';

/**
 * A synthetic corpus (L4: no real mail), written the way these emails usually read. The suite
 * prints precision and recall per kind so a rule change shows what it costs.
 */
const CORPUS: { kind: MailKind; subject: string; text: string }[] = [
  // confirmation
  {
    kind: 'confirmation',
    subject: 'Thank you for applying to Acme',
    text: 'Hi Sam, thanks for applying for the Product Designer role. Our team will review your application.',
  },
  {
    kind: 'confirmation',
    subject: 'Application received: Senior Engineer',
    text: 'We have received your application and will be in touch if there is a match.',
  },
  {
    kind: 'confirmation',
    subject: 'Your application to Northwind',
    text: 'Your application was submitted successfully. Thank you for your interest in Northwind.',
  },
  {
    kind: 'confirmation',
    subject: 'We got your application',
    text: "Thanks for your application! We've received your application for Data Analyst.",
  },
  // assessment
  {
    kind: 'assessment',
    subject: 'Next step: coding challenge',
    text: 'Please complete the coding challenge within 5 days using the link below.',
  },
  {
    kind: 'assessment',
    subject: 'Online assessment for Globex',
    text: 'As part of the process we ask every candidate to complete this assessment.',
  },
  {
    kind: 'assessment',
    subject: 'Your take-home exercise',
    text: 'Attached are the instructions for the take-home exercise. Please start the exercise when ready.',
  },
  // interview
  {
    kind: 'interview',
    subject: 'Interview invitation – Product Designer',
    text: 'We would like to invite you to an interview with the design team.',
  },
  {
    kind: 'interview',
    subject: 'Next steps with Acme',
    text: 'We were impressed and would love to schedule a phone screen. Please share your availability this week.',
  },
  {
    kind: 'interview',
    subject: 'Schedule your interview',
    text: 'Please book a time for your video interview using the link.',
  },
  {
    kind: 'interview',
    subject: 'Re: Senior Engineer',
    text: "Hi Sam, we'd like to invite you for a technical interview on December 8 at 2:00 pm.",
  },
  // rejection
  {
    kind: 'rejection',
    subject: 'Update on your application',
    text: 'Thank you for applying. Unfortunately, we have decided to move forward with other candidates.',
  },
  {
    kind: 'rejection',
    subject: 'Your application to Globex',
    text: 'After careful review we will not be moving forward with your application at this time.',
  },
  {
    kind: 'rejection',
    subject: 'Product Designer at Acme',
    text: 'We regret to inform you that the position has been filled.',
  },
  {
    kind: 'rejection',
    subject: 'Update on your interview',
    text: 'Thank you for interviewing with us. Unfortunately we are moving forward with other candidates whose experience more closely matches.',
  },
  {
    kind: 'rejection',
    subject: 'Regarding your application',
    text: "Unfortunately, you have not been selected for the next round. We won't be proceeding.",
  },
  // offer
  {
    kind: 'offer',
    subject: 'Offer letter – Senior Engineer',
    text: 'We are delighted to extend an offer of employment. Please find your offer letter attached.',
  },
  {
    kind: 'offer',
    subject: 'Great news from Acme',
    text: "We're excited to offer you the role of Product Designer!",
  },
  // other
  {
    kind: 'other',
    subject: 'New jobs for you: Product Designer',
    text: 'Jobs you may be interested in. Apply now.',
  },
  {
    kind: 'other',
    subject: 'Job alert: 12 new roles',
    text: 'Here are recommended jobs based on your profile.',
  },
  {
    kind: 'other',
    subject: 'Acme is hiring',
    text: 'Join our webinar to learn about our culture and the interview process.',
  },
  {
    kind: 'other',
    subject: 'Your weekly newsletter',
    text: 'Unfortunately the event was cancelled.',
  },
];

const KINDS: MailKind[] = [
  'confirmation',
  'assessment',
  'interview',
  'rejection',
  'offer',
  'other',
];

describe('classifyMessage', () => {
  it('reads the synthetic corpus', () => {
    const results = CORPUS.map((sample) => ({ ...sample, got: classifyMessage(sample).kind }));
    const report = KINDS.map((kind) => {
      const predicted = results.filter((r) => r.got === kind);
      const actual = results.filter((r) => r.kind === kind);
      const right = predicted.filter((r) => r.kind === kind).length;
      return {
        kind,
        precision: predicted.length ? right / predicted.length : 1,
        recall: actual.length ? right / actual.length : 1,
      };
    });
    console.info(
      report
        .map((r) => `${r.kind}: precision ${r.precision.toFixed(2)} recall ${r.recall.toFixed(2)}`)
        .join('\n'),
    );
    expect(results.filter((r) => r.got !== r.kind)).toEqual([]);
  });

  it('lets a rejection win over the interview it follows', () => {
    const result = classifyMessage({
      subject: 'Your interview with Acme',
      text: 'Thank you for interviewing. We will not be moving forward.',
    });
    expect(result.kind).toBe('rejection');
    expect(result.evidence).toContain('will not be moving');
  });

  it('needs more than one weak phrase', () => {
    expect(classifyMessage({ subject: 'Hello', text: 'Unfortunately I am late.' }).kind).toBe(
      'other',
    );
  });
});
