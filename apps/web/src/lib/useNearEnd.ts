'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Calls `onNear` when the marker it returns a ref for comes into view: the end of a list, to load
 * the next page (toreview §316). The marker reaches up from the list's end, so its height is how
 * early that happens. `length` is the list's: a new page that still leaves the end in view asks
 * for the one after it.
 */
export function useNearEnd(enabled: boolean, length: number, onNear: () => void) {
  const [marker, setMarker] = useState<HTMLElement | null>(null);
  const latest = useRef(onNear);
  useEffect(() => {
    latest.current = onNear;
  });

  useEffect(() => {
    if (!marker || !enabled) return undefined;
    // Observing reports the marker's state straight away, then every change.
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) latest.current();
    });
    observer.observe(marker);
    return () => observer.disconnect();
  }, [marker, enabled, length]);

  return useCallback((node: HTMLElement | null) => setMarker(node), []);
}
