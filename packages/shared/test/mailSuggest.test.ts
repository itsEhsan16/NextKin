import { describe, expect, it } from 'vitest';

import {
  buildSuggestions,
  domainOf,
  extractInterviewDate,
  gmailQueries,
  matchApplication,
  parseGmailMessage,
  suggestStatus,
  type MailApplication,
  type MailMessage,
} from '../src/mail';

/** Node's Buffer, typed here: the shared package builds without Node's types (it ships to phones). */
declare const Buffer: {
  from(text: string, encoding?: string): { toString(encoding: string): string };
};

const acme: MailApplication = {
  id: 'app-acme',
  status: 'applied',
  company: 'Acme Inc.',
  title: 'Product Designer',
  companyDomain: 'acme.com',
  appliedAt: '2026-11-20T10:00:00.000Z',
};
const acmeEng: MailApplication = {
  ...acme,
  id: 'app-acme-eng',
  title: 'Senior Engineer',
  appliedAt: '2026-11-25T10:00:00.000Z',
};
const globex: MailApplication = {
  id: 'app-globex',
  status: 'interview',
  company: 'Globex',
  title: 'Data Analyst',
  appliedAt: '2026-11-01T10:00:00.000Z',
  interviewAt: '2026-12-03T15:00:00.000Z',
};

const mail = (patch: Partial<MailMessage>): MailMessage => ({
  id: 'm1',
  threadId: 't1',
  fromName: '',
  fromAddress: 'jobs@acme.com',
  subject: '',
  text: '',
  receivedAt: '2026-12-01T09:00:00.000Z',
  ...patch,
});

describe('matchApplication', () => {
  it('matches the company’s own domain, subdomains included', () => {
    expect(matchApplication(mail({ fromAddress: 'talent@mail.acme.com' }), [acme])?.id).toBe(
      'app-acme',
    );
  });

  it('needs the company named when a hiring system sends it', () => {
    const named = mail({
      fromAddress: 'no-reply@greenhouse.io',
      subject: 'Your application to Globex',
    });
    const unnamed = mail({ fromAddress: 'no-reply@greenhouse.io', subject: 'Your application' });
    expect(matchApplication(named, [acme, globex])?.id).toBe('app-globex');
    expect(matchApplication(unnamed, [acme, globex])).toBeUndefined();
  });

  it('picks the role the subject names when one company has two', () => {
    const message = mail({ subject: 'Senior Engineer interview' });
    expect(matchApplication(message, [acme, acmeEng])?.id).toBe('app-acme-eng');
  });

  it('does not match a short name inside another word', () => {
    const box: MailApplication = { ...globex, id: 'box', company: 'Box', companyDomain: undefined };
    expect(
      matchApplication(mail({ fromAddress: 'x@lever.co', subject: 'Toolbox update' }), [box]),
    ).toBeUndefined();
  });
});

describe('suggestStatus', () => {
  it('only moves forward', () => {
    expect(suggestStatus('applied', 'interview')).toBe('interview');
    expect(suggestStatus('interview', 'assessment')).toBeUndefined();
    expect(suggestStatus('applied', 'confirmation')).toBeUndefined();
  });

  it('never reopens a settled application', () => {
    expect(suggestStatus('offer', 'rejection')).toBeUndefined();
    expect(suggestStatus('not_selected', 'interview')).toBeUndefined();
    expect(suggestStatus('withdrawn', 'offer')).toBeUndefined();
  });

  it('closes any open stage on a rejection', () => {
    expect(suggestStatus('interview', 'rejection')).toBe('not_selected');
  });

  it('offers a new interview day only when it differs', () => {
    const date = { year: 2026, month: 12, day: 9, hour: 14, minute: 0 };
    expect(
      suggestStatus('interview', 'interview', {
        interviewAt: '2026-12-09T14:00:00Z',
        interviewDate: date,
      }),
    ).toBeUndefined();
    expect(
      suggestStatus('interview', 'interview', {
        interviewAt: '2026-12-03T14:00:00Z',
        interviewDate: date,
      }),
    ).toBe('interview');
  });
});

describe('extractInterviewDate', () => {
  it('reads month-first dates with a time', () => {
    expect(
      extractInterviewDate(
        'Are you free on Monday, December 8 at 2:30 pm?',
        '2026-12-01T00:00:00Z',
      ),
    ).toEqual({
      year: 2026,
      month: 12,
      day: 8,
      hour: 14,
      minute: 30,
    });
  });

  it('rolls a January date in a December email into next year', () => {
    expect(extractInterviewDate('How about 6th January at 10am?', '2026-12-20T00:00:00Z')).toEqual({
      year: 2027,
      month: 1,
      day: 6,
      hour: 10,
      minute: 0,
    });
  });

  it('skips dates before the email arrived and bare numbers as times', () => {
    expect(
      extractInterviewDate('You applied on Nov 20. Interview: Dec 4 2026', '2026-12-01T00:00:00Z'),
    ).toEqual({
      year: 2026,
      month: 12,
      day: 4,
    });
  });
});

describe('buildSuggestions', () => {
  it('makes one card per application from its newest email', () => {
    const cards = buildSuggestions(
      [
        mail({ id: 'old', subject: 'Interview invitation', receivedAt: '2026-11-28T09:00:00Z' }),
        mail({
          id: 'new',
          subject: 'Update',
          text: 'We regret to inform you the position has been filled.',
        }),
      ],
      [acme],
    );
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ messageId: 'new', status: 'not_selected', kind: 'rejection' });
  });

  it('ignores mail from before the application', () => {
    const cards = buildSuggestions(
      [mail({ subject: 'Interview invitation', receivedAt: '2026-11-10T09:00:00Z' })],
      [acme],
    );
    expect(cards).toEqual([]);
  });

  it('carries the interview day it read', () => {
    const [card] = buildSuggestions(
      [mail({ subject: 'Interview invitation', text: 'Can you do December 9 at 11:00 am?' })],
      [acme],
    );
    expect(card?.interviewDate).toEqual({ year: 2026, month: 12, day: 9, hour: 11, minute: 0 });
  });
});

describe('Gmail helpers', () => {
  it('reads a domain from a website or apply link', () => {
    expect(domainOf('https://www.acme.com/careers')).toBe('acme.com');
    expect(domainOf('acme.com')).toBe('acme.com');
    expect(domainOf('Acme')).toBeUndefined();
  });

  it('asks only for mail from applied companies and hiring systems', () => {
    const [query] = gmailQueries([acme, globex], '2026-11-20T00:00:00Z');
    expect(query).toMatch(/^after:1795132800 /);
    expect(query).toContain('from:acme.com');
    expect(query).toContain('from:greenhouse.io');
    expect(query).not.toMatch(/\bsubject:|in:anywhere/);
  });

  it('parses a Gmail message, preferring plain text', () => {
    const encode = (text: string) =>
      Buffer.from(text, 'utf8')
        .toString('base64')
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    const parsed = parseGmailMessage({
      id: 'abc',
      threadId: 'thr',
      internalDate: String(Date.parse('2026-12-01T09:00:00Z')),
      payload: {
        mimeType: 'multipart/alternative',
        headers: [
          { name: 'From', value: '"Acme Talent" <Talent@Acme.com>' },
          { name: 'Subject', value: 'Interview — next steps' },
        ],
        parts: [
          { mimeType: 'text/html', body: { data: encode('<p>ignored</p>') } },
          { mimeType: 'text/plain', body: { data: encode('Hi Sam,\n\nWe’d like to meet. café') } },
        ],
      },
    });
    expect(parsed).toEqual({
      id: 'abc',
      threadId: 'thr',
      fromName: 'Acme Talent',
      fromAddress: 'talent@acme.com',
      subject: 'Interview — next steps',
      text: 'Hi Sam, We’d like to meet. café',
      receivedAt: '2026-12-01T09:00:00.000Z',
    });
  });

  it('strips HTML when that is the only body', () => {
    const data = Buffer.from('<style>p{}</style><p>Thank&nbsp;you &amp; welcome</p>').toString(
      'base64',
    );
    const parsed = parseGmailMessage({
      id: 'a',
      threadId: 'b',
      payload: { mimeType: 'text/html', body: { data } },
    });
    expect(parsed.text).toBe('Thank you & welcome');
  });
});
