import type { AdminOperations, AdminTicket } from '../../models/adminSupport';

const on = (day: string) => `2026-11-${day}T09:30:00.000Z`;

/** Support tickets for the mock portal (audit A4). Addresses are on a reserved domain. */
export const adminTicketsFixture: AdminTicket[] = [
  {
    id: 'tkt_0000a1f2',
    topic: 'bug',
    message:
      'My resume downloads as a blank page when I pick the Modern template. It works with Classic.',
    userId: 'usr_00004f2a',
    email: 'priya@example.test',
    status: 'open',
    requestId: 'req-31c9',
    createdAt: on('05'),
    closedAt: null,
    replies: [],
  },
  {
    id: 'tkt_0000b7c3',
    topic: 'billing',
    message: 'I was charged twice this month. Can you check and refund one of them?',
    userId: 'usr_000081bd',
    email: 'marcus@example.test',
    status: 'open',
    requestId: null,
    createdAt: on('04'),
    closedAt: null,
    replies: [
      {
        id: 'rep_1',
        staff: 'Ana L.',
        message: 'Thanks for writing in. We are checking the two payments now.',
        createdAt: on('04'),
        emailedAt: on('04'),
      },
    ],
  },
  {
    id: 'tkt_0000c9e4',
    topic: 'feedback',
    message: 'It would help to sort saved jobs by closing date.',
    userId: 'usr_0000c07e',
    email: null,
    status: 'closed',
    requestId: null,
    createdAt: on('02'),
    closedAt: on('03'),
    replies: [],
  },
];

export const adminOperationsFixture: AdminOperations = {
  ai: { enabled: true, changedAt: null },
  versions: {
    ios: { minimum: null, latest: null },
    android: { minimum: '1.2.0', latest: '1.4.0' },
  },
  legal: [
    { key: 'privacy', version: 2, publishedAt: on('01') },
    { key: 'privacy', version: 1, publishedAt: on('01') },
    { key: 'terms', version: 1, publishedAt: on('01') },
  ],
};
