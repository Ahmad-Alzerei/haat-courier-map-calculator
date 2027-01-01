'use client';

import { useEffect } from 'react';
import { prefersReducedMotion } from './useCountUp';

// Site-wide pointer effects, delegated from one set of document listeners so
// no page component has to wire anything up:
//  - spotlight: cards get --mx/--my so a soft glow follows the cursor
//  - tilt: home choice cards lean towards the cursor in 3D (--rx/--ry)
//  - ripple: buttons and cards emit an expanding ring from the press point
const SPOTLIGHT_SELECTOR = '.card, .choice-card, .result-card';
const TILT_SELECTOR = '.choice-card';
const RIPPLE_SELECTOR =
  '.calculate-btn, .choice-card, .reset-btn, .copy-btn, .mode-tab, .pin-btn, .release-btn, .check-card, .road-option, .short-choice';
const MAX_TILT_DEG = 5;

export default function MotionLayer() {
  useEffect(() => {
    if (prefersReducedMotion()) return undefined;
    const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    let tilted = null;

    function resetTilt() {
      if (!tilted) return;
      tilted.style.removeProperty('--rx');
      tilted.style.removeProperty('--ry');
      tilted = null;
    }

    function onMove(e) {
      const spot = e.target.closest?.(SPOTLIGHT_SELECTOR);
      if (spot) {
        const r = spot.getBoundingClientRect();
        spot.style.setProperty('--mx', `${e.clientX - r.left}px`);
        spot.style.setProperty('--my', `${e.clientY - r.top}px`);
      }

      const tilt = e.target.closest?.(TILT_SELECTOR);
      if (tilt !== tilted) resetTilt();
      if (tilt) {
        const r = tilt.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        tilt.style.setProperty('--rx', `${(-py * MAX_TILT_DEG).toFixed(2)}deg`);
        tilt.style.setProperty('--ry', `${(px * MAX_TILT_DEG).toFixed(2)}deg`);
        tilted = tilt;
      }
    }

    function onDown(e) {
      const host = e.target.closest?.(RIPPLE_SELECTOR);
      if (!host || host.disabled) return;
      const r = host.getBoundingClientRect();
      const size = Math.max(r.width, r.height) * 2.2;
      const ripple = document.createElement('span');
      ripple.className = 'click-ripple';
      ripple.style.width = ripple.style.height = `${size}px`;
      ripple.style.left = `${e.clientX - r.left - size / 2}px`;
      ripple.style.top = `${e.clientY - r.top - size / 2}px`;
      host.appendChild(ripple);
      ripple.addEventListener('animationend', () => ripple.remove(), { once: true });
    }

    if (finePointer) {
      document.addEventListener('pointermove', onMove, { passive: true });
      document.addEventListener('pointerleave', resetTilt);
    }
    document.addEventListener('pointerdown', onDown, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', resetTilt);
      document.removeEventListener('pointerdown', onDown);
    };
  }, []);

  return null;
}
