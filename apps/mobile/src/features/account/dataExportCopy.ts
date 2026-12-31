/**
 * NextKin V2 §8.5 — every word the data-export screen says, kept pure so it reads (and tests)
 * without mounting a page. The file itself is the archive the server builds (toreview §322).
 *
 * §8.5 is a legal right, so the copy is precise rather than reassuring. It names what the file
 * holds, says the link expires, promises no delivery time the data layer does not honour, and
 * sends the reader to the privacy policy for what is held and why.
 */
import type { DataExportStatus } from '@/data/models';
import { formatShortDate } from '@/lib';

export const DATA_EXPORT_TITLE = 'Download your data';

/** What the server's archive holds (`services/privacy.ts` buildDataExport), a row each. */
export type DataExportSection = {
  key: 'account' | 'profile' | 'documents' | 'savedJobs' | 'activity';
  title: string;
  body: string;
};

/** One row per kind of record, in the words ACCOUNT 02 (577:3105) sets them. */
export const DATA_EXPORT_CONTENTS: readonly DataExportSection[] = [
  { key: 'account', title: 'Your account', body: 'Name, email address and the day you joined.' },
  {
    key: 'profile',
    title: 'Your profile',
    body: 'Headline, experience, education, certifications, skills, links and preferences.',
  },
  {
    key: 'documents',
    title: 'Your documents',
    body: 'Your resumes and cover letters with every version, and the files you uploaded or exported.',
  },
  { key: 'savedJobs', title: 'Saved jobs', body: 'The jobs you have saved.' },
  {
    key: 'activity',
    title: 'Your activity history',
    body: 'Generations, exports and applications.',
  },
];

export const DATA_EXPORT_CONTENTS_TITLE = 'What the file holds';

/** Under the privacy-policy row (577:3226): what the policy answers, so the tap is informed. */
export const DATA_EXPORT_PRIVACY_LINE =
  'What we hold about you, why we hold it, and how to get it back or get rid of it.';

export type DataExportBlock = { title: string; body: string; cta: string };

const IDLE: DataExportBlock = {
  title: 'Take a copy of your data',
  // The second sentence is the §8.5 one: asking is inert. Without it the only statement that a
  // request changes nothing lives in the FAILED block, which the reader hopes never to see.
  body: 'A zip of what NextKin holds about you, with your files. Asking for it changes nothing in your account.',
  cta: 'Request export',
};

const PREPARING: DataExportBlock = {
  title: 'Building your file',
  // The spec's own line. The mock is faster, but nothing here promises a number.
  body: 'Usually under a minute.',
  cta: 'Preparing',
};

const READY: DataExportBlock = {
  title: 'Your file is ready',
  body: 'Download it now. Once it expires, a fresh copy takes another request.',
  cta: 'Download export',
};

const FAILED: DataExportBlock = {
  title: 'The export didn’t finish',
  body: 'Something went wrong.',
  cta: 'Try again',
};

/** The block for the state the export is actually in; a failure's reason is shown verbatim. */
export function dataExportBlock(status: DataExportStatus): DataExportBlock {
  switch (status.status) {
    case 'idle':
      return IDLE;
    case 'preparing':
      return PREPARING;
    case 'ready':
      return READY;
    case 'failed': {
      const reason = status.error?.trim();
      return reason ? { ...FAILED, body: reason } : FAILED;
    }
  }
}

/** Said under a failure: the request failed, the account did not change. */
export const DATA_EXPORT_FAILED_NOTE = 'Nothing in your account changed.';
/** The request itself never reached the export — nothing has started building. */
export const DATA_EXPORT_REQUEST_FAILED = 'We couldn’t ask for the export. Try again.';

/** "nextkin-export.zip · 4.2 MB" — the size is the one the export itself reported. */
export function dataExportFileLine(status: DataExportStatus): string | undefined {
  if (!status.fileName) return undefined;
  return status.sizeLabel ? `${status.fileName} · ${status.sizeLabel}` : status.fileName;
}

/** The expiry the export reported, never an invented window. */
export function dataExportExpiryLine(
  status: DataExportStatus,
  now: Date = new Date(),
): string | undefined {
  if (!status.expiresAt) return undefined;
  const when = formatShortDate(status.expiresAt, now);
  return when ? `This copy expires on ${when}.` : undefined;
}

/** The link or the download failed, or the device could not keep the file. */
export const DATA_EXPORT_DOWNLOAD_FAILED =
  'We couldn’t download the file. Check your connection and try again.';
/** The file exists and nothing on this runtime can receive it. */
export const DATA_EXPORT_SHARE_UNAVAILABLE = 'This device can’t share files right now.';
/** The share sheet took it; where it landed is the sheet's business, not ours. */
export const DATA_EXPORT_SHARED = 'Handed to the share sheet.';
