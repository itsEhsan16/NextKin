import Anthropic from '@anthropic-ai/sdk';

import { buildProviders } from '../../ai/build';
import { fromMessage, toLlmError, toParams } from '../../ai/providers/messages';
import type { LlmProvider } from '../../ai/types';
import type { Config } from '../../config';
import { guardedFetch } from '../../net/egress';
import type { BatchApi, BoardSorter, DirectSort, SortOutcome } from './aiSort';

/**
 * The two ways the board sort reaches the model (toreview §289). With a Claude key the day's jobs go
 * as one Message Batch, at half price, answered within 24 hours. Through OpenRouter, which has no
 * batch API, each job is one call at full price. Off unless BOARD_AI_SORT is set, and never on the
 * `recorded` or `fake` routes: tests drive the run with stand-ins.
 */

const BATCH_ENDPOINT = 'api.anthropic.com/v1/messages/batches';

export function createAnthropicBatchApi(apiKey: string, client = new Anthropic({ apiKey, maxRetries: 2, timeout: 60_000, fetch: guardedFetch })): BatchApi {
  return {
    async submit(items) {
      try {
        const batch = await client.messages.batches.create({ requests: items.map((item) => ({ custom_id: item.id, params: toParams(item.request) })) });
        return batch.id;
      } catch (error) {
        throw toLlmError(error);
      }
    },
    async status(batchId) {
      const batch = await client.messages.batches.retrieve(batchId);
      return batch.processing_status === 'ended' ? 'ended' : 'in_progress';
    },
    async results(batchId, requests) {
      const out: SortOutcome[] = [];
      for await (const row of await client.messages.batches.results(batchId)) {
        const request = requests.get(row.custom_id);
        if (row.result.type === 'succeeded' && request) {
          const response = fromMessage(row.result.message, request, BATCH_ENDPOINT);
          out.push({ id: row.custom_id, ok: true, data: response.data, usage: response.usage });
        } else {
          out.push({ id: row.custom_id, ok: false, error: row.result.type === 'errored' ? 'errored' : row.result.type });
        }
      }
      return out;
    },
  };
}

export function createDirectSort(provider: LlmProvider): DirectSort {
  return {
    async sort(item, signal) {
      try {
        const response = await provider.messages(item.request, signal);
        return { id: item.id, ok: true, data: response.data, usage: response.usage };
      } catch (error) {
        return { id: item.id, ok: false, error: toLlmError(error).message };
      }
    },
  };
}

/** The worker's sorter from configuration, or null where the AI sort is off. */
export function buildBoardSorter(config: Config): BoardSorter | null {
  if (!config.BOARD_AI_SORT) return null;
  if (config.LLM_ROUTE === 'claudeDirect' && config.ANTHROPIC_API_KEY) return { mode: 'batch', batch: createAnthropicBatchApi(config.ANTHROPIC_API_KEY) };
  if (config.LLM_ROUTE === 'openrouter' && config.OPENROUTER_API_KEY) {
    const provider = buildProviders(config).resolve('claude');
    return provider ? { mode: 'direct', direct: createDirectSort(provider) } : null;
  }
  return null;
}
