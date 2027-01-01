'use client';

import { useSearchParams } from 'next/navigation';

import type { NewSetQuery } from '../interviewLibrary';
import { NewInterviewSetScreen } from './NewInterviewSetScreen';

const KEYS = ['resumeId', 'jobId', 'role', 'run'] as const;

/** The address's query, read in the browser so the page stays static, as the create flows do. */
export function NewInterviewSetRoute() {
  const params = useSearchParams();
  const query: NewSetQuery = {};
  for (const key of KEYS) {
    const value = params.get(key);
    if (value) query[key] = value;
  }
  // A different start is a different form.
  return (
    <NewInterviewSetScreen key={`${query.resumeId}:${query.jobId}:${query.role}`} {...query} />
  );
}
