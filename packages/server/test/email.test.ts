import type { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';
import { describe, expect, it, vi } from 'vitest';

import { createSesEmail } from '../src/email/email';

const FROM = 'NextKin <no-reply@app.nextkin.ai>';
const message = { to: 'reader@example.com', subject: 'Votre CV — prêt', text: 'Bonjour' };

function sender(send = vi.fn(async (command: SendEmailCommand) => ({ MessageId: command.input.FromEmailAddress }))) {
  return { send, client: { send } as unknown as Pick<SESv2Client, 'send'> };
}

describe('email through SES', () => {
  it('sends plain text from our address, counted by the configuration set', async () => {
    const { send, client } = sender();
    await createSesEmail({ client, from: FROM, configurationSet: 'nextkin-demo' }).send(message);
    expect(send.mock.calls[0]![0].input).toEqual({
      FromEmailAddress: FROM,
      Destination: { ToAddresses: ['reader@example.com'] },
      ConfigurationSetName: 'nextkin-demo',
      Content: {
        Simple: {
          Subject: { Data: 'Votre CV — prêt', Charset: 'UTF-8' },
          Body: { Text: { Data: 'Bonjour', Charset: 'UTF-8' } },
        },
      },
    });
  });

  it('answers go to the person who wrote, when the message names them', async () => {
    const { send, client } = sender();
    await createSesEmail({ client, from: FROM }).send({ ...message, replyTo: 'writer@example.com' });
    expect(send.mock.calls[0]![0].input.ReplyToAddresses).toEqual(['writer@example.com']);
  });

  it('a refusal reaches the caller, which logs it', async () => {
    const { client } = sender(vi.fn(async () => Promise.reject(new Error('refused'))));
    await expect(createSesEmail({ client, from: FROM }).send(message)).rejects.toThrow('refused');
  });
});
