import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { OFFER_STORAGE_KEY } from '@nextkin/shared/billing/offerPopups';
import { resetMockRepos } from '@nextkin/shared/repos';

import { OFFER_OPEN_DELAY_MS, OfferPopupHost } from '@/features/offers/OfferPopupHost';
import { renderWithQuery } from '../../../testSupport/render';

/**
 * The offer popup host (toreview §301): one popup a session, never on the plan page or in a flow,
 * never the same one twice. The mock account is Free with 2 of 3 generations used, so the yearly
 * saving is the one that opens.
 */

let pathname = '/home';
const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname,
}));

/** Pro isn't on sale yet (`toreview.md` §321); these hold for when it is. */
const mockSales = { on: true };
jest.mock('@/lib/sales', () => ({
  get PRO_ON_SALE() {
    return mockSales.on;
  },
}));

jest.setTimeout(20_000);

async function settle() {
  await act(async () => {
    await jest.advanceTimersByTimeAsync(OFFER_OPEN_DELAY_MS + 1500);
  });
}

describe('OfferPopupHost', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    resetMockRepos();
    window.localStorage.clear();
    pathname = '/home';
    push.mockClear();
    mockSales.on = true;
  });
  afterEach(() => jest.useRealTimers());

  it('opens the yearly saving after a moment and sends “Get Pro yearly” to the plan', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    renderWithQuery(<OfferPopupHost />);
    await settle();
    expect(await screen.findByRole('dialog', { name: /with Pro yearly/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Get Pro yearly' }));
    expect(push).toHaveBeenCalledWith('/settings?tab=billing');
  });

  it('remembers it was shown, so it does not open again', async () => {
    const first = renderWithQuery(<OfferPopupHost />);
    await settle();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    first.unmount();
    expect(JSON.parse(window.localStorage.getItem(OFFER_STORAGE_KEY) ?? '{}').keys).toEqual([
      'yearly',
    ]);

    renderWithQuery(<OfferPopupHost />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('offers nothing while Pro can’t be bought', async () => {
    mockSales.on = false;
    renderWithQuery(<OfferPopupHost />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.localStorage.getItem(OFFER_STORAGE_KEY)).toBeNull();
  });

  it('stays quiet on the plan page and inside a flow', async () => {
    pathname = '/settings';
    const first = renderWithQuery(<OfferPopupHost />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
    first.unmount();
    pathname = '/create/build';
    renderWithQuery(<OfferPopupHost />);
    await settle();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
