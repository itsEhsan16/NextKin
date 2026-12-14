import {
  GENERATION_KIND_LABEL,
  type GenerationKind,
  type Notification,
} from '@nextkin/shared/models';
import type { ComponentType, SVGProps } from 'react';

import {
  AlertTriangle,
  BarChart07,
  Bell01,
  Briefcase01,
  Check,
  CheckCircle,
  Clock,
  CreditCard02,
  File06,
  InfoCircle,
  Mail01,
  MessageChatSquare,
  Plus,
  Send01,
  Star01,
} from '@/ui/lineIcons';

type Glyph = ComponentType<SVGProps<SVGSVGElement>>;

/** The glyph a card leads with, and its colour class. */
export type NotificationIcon = { Icon: Glyph; tone: string };

const BRAND = 'text-text-brand';
const WARM = 'text-feedback-warning-icon';

/** What each finished run is, drawn as the thing it made: the phone's own choice. */
const RUN_ICON: Record<GenerationKind, Glyph> = {
  resume: File06,
  zero_resume: File06,
  cover_letter: Mail01,
  interview: MessageChatSquare,
  ats_check: BarChart07,
};

/**
 * The glyph the feed names (FontAwesome 5 names, the API's vocabulary), translated as the phone's
 * `dataGlyph` does; an unknown name draws the neutral info glyph.
 */
const DATA_GLYPH: Record<string, Glyph> = {
  'chart-bar': BarChart07,
  clock: Clock,
  'credit-card': CreditCard02,
  envelope: Mail01,
  'file-alt': File06,
  plus: Plus,
  bell: Bell01,
  briefcase: Briefcase01,
  check: Check,
  'check-circle': CheckCircle,
  'exclamation-triangle': AlertTriangle,
  star: Star01,
};

/** Longest label first, so "Zero Resume Mode" is not read as "Resume". */
const RUN_LABELS = (Object.entries(GENERATION_KIND_LABEL) as [GenerationKind, string][]).sort(
  (a, b) => b[1].length - a[1].length,
);

/** The run a "… is ready" / "… didn't finish" card is about, read back from its headline. */
function runKindOf(body: string): GenerationKind | undefined {
  const plain = body.replace(/\*\*/g, '');
  return RUN_LABELS.find(([, label]) => plain.startsWith(label))?.[0];
}

/**
 * The icon a notification leads with, the same one the phone draws
 * (`apps/mobile/src/features/notifications/notificationIcon.ts`, owner 2026-12-13: "similar like
 * the mobile"): a resume, a letter, interview questions, a score, a job, a deadline, an
 * application, a bill, and a warning for a run that didn't finish. Drawn bare, without a tile.
 */
export function notificationIcon(notification: Notification): NotificationIcon {
  const { category, visual } = notification;
  if (visual.kind === 'glyph' && visual.icon === 'exclamation-triangle') {
    return { Icon: AlertTriangle, tone: WARM };
  }
  switch (category) {
    case 'ai': {
      const kind = runKindOf(notification.body);
      if (kind) return { Icon: RUN_ICON[kind], tone: BRAND };
      break;
    }
    case 'matches':
      return { Icon: Briefcase01, tone: BRAND };
    case 'closing':
      return { Icon: Clock, tone: WARM };
    case 'applications':
      return { Icon: Send01, tone: BRAND };
    case 'billing':
      return { Icon: CreditCard02, tone: BRAND };
  }
  return {
    Icon: visual.kind === 'glyph' ? (DATA_GLYPH[visual.icon] ?? InfoCircle) : Bell01,
    tone: BRAND,
  };
}
