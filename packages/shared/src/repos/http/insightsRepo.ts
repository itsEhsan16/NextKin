import { careerInsightsSchema } from '../../schemas/insights';
import type { InsightsRepo } from '../types';
import type { HttpClient } from './client';

/** `InsightsRepo` over `/api/v1/me/insights`: every figure counted by the server, none sampled. */
export function createHttpInsightsRepo(http: HttpClient): InsightsRepo {
  return { get: async (range) => careerInsightsSchema.parse(await http.request(`/me/insights?range=${range}`)) };
}
