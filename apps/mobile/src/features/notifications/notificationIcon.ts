import { GENERATION_KIND_LABEL, type GenerationKind, type Notification } from '@/data/models';
import type { ColorToken } from '@/theme';
import { dataGlyph, type LineIconName } from '@/ui/Icon';

export type NotificationIcon = { icon: LineIconName; color: ColorToken };

/** What each finished run is, drawn as the thing it made (owner, 2026-12-11). */
const RUN_ICON: Record<GenerationKind, LineIconName> = {
  resume: 'File06',
  zero_resume: 'File06',
  cover_letter: 'Mail01',
  interview: 'MessageChatSquare',
  ats_check: 'BarChart07',
};

/** Longest label first, so "Zero Resume Mode" is not read as "Resume". */
const RUN_LABELS = (Object.entries(GENERATION_KIND_LABEL) as [GenerationKind, string][]).sort(
  (a, b) => b[1].length - a[1].length,
);

/**
 * The run a "… is ready" / "… didn't finish" card is about. The server names the kind only in the
 * headline ("**Zero Resume Mode** is ready"), so it is read back from there.
 */
function runKindOf(body: string): GenerationKind | undefined {
  const plain = body.replace(/\*\*/g, '');
  return RUN_LABELS.find(([, label]) => plain.startsWith(label))?.[0];
}

/**
 * The icon a notification card leads with: one per kind of news, so the feed can be scanned —
 * a resume, a letter, interview questions, a score, a job, a deadline, an application, a bill —
 * instead of the same green tick on every finished run (owner, 2026-12-11). Drawn bare, without
 * a tinted tile; the colour is the glyph's own. A company monogram is not an icon and is drawn
 * by the caller.
 */
export function notificationIcon(notification: Notification): NotificationIcon {
  const { category, visual } = notification;
  const failed = visual.kind === 'glyph' && visual.icon === 'exclamation-triangle';
  if (failed) return { icon: 'AlertTriangle', color: 'glyphWarm' };

  switch (category) {
    case 'ai': {
      const kind = runKindOf(notification.body);
      if (kind) return { icon: RUN_ICON[kind], color: 'brand' };
      break;
    }
    case 'matches':
      return { icon: 'Briefcase01', color: 'brand' };
    case 'closing':
      return { icon: 'Clock', color: 'glyphWarm' };
    case 'applications':
      return { icon: 'Send01', color: 'brand' };
    case 'billing':
      return { icon: 'CreditCard01', color: 'brand' };
  }
  return { icon: visual.kind === 'glyph' ? dataGlyph(visual.icon) : 'Bell01', color: 'brand' };
}
