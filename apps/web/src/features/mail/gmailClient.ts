import { GMAIL_MESSAGE_FIELDS, type GmailMessage } from '@nextkin/shared/mail';

/**
 * Gmail's REST API, called straight from the browser with the page's own token. Nothing here goes
 * through NextKin: the requests are to gmail.googleapis.com and the answers stay on this device.
 */

const BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

/** Gmail said the token is no good: ask for access again. */
export class GmailAuthExpired extends Error {
  constructor() {
    super('Gmail access expired');
  }
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function call<T>(token: string, path: string, params: Record<string, string>): Promise<T> {
  const url = `${BASE}${path}?${new URLSearchParams(params).toString()}`;
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      // No cookies, no referrer: Google needs the token and nothing else from this page.
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });
    if (response.ok) return (await response.json()) as T;
    if (response.status === 401) throw new GmailAuthExpired();
    // Gmail's per-user quota and its own hiccups: back off and try twice more.
    if ((response.status === 429 || response.status >= 500) && attempt < 2) {
      await wait(500 * 2 ** attempt);
      continue;
    }
    throw new Error(`Gmail answered ${response.status}`);
  }
}

/** Ids of the messages a search finds, newest first, up to `limit`. */
export async function listMessageIds(token: string, q: string, limit = 150): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  do {
    const page = await call<{ messages?: { id: string }[]; nextPageToken?: string }>(
      token,
      '/messages',
      {
        q,
        maxResults: String(Math.min(100, limit - ids.length)),
        fields: 'messages(id),nextPageToken',
        ...(pageToken ? { pageToken } : {}),
      },
    );
    ids.push(...(page.messages ?? []).map((message) => message.id));
    pageToken = page.nextPageToken;
  } while (pageToken && ids.length < limit);
  return ids;
}

/** One message's headers and text parts; attachments are never fetched. */
export const getMessage = (token: string, id: string): Promise<GmailMessage> =>
  call<GmailMessage>(token, `/messages/${encodeURIComponent(id)}`, {
    format: 'full',
    fields: GMAIL_MESSAGE_FIELDS,
  });

/** The connected address, to show which mailbox is linked. */
export const getMailboxAddress = async (token: string): Promise<string> =>
  (await call<{ emailAddress: string }>(token, '/profile', { fields: 'emailAddress' }))
    .emailAddress;

/** Runs `work` over `items`, `limit` at a time. */
export async function inBatches<T, R>(
  items: readonly T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit) {
    results.push(...(await Promise.all(items.slice(i, i + limit).map(work))));
  }
  return results;
}
