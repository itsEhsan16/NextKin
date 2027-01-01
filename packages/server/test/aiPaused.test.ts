import { describe, expect, it } from 'vitest';

import { createFakeProvider } from '../src/ai/providers/fake';
import { createAiGateway, type ProviderRegistry } from '../src/ai/gateway';
import type { AiSettings } from '../src/ai/routing';
import { createMemoryTrace } from '../src/ai/trace';
import { AI_PAUSED_MESSAGE, createStaticFlags } from '../src/flags/flags';
import { createLogger } from '../src/observability/logger';
import { failureOf } from '../src/pipeline/runner';

/** The emergency AI switch at the gateway (audit M30): while it is off, no call reaches a provider. */
describe('AI switched off', () => {
  const setup = (paused: () => boolean) => {
    let calls = 0;
    const provider = createFakeProvider({ script: () => ((calls += 1), { text: 'ok', stopReason: 'end_turn' }) });
    const settings: AiSettings = {
      routeFor: async () => [{ provider: 'claude', model: 'claude-sonnet', maxTokens: 100, inputBudgetTokens: 1000, temperature: 0 }],
      prices: async () => ({ version: 1, models: {} }),
      paused: async () => paused(),
    };
    const providers: ProviderRegistry = { resolve: () => provider, isDeveloperKey: () => false };
    const availability: boolean[] = [];
    const gw = createAiGateway({ settings, providers, trace: createMemoryTrace(), log: createLogger('silent', 'test'), developer: 'dev', dailyCapUsd: 2, retryDelayMs: () => 0, onAvailability: (ok) => availability.push(ok) });
    return { gw, calls: () => calls, availability };
  };
  const call = { stage: 's', system: [{ text: 'Be brief.' }], input: {}, context: { userId: 'u1' } };

  it('refuses before any provider is called, with a message people can read, and recovers', async () => {
    let off = true;
    const { gw, calls, availability } = setup(() => off);
    const error = await gw.generate(call).catch((e: unknown) => e);
    expect(error).toMatchObject({ failure: 'paused', retryable: false, message: AI_PAUSED_MESSAGE });
    await expect(gw.stream(call, () => {})).rejects.toMatchObject({ failure: 'paused' });
    expect(calls()).toBe(0);
    expect(availability).toEqual([false, false]);
    expect(failureOf(error, false)).toEqual(['paused', AI_PAUSED_MESSAGE]);

    off = false;
    expect((await gw.generate(call)).text).toBe('ok');
    expect(calls()).toBe(1);
  });

  it('is on unless the setting says otherwise', async () => {
    expect(await createStaticFlags().isEnabled('ai')).toBe(true);
  });
});
