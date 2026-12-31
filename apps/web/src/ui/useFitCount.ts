'use client';

import { useLayoutEffect, useRef, useState } from 'react';

/**
 * How many of a row's `data-fit` children fit on one line, for a row that moves the rest somewhere
 * else (the Jobs filters, toreview §315). Children marked `data-fit-always` stay and take their
 * room first, with `reserve` px kept free for something that comes and goes, so the row doesn't
 * rearrange when it does.
 *
 * `null` until measured, which is before the first paint in the browser. A child's width is
 * remembered once it leaves the row, so it can come back when there is room again.
 */
export function useFitCount(total: number, reserve = 0) {
  const row = useRef<HTMLDivElement>(null);
  const widths = useRef<number[]>([]);
  const [count, setCount] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    const measure = () => {
      el.querySelectorAll<HTMLElement>('[data-fit]').forEach((child) => {
        widths.current[Number(child.dataset.fit)] = child.offsetWidth;
      });
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
      let left = el.clientWidth - reserve;
      el.querySelectorAll<HTMLElement>('[data-fit-always]').forEach((child) => {
        left -= child.offsetWidth;
      });
      let fits = 0;
      while (fits < total) {
        left -= (widths.current[fits] ?? 0) + gap;
        // No layout at all (a test, a hidden page): show everything.
        if (left < 0 && el.clientWidth > 0) break;
        fits += 1;
      }
      setCount(fits);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    // The labels too: they change width when the font arrives.
    el.querySelectorAll('[data-fit], [data-fit-always]').forEach((child) =>
      observer.observe(child),
    );
    return () => observer.disconnect();
  }, [total, reserve]);

  return [row, count] as const;
}
