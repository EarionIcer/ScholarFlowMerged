'use client';

import { Clock } from 'lucide-react';

/**
 * Large, high-contrast "Sync available in N s" countdown shown next to a sync
 * button while the 30-second manual-sync cooldown is active.
 */
export default function CooldownNotice({ seconds, className = '' }: { seconds: number; className?: string }) {
  if (seconds <= 0) return null;
  return (
    <div
      role="timer"
      aria-label={`Sync available in ${seconds} seconds`}
      className={`inline-flex items-center gap-2 rounded-lg border-2 border-amber-400 bg-amber-100 px-3 py-1.5 text-base font-semibold text-amber-950 ${className}`}
    >
      <Clock className="h-5 w-5 flex-shrink-0 text-amber-700" />
      <span>Sync available in {seconds} s</span>
    </div>
  );
}
