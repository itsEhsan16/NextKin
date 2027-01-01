import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ReportPageButton } from '@/features/sharedReport/components/ReportPageButton';
import { renderWithQuery } from '../../../testSupport/render';

const original = global.fetch;
afterEach(() => {
  global.fetch = original;
});

const answer = (status: number) => {
  const fetch = jest.fn(async () => ({ ok: status < 400, status }) as Response);
  global.fetch = fetch as unknown as typeof global.fetch;
  return fetch;
};

async function send() {
  const user = userEvent.setup();
  renderWithQuery(<ReportPageButton token="tok 1" />);
  await user.click(screen.getByRole('button', { name: 'Report this page' }));
  const dialog = await screen.findByRole('dialog', { name: 'Report this page' });
  expect(within(dialog).getByRole('button', { name: 'Send report' })).toBeDisabled();
  await user.click(within(dialog).getByRole('radio', { name: 'It is spam or a scam' }));
  await user.type(within(dialog).getByLabelText(/Anything else/), 'Fake job offer');
  await user.click(within(dialog).getByRole('button', { name: 'Send report' }));
}

describe('ReportPageButton (audit M30)', () => {
  it('sends the report without signing in', async () => {
    const fetch = answer(202);
    await send();
    expect(await screen.findByText('Thanks for telling us')).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith(
      '/api/v1/public/shared-reports/tok%201/abuse-reports',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ category: 'spam', reason: 'Fake job offer' }),
      }),
    );
  });

  it('says to wait when the limit is reached', async () => {
    answer(429);
    await send();
    expect(await screen.findByRole('alert')).toHaveTextContent('Try again in a few minutes');
  });
});
