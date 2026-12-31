'use client';

import { useSearchParams } from 'next/navigation';

import { AssistantScreen } from './AssistantScreen';

/** `/assistant?resume=<id>` opens with that resume attached (`../assistantHref.ts`). */
export function AssistantRoute() {
  const params = useSearchParams();
  return <AssistantScreen resumeId={params.get('resume') ?? undefined} />;
}
