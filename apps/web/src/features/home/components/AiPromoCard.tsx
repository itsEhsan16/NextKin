import Link from 'next/link';

import { Card } from '@/ui/Card';
import { AiSparkIcon } from '@/ui/icons';

/**
 * "Improve your chances with AI" (286:640), at the compact density.
 *
 * The board centres a text column against the robot, which sits flush to the card's bottom-right
 * — anchored to the bottom here, so it stays flush whatever height the row settles at. The
 * button is an outlined pill whose border is a moving brand gradient, with the three-star cluster
 * the board draws inside it.
 */
export function AiPromoCard() {
  return (
    <Card
      tone="brand"
      className="relative flex min-h-[200px] flex-1 flex-col justify-center overflow-hidden p-6"
    >
      <div className="relative max-w-[320px]">
        <h2 className="text-h2 text-text-primary">Improve your chances with AI</h2>
        <p className="mt-2 text-body-m text-text-secondary">
          Get AI-powered suggestions to enhance your resume, prepare for interviews, and land more
          offers.
        </p>
        {/* A gradient that travels round the border (owner, 2026-12-02): the drop zone's turning
            ring (`gradient-ring` + `animate-ring-flow`) behind a 2px gap, the white pill on top.
            Reduced motion leaves it a still gradient (the global rule). */}
        <Link
          href="/assistant"
          className="group relative isolate mt-5 inline-flex rounded-full p-0.5 transition-transform duration-press ease-standard active:scale-[0.98] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring"
        >
          <span
            aria-hidden
            className="gradient-ring animate-ring-flow absolute inset-0 z-behind rounded-full"
          />
          {/* One filled button per view (HM-09): the top bar's Build Resume is the filled one. */}
          <span className="flex h-control-lg items-center gap-2 rounded-full bg-surface-card pl-4 pr-5 text-body-l font-semibold text-text-brand transition-colors duration-press ease-standard group-hover:bg-surface-brand">
            <AiSparkIcon aria-hidden className="h-5 w-[19px]" />
            Ask AI Assistant
          </span>
        </Link>
      </div>

      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG art, no optimisation to do */}
      <img
        src="/illustrations/v2/ai-assistant.webp"
        alt=""
        aria-hidden
        className="pointer-events-none absolute bottom-3 right-6 h-[150px] w-auto object-contain max-lg:hidden"
      />
    </Card>
  );
}
