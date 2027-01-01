import {
  setForApplication,
  type ApplicationWithJob,
  type InterviewSet,
} from '@nextkin/shared/models';
import type { Route } from 'next';

/** Interview Prep's rules and links (V2 §7.15), the phone's `InterviewListScreen` and its models. */

export const INTERVIEW_HREF = '/interview' as Route;
export const interviewSetHref = (id: string) => `/interview/${encodeURIComponent(id)}` as Route;

export type NewSetQuery = { resumeId?: string; jobId?: string; role?: string; run?: string };
/** `/interview/new`, filled in from where it was opened; `run` reopens a started run. */
export function newSetHref(query: NewSetQuery = {}): Route {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) if (value) params.set(key, value);
  const search = params.toString();
  return `/interview/new${search ? `?${search}` : ''}` as Route;
}

/** Sets with a newer one for the same resume or role. `sets` is newest first, as the server lists them. */
export function earlierSets(sets: readonly InterviewSet[]): ReadonlySet<string> {
  const targets = new Set<string>();
  const earlier = new Set<string>();
  for (const set of sets) {
    const target = set.resumeId ?? `standalone:${set.roleTitle ?? ''}`;
    if (targets.has(target)) earlier.add(set.id);
    else targets.add(target);
  }
  return earlier;
}

/** The interview each set would be practised for, by set id: the soonest still to come. */
export function interviewTimes(
  sets: readonly InterviewSet[],
  rows: readonly Pick<ApplicationWithJob, 'application'>[],
  now: Date = new Date(),
): ReadonlyMap<string, string> {
  const times = new Map<string, string>();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const { application } of rows) {
    const at = application.interviewAt;
    if (application.status !== 'interview' || !at || Date.parse(at) < startOfToday) continue;
    const set = setForApplication(sets, application);
    if (!set) continue;
    const known = times.get(set.id);
    if (!known || Date.parse(at) < Date.parse(known)) times.set(set.id, at);
  }
  return times;
}
