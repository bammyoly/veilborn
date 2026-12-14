import React from 'react';

type Props = { host: string; handle?: string | null; isBot: boolean; isMine?: boolean; compact?: boolean };

/** Lobby ownership is public; this component never receives fighter data. */
export function LobbyHostIdentity({host, handle, isBot, isMine = false, compact = false}: Props) {
  const shortened = host ? `${host.slice(0, 6)}…${host.slice(-4)}` : 'Unknown wallet';
  const name = handle?.trim() || '';
  const hasName = !!name && name.toLowerCase() !== host.toLowerCase() && name.toLowerCase() !== shortened.toLowerCase();
  return <div className={`min-w-0 ${compact ? '' : 'rounded-xl border border-stone-700 bg-black/55 px-3 py-2.5'}`}>
    <div className="flex flex-wrap items-center gap-2">
      <span className={`rounded-md border px-2 py-0.5 text-[9px] font-black uppercase tracking-wider ${isBot ? 'border-amber-600/70 bg-amber-950/40 text-amber-200' : 'border-emerald-700/70 bg-emerald-950/30 text-emerald-200'}`}>{isBot ? 'Veilborn Bot' : 'Player lobby'}</span>
      {isMine && !isBot && <span className="text-[10px] font-bold text-stone-400">Your lobby</span>}
    </div>
    {!isBot && <div className="mt-1 min-w-0">
      {hasName && <p className="truncate text-sm font-black text-white" title={name}>{name}</p>}
      <p className="truncate font-mono text-xs text-stone-400" title={host}>{shortened}</p>
    </div>}
    {isBot && !compact && <p className="mt-1 text-xs text-stone-400">Preset arena opponent</p>}
  </div>;
}
