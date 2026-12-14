import { HIRING_SENDER_DOMAINS, isHiringSender } from './match';
import type { MailApplication, MailMessage } from './types';

/**
 * The Gmail side of reading, kept pure so web and phone share it: which messages to ask for, and
 * how a message Gmail returns becomes a `MailMessage`. The fetching itself lives in each app.
 */

/** Read-only, and only this. Never bundled into sign-in (owner, 2026-12-02). */
export const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

/** How far back a first scan looks, at most. */
export const FIRST_SCAN_DAYS = 90;

/** Senders per query: Gmail's search box takes long queries, but not unbounded ones. */
const SENDERS_PER_QUERY = 30;

/**
 * Gmail searches that find mail from the companies applied to and from hiring systems, and from
 * nothing else: we never read the whole mailbox. `since` is ISO-8601, the last scan or the first
 * application. Several queries when there are many senders.
 */
export function gmailQueries(applications: readonly MailApplication[], since: string): string[] {
  const own = applications
    .map((application) => application.companyDomain)
    .filter((domain): domain is string => !!domain && !isHiringSender(`x@${domain}`));
  const senders = [...new Set([...own, ...HIRING_SENDER_DOMAINS])];
  const after = Math.floor(Date.parse(since) / 1000);
  const queries: string[] = [];
  for (let i = 0; i < senders.length; i += SENDERS_PER_QUERY) {
    const from = senders
      .slice(i, i + SENDERS_PER_QUERY)
      .map((domain) => `from:${domain}`)
      .join(' ');
    queries.push(`after:${after} -category:promotions -category:social {${from}}`);
  }
  return queries;
}

/** The parts of Gmail's `users.messages.get` (format `full`) this reads. */
export type GmailPart = {
  mimeType?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string };
  parts?: GmailPart[];
};
export type GmailMessage = {
  id: string;
  threadId: string;
  internalDate?: string;
  payload?: GmailPart;
};

/** The fields to ask Gmail for, so a body's attachments are never downloaded. */
export const GMAIL_MESSAGE_FIELDS =
  'id,threadId,internalDate,payload(mimeType,headers,body/data,parts(mimeType,body/data,parts(mimeType,body/data,parts(mimeType,body/data))))';

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** base64url → bytes, without `atob` (not on every phone runtime). */
function decodeBase64Url(data: string): number[] {
  const bytes: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const char of data.replace(/[=\s]/g, '').replace(/\+/g, '-').replace(/\//g, '_')) {
    const value = B64.indexOf(char);
    if (value < 0) continue;
    buffer = (buffer << 6) | value;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 0xff);
    }
  }
  return bytes;
}

/** UTF-8 bytes → text, without `TextDecoder`. A broken sequence becomes U+FFFD. */
function decodeUtf8(bytes: number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length;) {
    const byte = bytes[i++] ?? 0;
    let code: number;
    if (byte < 0x80) code = byte;
    else if (byte >= 0xc0 && byte < 0xe0) code = ((byte & 0x1f) << 6) | ((bytes[i++] ?? 0) & 0x3f);
    else if (byte >= 0xe0 && byte < 0xf0)
      code = ((byte & 0x0f) << 12) | (((bytes[i++] ?? 0) & 0x3f) << 6) | ((bytes[i++] ?? 0) & 0x3f);
    else if (byte >= 0xf0)
      code =
        ((byte & 0x07) << 18) |
        (((bytes[i++] ?? 0) & 0x3f) << 12) |
        (((bytes[i++] ?? 0) & 0x3f) << 6) |
        ((bytes[i++] ?? 0) & 0x3f);
    else code = 0xfffd;
    out += String.fromCodePoint(code > 0x10ffff ? 0xfffd : code);
  }
  return out;
}

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  rsquo: '’',
  lsquo: '‘',
  ndash: '–',
  mdash: '—',
};

/** HTML → plain text: scripts and styles dropped, tags to spaces, common entities decoded. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (whole, entity: string) => {
      if (entity.startsWith('#x')) return String.fromCodePoint(parseInt(entity.slice(2), 16));
      if (entity.startsWith('#')) return String.fromCodePoint(Number(entity.slice(1)));
      return ENTITIES[entity.toLowerCase()] ?? whole;
    });
}

function findPart(part: GmailPart | undefined, mimeType: string): GmailPart | undefined {
  if (!part) return undefined;
  if (part.mimeType === mimeType && part.body?.data) return part;
  for (const child of part.parts ?? []) {
    const found = findPart(child, mimeType);
    if (found) return found;
  }
  return undefined;
}

/** How much body text the rules read: the decision is near the top of any such email. */
const TEXT_LIMIT = 8000;

/** `"Acme Talent" <talent@acme.com>` → name and lower-cased address. */
export function parseFrom(value: string): { name: string; address: string } {
  const angled = /^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/.exec(value);
  if (angled)
    return { name: angled[1]?.trim() ?? '', address: (angled[2] ?? '').trim().toLowerCase() };
  return { name: '', address: value.trim().toLowerCase() };
}

/** One Gmail message as the rules read it. Plain text preferred; HTML stripped when that's all. */
export function parseGmailMessage(message: GmailMessage): MailMessage {
  const header = (name: string) =>
    message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? '';
  const from = parseFrom(header('from'));
  const plain = findPart(message.payload, 'text/plain');
  const html = plain ? undefined : findPart(message.payload, 'text/html');
  const raw = decodeUtf8(decodeBase64Url((plain ?? html)?.body?.data ?? ''));
  const text = (html ? htmlToText(raw) : raw).replace(/\s+/g, ' ').trim().slice(0, TEXT_LIMIT);
  const millis = Number(message.internalDate ?? 0);
  return {
    id: message.id,
    threadId: message.threadId,
    fromName: from.name,
    fromAddress: from.address,
    subject: header('subject'),
    text,
    receivedAt: new Date(Number.isFinite(millis) ? millis : 0).toISOString(),
  };
}
