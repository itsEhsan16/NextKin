import type { Route } from 'next';

import { ComingSoon, type ComingSoonProps } from '@/ui/ComingSoon';
import { LogoMarkIllustration } from '@/ui/illustrations';

/** The destinations the app links to that aren't built yet. */
export type ComingSoonPage = 'upgrade';

/** Each placeholder's copy in one place: what is true today, in the reader's terms. */
const PAGES: Record<ComingSoonPage, ComingSoonProps> = {
  upgrade: {
    title: 'NextKin Pro',
    description:
      'You can’t buy Pro yet. Everything on the Free plan keeps working, and your limits reset each month.',
    art: <LogoMarkIllustration className="h-16 w-auto" />,
    alternative: { label: 'See your plan and usage', href: '/settings?tab=billing' as Route },
  },
};

/** The placeholder for one not-yet-built destination. */
export function ComingSoonScreen({ page }: { page: ComingSoonPage }) {
  return <ComingSoon {...PAGES[page]} />;
}
