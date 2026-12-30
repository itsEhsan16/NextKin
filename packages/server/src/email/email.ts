import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import nodemailer from 'nodemailer';

import type { Config } from '../config';

/**
 * EmailPort (ImBackendImplementationPlan §1.5). Locally SMTP to Mailpit, where every message is
 * caught and readable at http://127.0.0.1:8025; in AWS the SES adapter (X-08, toreview §311). Templates are plain
 * text so they render the same everywhere and never carry tracking.
 */
export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  /** Where "Reply" goes, when it is not the sender: a support message is answered to its writer. */
  replyTo?: string;
}

export interface EmailPort {
  send(message: EmailMessage): Promise<void>;
}

export function createSmtpEmail(smtpUrl: string, from: string): EmailPort {
  const transport = nodemailer.createTransport(smtpUrl);
  return {
    async send(message) {
      await transport.sendMail({ from, to: message.to, subject: message.subject, text: message.text, ...(message.replyTo ? { replyTo: message.replyTo } : {}) });
    },
  };
}

/**
 * Amazon SES. A message that throws was not accepted; one that is accepted can still bounce, and SES
 * then stops sending to that address by itself (the account's suppression list).
 */
export function createSesEmail(deps: { client: Pick<SESv2Client, 'send'>; from: string; configurationSet?: string }): EmailPort {
  const utf8 = (Data: string) => ({ Data, Charset: 'UTF-8' });
  return {
    async send(message) {
      await deps.client.send(
        new SendEmailCommand({
          FromEmailAddress: deps.from,
          Destination: { ToAddresses: [message.to] },
          ...(message.replyTo ? { ReplyToAddresses: [message.replyTo] } : {}),
          ...(deps.configurationSet ? { ConfigurationSetName: deps.configurationSet } : {}),
          Content: { Simple: { Subject: utf8(message.subject), Body: { Text: utf8(message.text) } } },
        }),
      );
    },
  };
}

type EmailConfig = Pick<Config, 'EMAIL_ADAPTER' | 'EMAIL_FROM' | 'SMTP_URL' | 'AWS_REGION' | 'SES_CONFIGURATION_SET'>;

/** The configured sender: SES in AWS, Mailpit locally. */
export function buildEmail(config: EmailConfig): EmailPort {
  if (config.EMAIL_ADAPTER === 'smtp') return createSmtpEmail(config.SMTP_URL, config.EMAIL_FROM);
  return createSesEmail({
    client: new SESv2Client({ region: config.AWS_REGION }),
    from: config.EMAIL_FROM,
    ...(config.SES_CONFIGURATION_SET ? { configurationSet: config.SES_CONFIGURATION_SET } : {}),
  });
}

/** Unit tests: keeps every message in memory. */
export function createMemoryEmail(): EmailPort & { sent: EmailMessage[]; lastTo(to: string): EmailMessage | undefined } {
  const sent: EmailMessage[] = [];
  return {
    sent,
    async send(message) {
      sent.push(message);
    },
    lastTo(to) {
      return [...sent].reverse().find((m) => m.to.toLowerCase() === to.toLowerCase());
    },
  };
}

/** Pulls the 6-digit code out of a verification or reset email (tests and local tooling). */
export function codeFrom(message: EmailMessage | undefined): string | undefined {
  return message?.text.match(/\b(\d{6})\b/)?.[1];
}
