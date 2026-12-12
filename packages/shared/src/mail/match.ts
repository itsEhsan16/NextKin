import type { MailApplication, MailMessage } from './types';

/**
 * Domains hiring systems send candidate mail from on an employer's behalf. Internal data only:
 * product copy never names a third-party system (V2 §7.8). A message from one of these belongs to
 * an application only when the company's name also appears in it.
 */
export const HIRING_SENDER_DOMAINS: readonly string[] = [
  'greenhouse.io',
  'greenhouse-mail.io',
  'lever.co',
  'hire.lever.co',
  'myworkday.com',
  'myworkdayjobs.com',
  'workday.com',
  'ashbyhq.com',
  'smartrecruiters.com',
  'icims.com',
  'jobvite.com',
  'workablemail.com',
  'workable.com',
  'bamboohr.com',
  'breezy.hr',
  'recruitee.com',
  'teamtailor.com',
  'applytojob.com',
  'taleo.net',
  'successfactors.com',
  'successfactors.eu',
  'oraclecloud.com',
  'jazzhr.com',
  'pinpointhq.com',
  'rippling.com',
  'gem.com',
  'dover.com',
  'wellfound.com',
  'linkedin.com',
  'indeed.com',
  'indeedemail.com',
];

/** Words that say what kind of company it is, not which one: "Acme Inc." is Acme. */
const LEGAL_SUFFIX =
  /\b(inc|incorporated|llc|l\.l\.c|ltd|limited|corp|corporation|co|company|plc|gmbh|ag|sa|pvt|private|group|holdings|technologies|technology)\b\.?/g;

export function normaliseCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(LEGAL_SUFFIX, ' ')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** `https://www.acme.com/careers` → `acme.com`. Undefined when it isn't a web address. */
export function domainOf(url: string | undefined): string | undefined {
  if (!url) return undefined;
  const match = /^(?:[a-z]+:\/\/)?([^/?#:@\s]+)/i.exec(url.trim());
  const host = match?.[1]?.toLowerCase().replace(/^www\./, '');
  return host && host.includes('.') ? host : undefined;
}

/** `jobs@mail.acme.com` → `mail.acme.com`. */
export const senderDomain = (address: string): string => address.split('@').pop() ?? '';

/** True when `host` is `domain` or one of its subdomains. */
export const withinDomain = (host: string, domain: string): boolean =>
  host === domain || host.endsWith(`.${domain}`);

export const isHiringSender = (address: string): boolean => {
  const host = senderDomain(address);
  return HIRING_SENDER_DOMAINS.some((domain) => withinDomain(host, domain));
};

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The company's name as a whole word or phrase in `haystack` (already normalised). */
function mentions(haystack: string, company: string): boolean {
  if (company.length < 3) return false;
  return new RegExp(`(^| )${escapeRegExp(company)}( |$)`).test(haystack);
}

const words = (text: string): string[] =>
  normaliseCompany(text)
    .split(' ')
    .filter((word) => word.length > 2);

/** How many of the role's words the subject repeats: picks between two roles at one company. */
function titleOverlap(subject: string, title: string): number {
  const said = new Set(words(subject));
  return words(title).filter((word) => said.has(word)).length;
}

/**
 * Which application an email is about, or undefined. A company's own domain is enough on its own;
 * a hiring system's mail also has to name the company. With two roles at one company the subject's
 * overlap with the title decides, then the most recent application.
 */
export function matchApplication(
  message: Pick<MailMessage, 'fromName' | 'fromAddress' | 'subject' | 'text'>,
  applications: readonly MailApplication[],
): MailApplication | undefined {
  const host = senderDomain(message.fromAddress);
  const hiring = isHiringSender(message.fromAddress);
  const header = normaliseCompany(`${message.fromName} ${message.subject}`);
  const body = normaliseCompany(message.text.slice(0, 4000));

  const matched = applications.filter((application) => {
    const company = normaliseCompany(application.company);
    const domain = application.companyDomain;
    if (domain && !isHiringSender(`x@${domain}`) && withinDomain(host, domain)) return true;
    // Named in the sender or subject: "Acme Talent Team", "Your application to Acme".
    if (mentions(header, company)) return true;
    return hiring && mentions(body, company);
  });
  if (matched.length <= 1) return matched[0];

  return [...matched].sort(
    (a, b) =>
      titleOverlap(message.subject, b.title) - titleOverlap(message.subject, a.title) ||
      b.appliedAt.localeCompare(a.appliedAt),
  )[0];
}
