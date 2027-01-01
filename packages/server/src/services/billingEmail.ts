import { sql } from 'kysely';

import type { Database } from '../db/database';
import type { EmailPort } from '../email/email';
import { currencyFor, toMajor } from '../payments/priceBook';
import type { BILLING_EMAILS } from '../queue/envelope';

/**
 * The emails about a payment (V2 §13.4; toreview §323): its invoice, and why a payment was given
 * back. Each is queued in the transaction that records the payment and sent from here, so a mail
 * outage delays an email instead of losing it. An invoice is marked as sent, so a redelivered
 * message does not send it twice.
 */

/** Who sells NextKin Pro, as an invoice prints it. From configuration: the repository never holds it. */
export interface Seller {
  name?: string;
  /** Lines separated by `|`. */
  address?: string;
  taxId?: string;
}

export type BillingEmailNotice = (typeof BILLING_EMAILS)[number];

const sellerLines = (seller: Seller | undefined): string[] => [seller?.name || 'NextKin', ...(seller?.address ? seller.address.split('|').map((l) => l.trim()) : []), ...(seller?.taxId ? [`Tax ID: ${seller.taxId}`] : [])].filter(Boolean);

export async function sendBillingEmail(deps: { db: Database; email: EmailPort; seller?: Seller }, message: { paymentId: string; userId: string; notice: BillingEmailNotice }): Promise<'sent' | 'already_sent' | 'gone'> {
  const row = await deps.db.withUser({ userId: message.userId, role: 'user' }, (tx) =>
    tx
      .selectFrom('payments as p')
      .innerJoin('users as u', 'u.id', 'p.user_id')
      .innerJoin('billing_accounts as b', 'b.id', 'p.billing_account_id')
      .select(['p.amount_minor', 'p.tax_minor', 'p.currency', 'p.occurred_at', 'p.invoice_number', 'p.invoice_emailed_at', 'u.email', 'u.status', 'b.billing_country'])
      .where('p.id', '=', message.paymentId)
      .executeTakeFirst(),
  );
  // A deleted account's address is already gone.
  if (!row || row.status === 'deleted') return 'gone';
  const total = `${toMajor(Number(row.amount_minor)).toFixed(2)} ${row.currency}`;

  if (message.notice !== 'invoice') {
    const why =
      message.notice === 'refused_country'
        ? 'NextKin Pro is only sold in the United States for now, and your billing address is somewhere else. We’ve cancelled the subscription and refunded the payment in full.'
        : 'You already had NextKin Pro when this payment came in, so we’ve cancelled the second subscription and refunded it in full. Your first one is unchanged.';
    await deps.email.send({ to: row.email, subject: 'We’ve refunded your NextKin Pro payment', text: [why, '', `Refunded: ${total}`, 'Your bank can take 5 to 10 days to show it.', '', ...sellerLines(deps.seller)].join('\n') });
    return 'sent';
  }

  if (row.invoice_emailed_at) return 'already_sent';
  const tax = Number(row.tax_minor);
  const taxName = { USD: 'sales tax', EUR: 'VAT', AUD: 'GST' }[currencyFor(row.billing_country)];
  await deps.email.send({
    to: row.email,
    subject: `NextKin invoice ${row.invoice_number ?? ''}`.trim(),
    text: [
      `Invoice ${row.invoice_number ?? ''}`.trim(),
      `Date: ${new Date(row.occurred_at).toISOString().slice(0, 10)}`,
      'NextKin Pro',
      `Total: ${total}`,
      tax > 0 ? `Includes ${taxName}: ${toMajor(tax).toFixed(2)} ${row.currency}` : 'No tax was charged on this invoice.',
      '',
      ...sellerLines(deps.seller),
    ].join('\n'),
  });
  await deps.db.withUser({ userId: message.userId, role: 'user' }, (tx) => tx.updateTable('payments').set({ invoice_emailed_at: sql`now()` }).where('id', '=', message.paymentId).execute());
  return 'sent';
}
