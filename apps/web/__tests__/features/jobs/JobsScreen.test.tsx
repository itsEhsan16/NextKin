import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { useMockModeStore } from '@nextkin/shared/mock';
import { repos, resetMockRepos } from '@nextkin/shared/repos';

import { JobsScreen } from '@/features/jobs/screens/JobsScreen';
import { recordValues } from '../../../testSupport/recordValues';
import { renderWithQuery, SETTLE_MS } from '../../../testSupport/render';

/**
 * The five cards the board draws (304:2451-2637), top to bottom. Each card's select button is
 * named "<title> at <company>, <location>".
 */
const BOARD_CARDS = [
  'Lead UX Designer at Google, Bengaluru, India',
  'Sr. UX Designer at Adobe, Remote',
  'Product Designer at Atlassian, Bengaluru, India',
  'UX Designer at Microsoft, Hyderabad, India',
  'Product Designer at Airbnb, Remote',
] as const;

/** Every card's select button, in list order — the only buttons whose name reads "… at …". */
const cardNames = () =>
  screen
    .getAllByRole('button', { name: / at / })
    .map((button) => (button.getAttribute('aria-label') ?? '').replace(BAND_SUFFIX, ''));

/**
 * Since redesign R5a a card's name goes on to say its verdict and whether it's saved ("…, Strong
 * match, saved"), so a card is found by the start of its name.
 */
const BAND_SUFFIX = /, (?:Strong|Good|Fair|Weak) match.*$|, saved$/;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cardName = (base: string) => new RegExp(`^${escapeRegExp(base)}(?:,|$)`);

/**
 * The detail panel for the default job. List and detail are separate queries, each with its own
 * simulated latency, so this waits past both rather than the default `findBy` second.
 */
const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(),
}));

/** Lets the mock layer's calls land for a while, inside `act`, since they update the screen. */
const settle = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const openPanel = () =>
  screen.findByRole('region', { name: 'Lead UX Designer at Google' }, { timeout: 3000 });

describe('JobsScreen', () => {
  // Save-toggle and apply tests mutate the shared mock store's singleton, which otherwise leaks
  // across tests in this file (HomeScreen's suite never mutates data, so it never needed this).
  beforeEach(() => {
    resetMockRepos();
  });

  it('draws the redrawn card: verdict, facts, why it matches and the footer (719:2)', async () => {
    renderWithQuery(<JobsScreen />);
    const select = await screen.findByRole(
      'button',
      { name: cardName(BOARD_CARDS[1]) },
      { timeout: 3000 },
    );
    const adobe = within(select.parentElement as HTMLElement);

    expect(screen.getAllByText('Strong match').length).toBeGreaterThanOrEqual(5);
    // The board's one line beside the AI sparkle, and the band without "N of M required" under it
    // (owner, 2026-11-13: the card's upper part as the design draws it).
    expect(
      adobe.getByText('Matches your design systems work and remote preference'),
    ).toBeInTheDocument();
    expect(adobe.queryByText('4 of 4 required')).toBeNull();
    // Adobe's location is "Remote", so its workplace pill isn't repeated.
    expect(adobe.getAllByText('Remote', { selector: 'li' })).toHaveLength(1);
    expect(screen.getByText('₹15–19 LPA · est.')).toBeInTheDocument();
    expect(screen.getByText('Posted 1 day ago')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Tailor your resume for Sr. UX Designer at Adobe with AI' }),
    ).toHaveAttribute('href', '/jobs?tailor=job_adobe');
  });

  it('renders the board copy', async () => {
    renderWithQuery(<JobsScreen />);

    expect(screen.getByRole('heading', { name: 'Jobs' })).toBeInTheDocument();
    // The header's character and its caption are gone (owner, 2026-11-13).
    expect(screen.queryByText('“Better Opportunities Ahead”')).toBeNull();
    expect(screen.getByPlaceholderText('Job title, company, or keyword…')).toBeInTheDocument();
    for (const label of [
      'Location',
      'Job type',
      'Experience',
      'Salary',
      'Company',
      'More filters',
    ]) {
      expect(screen.getByRole('button', { name: new RegExp(`^${label}`) })).toBeInTheDocument();
    }
    // The web board's name for the default sort; mobile's board calls the same sort "Relevance".
    expect(screen.getByRole('button', { name: 'Sort by: Most relevant' })).toBeInTheDocument();
  });

  it('keeps the filters on one line and moves the rest into More filters', async () => {
    const widths = [
      jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(420),
      jest.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100),
    ];
    try {
      const user = userEvent.setup();
      renderWithQuery(<JobsScreen />);
      expect(screen.getByRole('button', { name: /^Job type/ })).toBeInTheDocument();
      for (const label of ['Experience', 'Salary', 'Company'])
        expect(screen.queryByRole('button', { name: new RegExp(`^${label}`) })).toBeNull();

      await user.click(screen.getByRole('button', { name: /^More filters/ }));
      const experience = await screen.findByRole('group', { name: 'Experience' });
      expect(screen.getByRole('group', { name: 'Date posted' })).toBeInTheDocument();
      expect(screen.getByRole('group', { name: 'Company' })).toBeInTheDocument();
      const option = within(experience).getAllByRole('menuitemcheckbox')[0]!;
      await user.click(option);
      expect(option).toBeChecked();
    } finally {
      widths.forEach((spy) => spy.mockRestore());
    }
  });

  it('shows the loading state before the mock layer settles', () => {
    renderWithQuery(<JobsScreen />);
    expect(screen.queryByText(/results$/)).not.toBeInTheDocument();
    expect(screen.queryByText('Lead UX Designer')).not.toBeInTheDocument();
  });

  it("lists the board's five jobs first, with the first one open", async () => {
    renderWithQuery(<JobsScreen />);

    // The count is its own mock call, and every call waits a seeded 300–900ms drawn in call
    // order, so one second can leave ~100ms to render. The count's waits give it twice that.
    expect(
      await screen.findByText('39 jobs', {}, { timeout: SETTLE_MS.normal * 2 }),
    ).toBeInTheDocument();
    await screen.findByRole('button', { name: cardName(BOARD_CARDS[0]) });
    expect(cardNames().slice(0, BOARD_CARDS.length)).toEqual(BOARD_CARDS);
    expect(screen.getByRole('button', { name: cardName(BOARD_CARDS[0]) })).toHaveAttribute(
      'aria-current',
      'true',
    );

    // The detail panel fills in with the same job, defaulted without a click, in the board's copy.
    const panel = await openPanel();
    expect(
      within(panel).getByRole('heading', { level: 2, name: 'Lead UX Designer' }),
    ).toBeInTheDocument();
    expect(
      within(panel).getByText(/This team owns end-to-end design for Search and Workspace/),
    ).toBeInTheDocument();
    expect(within(panel).getByText('Bengaluru, India')).toBeInTheDocument();
    expect(within(panel).getByText('3–5 years')).toBeInTheDocument();
    // Google is one the Applications board shows applied to (In Review), and web's data is one
    // set, so once applications load its card opens on the way to that application rather than
    // "Apply Now" (`toreview.md` §102).
    const applied = await within(panel).findByRole(
      'link',
      { name: 'View application' },
      { timeout: 2000 },
    );
    expect(applied).toHaveAttribute('href', '/applications?application=app_web_google');
    // The board's card, back at the owner's word (2026-11-13): Apply (here, the way to the
    // application) and View Job under the meta line, above the tabs; the ⋯ menu; the match badge;
    // the tailoring callout at the foot.
    const tabs = within(panel).getByRole('tablist');
    const view = within(panel).getByRole('link', { name: 'View Job' });
    expect(view).toHaveAttribute('href', '/jobs/job_google');
    for (const action of [applied, view]) {
      expect(action.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(
      within(panel).getByRole('button', { name: 'More for Lead UX Designer' }),
    ).toBeInTheDocument();
    expect(within(panel).getByText('98% Match')).toBeInTheDocument();
    expect(
      within(panel).getByRole('link', { name: /Tailor your resume for this job/ }),
    ).toHaveAttribute('href', '/jobs?tailor=job_google');
    expect(
      within(panel).getByRole('tab', { name: 'Overview', selected: true }),
    ).toBeInTheDocument();
  });

  it('says no job is open in the roles yet when nothing is set, and shows no empty card (toreview §296)', async () => {
    renderWithQuery(<JobsScreen />, 'empty');

    expect(
      await screen.findByText('No open jobs in your roles yet', {}, { timeout: SETTLE_MS.empty }),
    ).toBeInTheDocument();
    expect(screen.queryByText('No jobs match your filters')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Edit job preferences' })).toHaveAttribute(
      'href',
      '/settings?tab=preferences',
    );
    // The detail column keeps the board's card (322:2), worded for an empty list (§299).
    expect(screen.getByText('Your next job shows here')).toBeInTheDocument();
  });

  it('blames the filters only when one is set', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />, 'empty');
    await screen.findByText('No open jobs in your roles yet', {}, { timeout: SETTLE_MS.empty });

    await user.type(screen.getByRole('searchbox'), 'zzz');

    expect(await screen.findByText('No jobs match your filters')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Reset filters' })).toBeInTheDocument();
  });

  it('says so in an empty Location or Company menu rather than opening a blank strip', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />, 'empty');
    await screen.findByText('No open jobs in your roles yet', {}, { timeout: SETTLE_MS.empty });

    await user.click(screen.getByRole('button', { name: /^Location/ }));
    expect(await screen.findByText('No locations to filter by yet')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: /^Company/ }));
    expect(await screen.findByText('No companies to filter by yet')).toBeInTheDocument();
  });

  it('offers the listed jobs’ places when a later catalogue page fails (toreview §298)', async () => {
    const user = userEvent.setup();
    const list = repos.jobs.list.bind(repos.jobs);
    // Page one loads; every later page refuses, as a rate limit would.
    jest
      .spyOn(repos.jobs, 'list')
      .mockImplementation((filters, cursor, sort) =>
        cursor ? Promise.reject(new Error('429')) : list(filters, cursor, sort),
      );
    renderWithQuery(<JobsScreen />);
    await screen.findByText('39 jobs', {}, { timeout: SETTLE_MS.normal * 2 });

    await user.click(screen.getByRole('button', { name: /^Location/ }));
    expect(await screen.findByRole('menuitemcheckbox', { name: 'Chennai' })).toBeInTheDocument();
    jest.restoreAllMocks();
  });

  it('shows the page-level error state when the user query fails', async () => {
    renderWithQuery(<JobsScreen />, 'error');

    expect(
      await screen.findByText('Something went wrong', {}, { timeout: SETTLE_MS.error }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('narrows the list through a real filter change', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);

    await screen.findByText('39 jobs', {}, { timeout: SETTLE_MS.normal * 2 });

    await user.click(screen.getByRole('button', { name: /^Location/ }));
    // Chennai is job_zoho's only listing — a real, data-derived option, not a mocked one.
    const option = await screen.findByRole('menuitemcheckbox', { name: 'Chennai' });
    await user.click(option);
    // A checkbox item's `onSelect` is intentionally prevented (multi-select shouldn't close on
    // every click) — Radix marks the rest of the page `aria-hidden` while its menu stays open, so
    // the page content is unqueryable by role until the dropdown itself is dismissed.
    await user.keyboard('{Escape}');

    // The count and the list are separate calls, and the list keeps its last results on screen
    // until the new ones land, so the count can read "1 job" over the old list for a moment.
    // Wait for the list itself (`toreview.md` §80.3 recorded this as a flaky failure).
    expect(await screen.findByText('1 job')).toBeInTheDocument();
    expect(
      await screen.findByRole(
        'button',
        { name: cardName('Product Designer at Zoho, Chennai') },
        { timeout: SETTLE_MS.normal * 2 },
      ),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: cardName(BOARD_CARDS[0]) }),
      ).not.toBeInTheDocument(),
    );
  });

  it('opens a picked job at once from the copy the list already holds', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);
    await openPanel();

    await user.click(screen.getByRole('button', { name: cardName(BOARD_CARDS[1]) }));
    // No wait: the detail is seeded from the list, so there is no skeleton in between.
    expect(screen.getByRole('region', { name: 'Sr. UX Designer at Adobe' })).toBeInTheDocument();
  });

  it('never shows the blank no-job card while the first load is under way', async () => {
    const seen = recordValues(
      () => screen.queryByText('Select a job from the list to see its details.') !== null,
    );
    renderWithQuery(<JobsScreen />);
    await openPanel();

    expect(seen.stop()).toEqual([false]);
  });

  it('keeps the list in place when a background refresh fails', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);
    // The panel opens on the list's copy at once; give the job's own fetch time to land too.
    await openPanel();
    await settle(SETTLE_MS.normal);
    const card = screen.getByRole('button', { name: cardName(BOARD_CARDS[0]) }).closest('div');

    // Saving refreshes every jobs query when it settles; offline, the save and that refresh both
    // fail. The list already on screen has to survive it.
    useMockModeStore.setState({ mode: 'error' });
    await user.click(within(card as HTMLElement).getByRole('button', { name: 'Save job' }));
    await settle(SETTLE_MS.error);

    expect(screen.getByRole('button', { name: cardName(BOARD_CARDS[0]) })).toBeInTheDocument();
    expect(screen.queryByText(/^Couldn't load/)).not.toBeInTheDocument();
  }, 10_000);

  it('toggles a card save state optimistically', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);

    // The count and list are independent queries with their own simulated latency, so waiting on
    // the count text alone doesn't guarantee the list itself has rendered yet.
    const card = (await screen.findByRole('button', { name: cardName(BOARD_CARDS[0]) })).closest(
      'div',
    );
    expect(card).not.toBeNull();
    // job_google seeds unsaved.
    await user.click(within(card as HTMLElement).getByRole('button', { name: 'Save job' }));

    expect(
      within(card as HTMLElement).getByRole('button', { name: 'Unsave job' }),
    ).toBeInTheDocument();
  });

  describe('loading more as the reader scrolls (toreview §316)', () => {
    const original = window.IntersectionObserver;
    let report: ((near: boolean) => void) | undefined;
    beforeEach(() => {
      report = undefined;
      window.IntersectionObserver = class {
        private near: (near: boolean) => void;
        constructor(callback: IntersectionObserverCallback) {
          this.near = (near) =>
            callback(
              [{ isIntersecting: near } as IntersectionObserverEntry],
              this as unknown as IntersectionObserver,
            );
        }
        // Next's links are observed too; the list's marker is the only div.
        observe(target: Element) {
          if (target.tagName === 'DIV') report = this.near;
        }
        unobserve() {}
        disconnect() {
          if (report === this.near) report = undefined;
        }
      } as unknown as typeof IntersectionObserver;
    });
    afterEach(() => {
      window.IntersectionObserver = original;
      jest.restoreAllMocks();
    });
    const nearEnd = async () => {
      await waitFor(() => expect(report).toBeDefined());
      act(() => report?.(true));
    };

    it('loads the next page near the end of the list, with nothing to click', async () => {
      renderWithQuery(<JobsScreen />);
      await screen.findByRole('button', { name: cardName(BOARD_CARDS[0]) });
      expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
      expect(screen.queryByText('Afterpay')).not.toBeInTheDocument();

      await nearEnd();
      expect(await screen.findByRole('status', { name: 'Loading more jobs' })).toBeInTheDocument();
      // job_11 (seed 23, page two) is the only Afterpay listing.
      expect(await screen.findByText('Afterpay', {}, { timeout: 3000 })).toBeInTheDocument();
    });

    it('leaves page two alone until then, while the filters read the whole catalogue', async () => {
      renderWithQuery(<JobsScreen />);
      await screen.findByRole('button', { name: cardName(BOARD_CARDS[0]) });

      // The Location and Company options come from every page. Reading them used to share the
      // visible list's cache entry, so page two appeared in the list by itself (`toreview.md` §84).
      await settle(SETTLE_MS.normal * 2);
      expect(screen.queryByText('Afterpay')).not.toBeInTheDocument();
    });

    it('stops and offers Try again when a page fails, keeping the list', async () => {
      const user = userEvent.setup();
      renderWithQuery(<JobsScreen />);
      await screen.findByRole('button', { name: cardName(BOARD_CARDS[0]) });
      await settle(SETTLE_MS.normal * 2);

      const list = repos.jobs.list;
      const failing = jest.spyOn(repos.jobs, 'list').mockRejectedValue(new Error('429'));
      await nearEnd();
      const again = await screen.findByRole('button', { name: 'Try again' }, { timeout: 3000 });
      expect(screen.getByRole('button', { name: cardName(BOARD_CARDS[0]) })).toBeInTheDocument();
      // Not watching any more, so it can't ask again in a loop.
      expect(report).toBeUndefined();

      failing.mockImplementation(list);
      await user.click(again);
      expect(await screen.findByText('Afterpay', {}, { timeout: 3000 })).toBeInTheDocument();
    });
  });

  it('opens the employer’s page on Apply, and asks nothing after (toreview §317)', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);

    // job_3 (Zalando) is the first listing on page one that no web application points at.
    await user.click(
      await screen.findByRole('button', {
        name: cardName('Design Systems Engineer at Zalando, Berlin, DE'),
      }),
    );
    const panel = await screen.findByRole(
      'region',
      { name: 'Design Systems Engineer at Zalando' },
      { timeout: 3000 },
    );
    const opened = jest.spyOn(window, 'open').mockReturnValue(null);
    await user.click(within(panel).getByRole('button', { name: /Apply Now/ }));
    expect(opened).toHaveBeenCalledTimes(1);
    opened.mockRestore();

    await settle(SETTLE_MS.normal * 2);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(within(panel).getByRole('button', { name: /Apply Now/ })).toBeInTheDocument();
  });

  it('marks a job as applied with a plain button that becomes the way there (toreview §319)', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen initialJobId="job_3" />);
    const panel = await screen.findByRole(
      'region',
      { name: 'Design Systems Engineer at Zalando' },
      { timeout: 3000 },
    );
    const mark = within(panel).getByRole('button', { name: 'Mark as applied' });
    await waitFor(() => expect(mark).toBeEnabled(), { timeout: 3000 });
    await user.click(mark);
    expect(
      await within(panel).findByRole('link', { name: 'View application' }, { timeout: 4000 }),
    ).toHaveAttribute('href', expect.stringMatching(/^\/applications\?application=/));
    expect(within(panel).getByRole('button', { name: 'Applied' })).toBeDisabled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when marking fails, and leaves the button to press again', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen initialJobId="job_3" />);
    const mark = await screen.findByRole('button', { name: 'Mark as applied' }, { timeout: 4000 });
    await waitFor(() => expect(mark).toBeEnabled(), { timeout: 4000 });
    const failing = jest.spyOn(repos.jobs, 'apply').mockRejectedValue(new Error('offline'));
    await user.click(mark);
    await waitFor(() => expect(failing).toHaveBeenCalled());
    await waitFor(() => expect(mark).toBeEnabled(), { timeout: 4000 });
    expect(screen.queryByRole('link', { name: 'View application' })).toBeNull();
    failing.mockRestore();
  });

  it('opens a deep-linked job, even a closed listing the list leaves out', async () => {
    // How an application's "View Job" lands here: Flipkart's listing has closed, so search no
    // longer returns it, but the link still opens it.
    renderWithQuery(<JobsScreen initialJobId="job_flipkart" />);

    const panel = await screen.findByRole(
      'region',
      { name: 'UX Designer at Flipkart' },
      { timeout: 3000 },
    );
    expect(
      await within(panel).findByRole('link', { name: 'View application' }, { timeout: 2000 }),
    ).toHaveAttribute('href', '/applications?application=app_web_flipkart');
    await screen.findByText('39 jobs', {}, { timeout: SETTLE_MS.normal * 2 });
    expect(
      screen.queryByRole('button', { name: cardName('UX Designer at Flipkart, Bengaluru, India') }),
    ).not.toBeInTheDocument();
  });

  it('switches detail tabs', async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);

    const panel = await openPanel();

    // The board's five tabs (owner, 2026-11-13).
    expect(
      within(panel)
        .getAllByRole('tab')
        .map((tab) => tab.textContent),
    ).toEqual(['Overview', 'About', 'Skills', 'Benefits', 'Reviews']);

    await user.click(within(panel).getByRole('tab', { name: 'About' }));
    expect(await within(panel).findByText('google.com')).toBeInTheDocument();

    // Arrow keys move between tabs and select them (audit JB-11).
    await user.keyboard('{ArrowRight}');
    expect(within(panel).getByRole('tab', { name: 'Skills', selected: true })).toHaveFocus();

    // The listing's own benefits have their tab again; Reviews says plainly there are none.
    await user.click(within(panel).getByRole('tab', { name: 'Benefits' }));
    expect(
      await within(panel).findByText('Health insurance for you and your family'),
    ).toBeInTheDocument();
    await user.click(within(panel).getByRole('tab', { name: 'Reviews' }));
    expect(await within(panel).findByText('No reviews yet')).toBeInTheDocument();
  });

  it("offers the three sorts under the web board's labels", async () => {
    const user = userEvent.setup();
    renderWithQuery(<JobsScreen />);

    await screen.findByText('39 jobs', {}, { timeout: SETTLE_MS.normal * 2 });

    await user.click(screen.getByRole('button', { name: 'Sort by: Most relevant' }));
    for (const label of ['Most relevant', 'Most recent', 'Salary']) {
      expect(await screen.findByRole('menuitemradio', { name: label })).toBeInTheDocument();
    }

    await user.click(screen.getByRole('menuitemradio', { name: 'Most recent' }));
    await user.keyboard('{Escape}');
    expect(await screen.findByRole('button', { name: 'Sort by: Most recent' })).toBeInTheDocument();
  });
});
