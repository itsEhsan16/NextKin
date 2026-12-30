import { QueryClient } from '@tanstack/react-query';

import { qk } from '@nextkin/shared/queries';
import { watchGeneration } from '@nextkin/shared/queries/useGenerations';
import { mockStore, repos } from '@nextkin/shared/repos';

/**
 * The toast said "Your tailored resume is ready" while the bell showed nothing (owner, 2026-12-30):
 * the server had filed the row, and the bell's list was never read again.
 */
describe('a run that finishes', () => {
  it.each(['ready', 'failed'] as const)('makes the bell read its list again: %s', (status) => {
    const client = new QueryClient();
    client.setQueryData(qk.notifications.list(), []);
    const run = { ...mockStore.state.generations[0]!, status: 'generating' as const };
    let tick: Parameters<typeof repos.generations.subscribe>[1] | undefined;
    const subscribe = jest
      .spyOn(repos.generations, 'subscribe')
      .mockImplementation((_id, onTick) => {
        tick = onTick;
        return () => undefined;
      });
    const stop = watchGeneration(client, run.id);

    tick?.(run);
    expect(client.getQueryState(qk.notifications.list())?.isInvalidated).toBe(false);
    tick?.({ ...run, status });
    expect(client.getQueryState(qk.notifications.list())?.isInvalidated).toBe(true);

    stop();
    client.clear();
    subscribe.mockRestore();
  });
});
