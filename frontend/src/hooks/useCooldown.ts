'use client';

import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';

/**
 * A ticking countdown for the manual-sync cooldown. Tracks the end time rather
 * than counting ticks, so it stays correct if the tab was in the background.
 */
export function useCooldown() {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (endsAt === null) return;
    const update = () => {
      const left = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) setEndsAt(null);
    };
    update();
    const timer = setInterval(update, 1000);
    return () => clearInterval(timer);
  }, [endsAt]);

  const start = useCallback((seconds: number) => {
    if (!seconds || seconds <= 0) { setEndsAt(null); setRemaining(0); return; }
    setEndsAt(Date.now() + seconds * 1000);
  }, []);

  return { remaining, active: remaining > 0, start };
}

/** Seconds left from a sync endpoint's 429 response, or null if it isn't one. */
export function cooldownSecondsFromError(err: unknown): number | null {
  if (axios.isAxiosError(err) && err.response?.status === 429) {
    const n = Number((err.response.data as any)?.remainingSeconds);
    return Number.isFinite(n) && n > 0 ? n : 30;
  }
  return null;
}
