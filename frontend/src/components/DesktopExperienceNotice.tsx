import React, { useState } from 'react';
import { Monitor, X } from 'lucide-react';

const DISMISSED_KEY = 'veilborn:desktop-notice-v2-dismissed';

/** A non-blocking, session-only recommendation for compact game layouts. */
export function DesktopExperienceNotice({ showOnDesktop = false }: { showOnDesktop?: boolean }) {
  const [dismissed, setDismissed] = useState(() => {
    try { return sessionStorage.getItem(DISMISSED_KEY) === '1'; } catch { return false; }
  });
  if (dismissed) return null;
  const dismiss = () => {
    try { sessionStorage.setItem(DISMISSED_KEY, '1'); } catch { /* Still dismiss for this render session. */ }
    setDismissed(true);
  };
  return <aside aria-label="Desktop experience recommendation" className={`${showOnDesktop ? "" : "lg:hidden "}border-b border-amber-900/50 bg-[#1a100d] px-3 py-2.5 sm:px-6`}>
    <div className="mx-auto flex max-w-[1600px] items-start gap-3">
      <Monitor aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
      <p className="flex-1 text-xs leading-5 text-stone-200"><strong className="text-amber-200">Best experienced on desktop.</strong> For the full arena experience, we recommend playing on a larger screen.</p>
      <button type="button" onClick={dismiss} aria-label="Dismiss desktop experience recommendation" className="shrink-0 rounded-md p-1 text-stone-300 hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-300"><X aria-hidden="true" className="h-4 w-4" /></button>
    </div>
  </aside>;
}
