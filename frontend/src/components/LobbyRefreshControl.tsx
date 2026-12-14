import React from 'react';
import {RefreshCw} from 'lucide-react';

type Props = { refreshing: boolean; status: string; onRefresh: () => void };
export function LobbyRefreshControl({refreshing, status, onRefresh}: Props) {
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={onRefresh} disabled={refreshing} className="inline-flex items-center gap-2 rounded-xl border border-amber-600/70 bg-black/70 px-3 py-2 text-xs font-bold text-amber-100 hover:border-amber-300 disabled:opacity-50">
      <RefreshCw aria-hidden="true" className={`h-4 w-4 ${refreshing ? 'motion-safe:animate-spin' : ''}`}/>{refreshing ? 'Refreshing…' : 'Refresh lobby'}
    </button>
    <span role="status" aria-live="polite" className="text-xs text-stone-400">{status || 'Auto-updates about every 12 seconds while open.'}</span>
  </div>;
}
