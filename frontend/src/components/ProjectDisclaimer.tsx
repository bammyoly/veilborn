import React from 'react';

/** Hackathon-required notice, displayed before the app on every route. */
export function ProjectDisclaimer() {
  return (
    <aside
      aria-label="Project disclaimer"
      className="border-b border-amber-800/60 bg-[#160d0a] px-4 py-2.5 text-center text-xs leading-relaxed text-amber-100 sm:text-sm"
    >
      This project is not audited, endorsed or operated by Zama. Use at your own risk.
    </aside>
  );
}
