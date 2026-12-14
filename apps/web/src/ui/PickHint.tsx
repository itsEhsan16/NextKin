import { cn } from '@/lib/cn';

/** The drawing for each list page: Jobs' is the board's own (266:107); the rest follow it. */
const ART = {
  jobs: { src: '/illustrations/pick/jobs.svg', w: 296, h: 258 },
  applications: { src: '/illustrations/pick/applications.svg', w: 296, h: 258 },
  resumes: { src: '/illustrations/pick/resumes.svg', w: 296, h: 258 },
  documents: { src: '/illustrations/pick/documents.svg', w: 296, h: 258 },
} as const;

export type PickHintArt = keyof typeof ART;

export type PickHintProps = {
  art: PickHintArt;
  title: string;
  message: string;
  /** The handwritten line under the curved arrow, in Caveat. */
  note: string;
  className?: string;
};

/**
 * An empty detail card waiting for a pick, as the Jobs board draws it (322:2, frame 266:109,
 * owner 2026-12-15 "put it back"): the drawing, the heading, one line, and a curved arrow with a
 * handwritten note. Applications, Resumes and Documents use the same layout with their own
 * drawing.
 */
export function PickHint({ art, title, message, note, className }: PickHintProps) {
  const { src, w, h } = ART[art];
  return (
    <div
      className={cn(
        'flex animate-rise flex-col items-center justify-center px-6 py-10 text-center',
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- a fixed SVG; nothing for next/image to optimise */}
      <img
        src={src}
        alt=""
        aria-hidden
        width={w}
        height={h}
        draggable={false}
        decoding="async"
        className="h-auto w-56 select-none xl:w-64"
      />
      <h2 className="mt-8 text-h1 text-text-primary">{title}</h2>
      <p className="mt-2 max-w-sm text-body-l text-text-secondary">{message}</p>
      <div aria-hidden className="mt-3 flex items-start gap-1 pl-16">
        {/* eslint-disable-next-line @next/next/no-img-element -- a fixed SVG */}
        <img
          src="/illustrations/pick/arrow.svg"
          alt=""
          width={40}
          height={64}
          draggable={false}
          className="h-12 w-auto select-none"
        />
        <p className="mt-8 max-w-40 text-left font-caveat text-h2 text-text-caveat">{note}</p>
      </div>
    </div>
  );
}
