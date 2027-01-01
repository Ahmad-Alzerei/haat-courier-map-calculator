'use client';

import { useEffect, useRef, useState } from 'react';

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

// Eases a displayed number from its previous value to the new one, so a
// changed result visibly rolls rather than snapping. `decimals` controls the
// rounding of the in-between frames; the final frame is always the exact target.
export function useCountUp(target, { duration = 650, decimals = 0 } = {}) {
  const [value, setValue] = useState(target ?? 0);
  const currentRef = useRef(target ?? 0);

  useEffect(() => {
    if (target == null) return undefined;
    if (prefersReducedMotion()) {
      currentRef.current = target;
      setValue(target);
      return undefined;
    }

    const from = currentRef.current;
    if (from === target) return undefined;

    const factor = 10 ** decimals;
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - progress) ** 3;
      const next = progress < 1 ? Math.round((from + (target - from) * eased) * factor) / factor : target;
      currentRef.current = next;
      setValue(next);
      if (progress < 1) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [target, duration, decimals]);

  return value;
}
