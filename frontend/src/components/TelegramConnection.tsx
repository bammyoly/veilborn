import React from 'react';

type Props = {phase:'checking'|'verify'|'linked'|'unlinked'|'pending'|'error'; username:string|null; url:string; notice:string; busy:boolean; connect:()=>void; disconnect:()=>void; retry:()=>void};
export function TelegramConnection({phase,username,url,notice,busy,connect,disconnect,retry}:Props) {
  return <div className="rounded-xl border border-cyan-700/50 bg-cyan-950/20 p-4 text-sm text-stone-200">
    <div className="flex flex-wrap items-center justify-between gap-2"><div className="font-bold text-cyan-200">Telegram lobby alerts</div>
      <span role="status" className={`rounded-full border px-2.5 py-1 text-[10px] font-black uppercase tracking-wider ${phase==='linked'?'border-emerald-500/60 bg-emerald-950/40 text-emerald-200':'border-stone-600 bg-black/50 text-stone-300'}`}>
        {phase==='linked'?'Connected':phase==='checking'?'Checking…':phase==='pending'?'Waiting for Telegram':phase==='verify'?'Verification required':phase==='error'?'Status unavailable':'Not connected'}
      </span>
    </div>
    <p className="mt-1 text-xs text-stone-400">Linked accounts receive new player-lobby alerts and updates for their own lobby. Bot lobbies are excluded.</p>
    {phase==='linked' && <p className="mt-2 text-xs text-emerald-200">{username ? `Connected as @${username}` : 'Telegram connected · username not available'} <span className="text-stone-400">· alerts require the backend watcher</span></p>}
    {phase==='verify' && <p className="mt-2 text-xs text-stone-300">Sign a wallet message once in this tab to verify an existing connection or connect Telegram.</p>}
    {notice && <p role="status" className="mt-2 text-xs text-stone-300">{notice}</p>}
    {phase==='pending' && url && <a href={url} target="_blank" rel="noreferrer" className="mt-2 block text-xs text-cyan-300 underline">Open private Telegram link (expires in 10 minutes)</a>}
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={busy || phase==='linked' || phase==='checking'} onClick={connect} className="rounded-lg border border-cyan-500 px-3 py-2 text-xs font-bold disabled:opacity-40">{phase==='verify'?'Verify or connect Telegram':phase==='pending'?'Get a new link':'Connect Telegram'}</button>
      {phase==='linked' && <button type="button" disabled={busy} onClick={disconnect} className="rounded-lg border border-red-500/70 bg-red-950/40 px-3 py-2 text-xs font-bold text-red-100 disabled:opacity-40">Disconnect Telegram</button>}
      {phase==='error' && <button type="button" disabled={busy} onClick={retry} className="rounded-lg border border-stone-600 px-3 py-2 text-xs disabled:opacity-40">Retry status</button>}
    </div>
  </div>;
}
