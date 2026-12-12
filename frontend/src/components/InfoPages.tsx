import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookOpen, Shield, Swords, X } from 'lucide-react';
import { FIGHTER_ROSTER, getContractsForChain, type FighterArchetype } from '../contracts';
import { FIGHTER_STORIES } from '../contracts/fighterStories';

const pages = [
  { href: '/guide', icon: BookOpen, eyebrow: 'Start your journey', title: 'HOW TO PLAY', text: 'Summon, build a squad and enter the arena.' },
  { href: '/combatants', icon: Swords, eyebrow: 'Meet the warriors', title: 'THE COMBATANTS', text: 'Explore the ten fighters and their stories.' },
  { href: '/protocol', icon: Shield, eyebrow: 'Behind the veil', title: 'THE PROTOCOL', text: 'Discover how encrypted on-chain play works.' },
];

export function InfoCards() {
  return <section className="mx-auto max-w-7xl w-full px-6 py-14">
    <p className="text-xs font-black tracking-[.25em] text-amber-400 uppercase mb-4">Explore the world</p>
    <div className="grid gap-4 md:grid-cols-3">{pages.map(({ href, icon: Icon, eyebrow, title, text }) =>
      <a key={href} href={href} className="group flex flex-col rounded-2xl border border-amber-900/60 bg-gradient-to-br from-[#1a0d12] to-[#08070b] p-6 hover:border-amber-400 transition">
        <Icon className="h-7 w-7 text-amber-400"/><p className="mt-5 text-[10px] font-black tracking-[.22em] uppercase text-red-400">{eyebrow}</p>
        <h2 className="font-veil text-xl font-black text-white mt-1">{title}</h2><p className="text-sm text-stone-400 mt-2 flex-1">{text}</p>
        <span className="mt-5 text-xs font-bold uppercase text-amber-300 flex items-center gap-2">Explore <ArrowRight className="h-4 w-4 group-hover:translate-x-1 transition"/></span>
      </a>)}</div>
  </section>;
}

const panel = 'rounded-2xl border border-stone-800 bg-stone-950/80 p-5 space-y-2';
const heading = 'font-veil text-lg font-black text-amber-300';
const copy = 'text-sm text-stone-300 leading-relaxed';
function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className={panel}><h2 className={heading}>{title}</h2><div className={copy}>{children}</div></section>;
}

function Guide() {
  return <>
    <div className="mt-6 rounded-xl border border-amber-700/50 bg-amber-950/20 p-4 text-sm text-amber-100">VEILBORN is an experimental Sepolia testnet game. You need Sepolia ETH for gas; cSHARD is a test token with no guaranteed value.</div>
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <Panel title="01 · PREPARE YOUR WALLET"><p>Connect an Ethereum wallet on Sepolia and obtain test ETH. Claim the 500 cSHARD starter grant once per wallet from the Shard Sanctum faucet, then unmask your balance. Separate wallets can each claim.</p></Panel>
      <Panel title="02 · SUMMON"><p>Start a 100 cSHARD summon and verify the payment proof. Once three fighters are minted, reveal them one by one. Resume or cancel a pending request if proof or wallet confirmation is interrupted.</p></Panel>
      <Panel title="03 · FORM A SQUAD"><p>Choose three fighters in Barracks and optionally save presets. Drag fighters into slots or select a slot and tap a fighter for a fight or Shadow Quest. A fighter can belong to multiple saved squads; unavailable fighters cannot be used.</p></Panel>
      <Panel title="04 · FIGHT & VERIFY"><p>In the Veil Fight Lobby, choose a challenger and confirm the 3v3 fight. Each player stakes 100 cSHARD, plus gas. The encrypted result drives confidential pot transfers; verify the public result proof to record eligible battle XP.</p></Panel>
      <Panel title="05 · FUSE TWINS"><p>Fuse matching combatant names and rarities for 75 cSHARD. Each new stat is the base stat plus one quarter of the donor stat, rounded down and capped at 4,095. Rarity is unchanged; the badge counts contributing originals. The originals burn only on verified success.</p><p className="mt-2">The app attempts proof retrieval after reservation. If fighters show IN FORGE, resume verification or cancel the pending request for an escrow refund.</p></Panel>
      <Panel title="06 · EXPLORE SHADOW QUESTS"><p>Select a squad for a timed quest, then reveal and submit its result proof. Quest progression and rewards depend on the on-chain result. Fighters on a quest cannot be used in incompatible actions.</p></Panel>
    </div>
    <section className="mt-6 rounded-2xl border border-cyan-800/60 bg-cyan-950/15 p-5 sm:p-6 space-y-3" aria-labelledby="verify-fight-title">
      <h2 id="verify-fight-title" className={heading}>VERIFY EVERY FIGHT ON-CHAIN</h2>
      <p className={copy}>Every recorded Veil Lobby fight and Shadow Raid has an encrypted result and a fight ID. Tournament matches use their lobby fight ID. After a fight, choose <strong>Decrypt &amp; verify result</strong> to request the public result and its decryption proof, then approve the separate Sepolia verification transaction in your wallet. Gas is required.</p>
      <p className={copy}>The contract checks the proof before recording the public outcome and eligible battle XP. Fighter stats stay encrypted. If you close the result screen or the proof is delayed, open <strong>Find a Fight</strong> in Veil Fight Lobby, search the fight ID and retry verification. A fight ID is different from a lobby or tournament ID.</p>
      <p className="text-xs text-amber-200">Verification is not automatic: wallet, network or proof-service interruptions may delay it. Lobby pot transfers are computed during the fight, before this separate proof transaction. Tournament matches must be verified before they can advance.</p>
    </section>
    <section className="mt-6 rounded-2xl border border-amber-700/50 bg-gradient-to-br from-red-950/30 to-black p-5 sm:p-6 space-y-4">
      <div><p className="text-[10px] font-black tracking-widest uppercase text-red-400">Host · compete · claim</p><h2 className={heading}>07 · TOURNAMENTS & PRIZES</h2></div>
      <p className={copy}>Open the separate <strong className="text-amber-200">Tournaments</strong> page for four- or eight-player single-elimination events. Joining is free; each tournament fight still requires the normal 100 cSHARD stake per player and gas.</p>
      <ol className="list-decimal pl-5 space-y-2 text-sm text-stone-300 leading-relaxed">
        <li><strong className="text-white">Host:</strong> choose a name, prize, participant count and separate registration and battle deadlines, approve access if needed, fund it and verify the funding proof. The host may also enter.</li>
        <li><strong className="text-white">Join:</strong> select an ordered three-fighter squad in Barracks, commit it, back up your private reveal secret, and reveal the squad IDs when ready. Use that same ordered squad in every round.</li>
        <li><strong className="text-white">Play:</strong> coordinate an open lobby with the bracket opponent, fight, verify the result and advance the match using its battle ID. Open lobbies can be accepted by someone else first.</li>
        <li><strong className="text-white">Claim or refund:</strong> the assigned winner or host refund requires a transfer and separate proof confirmation. Anyone may help complete those steps.</li>
      </ol>
      <p className={copy}>Registration closes at the registration deadline; a complete bracket then proceeds until the battle deadline. Matches must be verified and advanced before the battle deadline. Incomplete or expired events can be cancelled with an eligible host refund; completed fight stakes are separate. Countdown uses your device time while the contract enforces on-chain timestamps.</p>
      <p className="text-xs text-amber-200">Tournament fighters are not locked across rounds. Do not forge or otherwise make a committed fighter unavailable. Do not rely on old testnet events being available in this fresh arena.</p>
    </section>
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <Panel title="CONTROLS & PRESENTATION"><p>Quest and fight squad pickers open when requested. Scenes are skippable, muted and respect reduced-motion settings. Use the speaker control to opt into sound; background music requires a supplied audio file.</p></Panel>
      <Panel title="KNOW THE RULES"><p>Character abilities are story flavor; combat uses shared encrypted stat, realm and speed rules. Wallets and other metadata remain public. For a breakdown, see <a className="font-bold text-amber-300 underline" href="/protocol">The Protocol</a>.</p></Panel>
    </div>
  </>;
}

function Combatants() {
  const [selected, setSelected] = useState<FighterArchetype | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!selected) return;
    const dialog = dialogRef.current;
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const close = dialog?.querySelector<HTMLButtonElement>('[data-close-story]');
    close?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setSelected(null); return; }
      if (event.key !== 'Tab' || !dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), a[href], input:not([disabled]), [tabindex]:not([tabindex="-1"])'));
      if (!controls.length) { event.preventDefault(); dialog.focus(); return; }
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = oldOverflow; triggerRef.current?.focus(); };
  }, [selected]);
  const history = selected ? FIGHTER_STORIES[selected.id] : null;
  return <><p className="text-xs text-amber-300 mt-6">The clans, stories and abilities below are character lore, not separate on-chain combat effects. All fighters use the shared combat rules.</p>
    <p className="mt-2 text-sm text-stone-400">Select a combatant to uncover their story.</p>
    <div className="mt-5 grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">{FIGHTER_ROSTER.map(f => <article key={f.id} className="overflow-hidden rounded-2xl border border-stone-800 bg-stone-950">
      <button type="button" aria-haspopup="dialog" aria-label={`Read ${f.name}'s story`} onClick={event => { triggerRef.current = event.currentTarget; setSelected(f); }} className="group block h-full w-full text-left transition hover:bg-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-4px] focus-visible:outline-amber-300">
        <img src={f.image} alt="" loading="lazy" className="w-full aspect-[4/3] object-cover object-top"/>
        <span className="block p-4"><span className="block text-[10px] font-black uppercase tracking-widest text-red-400">{f.realm} · {f.title}</span><span className="font-veil block text-xl font-black text-white mt-1">{f.name}</span><span className="mt-2 block text-xs text-stone-400">{FIGHTER_STORIES[f.id].clan}</span><span className="mt-4 flex items-center gap-2 text-xs font-black uppercase tracking-wider text-amber-300">Read story <ArrowRight className="h-4 w-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1" aria-hidden="true"/></span></span>
      </button>
    </article>)}</div>
    {selected && history && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3 backdrop-blur-sm sm:p-6" onClick={event => { if (event.target === event.currentTarget) setSelected(null); }}>
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="combatant-story-title" aria-describedby="combatant-story-text" tabIndex={-1} className="relative max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-amber-700/60 bg-[#0b0910] shadow-2xl focus:outline-none">
        <button type="button" data-close-story onClick={() => setSelected(null)} aria-label="Close combatant story" className="absolute right-3 top-3 z-10 rounded-full border border-stone-600 bg-black/85 p-2 text-white hover:border-amber-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"><X className="h-5 w-5" aria-hidden="true"/></button>
        <div className="grid md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="flex items-center justify-center bg-black p-3 sm:p-4"><img src={selected.image} alt={`Full portrait of ${selected.name}`} className="max-h-[45vh] w-auto max-w-full object-contain md:max-h-[78vh]"/></div>
          <div className="flex flex-col justify-center p-5 sm:p-8 md:pr-12"><p className="text-xs font-black uppercase tracking-[.2em] text-red-400">{selected.realm} realm · {history.clan}</p><h2 id="combatant-story-title" className="font-veil mt-2 text-3xl font-black text-amber-200 sm:text-4xl">{selected.name}</h2><p className="mt-2 text-sm font-bold text-stone-300">{selected.title} · {selected.weapon}</p><div className="my-5 h-px bg-gradient-to-r from-amber-600/70 via-red-900 to-transparent"/><p className="text-xs font-black uppercase tracking-[.2em] text-amber-400">The story</p><p id="combatant-story-text" className="mt-3 text-sm leading-7 text-stone-200">{history.story}</p><div className="mt-6 rounded-xl border border-amber-800/40 bg-amber-950/15 p-4"><p className="text-xs font-black uppercase tracking-wider text-amber-300">{selected.abilityName}</p><p className="mt-2 text-xs leading-6 text-stone-300">{selected.abilityDescription}</p><p className="mt-2 text-xs text-stone-400">Character lore only; combat uses shared on-chain rules.</p></div></div>
        </div>
      </div>
    </div>}
  </>;
}

function Protocol() {
  const contracts = getContractsForChain();
  return <>
    <div className="mt-6 rounded-xl border border-amber-700/50 bg-amber-950/20 p-4 text-sm text-amber-100">This is a Sepolia prototype. Contracts and privacy assumptions have not been independently audited; encryption does not make participants anonymous.</div>
    <div className="mt-6 grid gap-4 md:grid-cols-2">
      <Panel title="ENCRYPTED BY DESIGN"><p>VEILBORN uses Zama FHEVM on Ethereum Sepolia. Fighter archetype, rarity and stats, cSHARD balances and intermediate calculations are encrypted. Contracts compute on ciphertexts; an authorized owner can request decryption of their own fighter data.</p></Panel>
      <Panel title="RESULTS, PROOFS & SETTLEMENT"><p>Summon and Forge requests use payment or eligibility proofs before settlement. Lobby pot transfers are computed during the encrypted fight; its public result proof is verified separately to record eligible XP. Quest outcomes use proof-verified settlement.</p></Panel>
      <Panel title="VERIFYING EVERY FIGHT"><p>Each recorded Veil Lobby fight and Shadow Raid stores a publicly decryptable encrypted result and a unique fight ID. Tournament fights use lobby battles. A player can request the result and decryption proof, then submit <code>verifyBattleResult</code> in a separate gas-paying wallet transaction. The contract checks the proof before publishing outcome bits and applying eligible battle XP.</p><p className="mt-2">Use Find a Fight to look up an ID and verify or resume a pending result. This reveals the result, not fighter stats. Lobby pot transfers occur during the fight, not when its proof is submitted; verifying a tournament fight and advancing the bracket are separate actions. Proof services and network availability can delay verification.</p></Panel>
      <Panel title="HOW PRIZES ARE PROTECTED"><p>The prize tournament contract checks a confidential funding transfer through a public proof before opening registration. It matches committed squads to proof-verified paid fights. The winner's prize or host's refund is assigned, transferred confidentially and marked paid only after a transfer proof.</p><p className="mt-2">A missed deadline can cancel the event and return the prize to the host. Fight stakes and gas are separate; a completed fight stake is not automatically refunded by tournament cancellation.</p></Panel>
      <Panel title="THE STACK"><p>A React frontend connects wallets to Sepolia contracts. VeilbornArena delegates encrypted combat, quest and fusion operations to the FHE circuit library. VeilShard uses confidential ERC-7984 balances. A separate tournament contract manages brackets and prize escrow; an optional authenticated backend stores profiles and squad presets.</p></Panel>
      <Panel title="WHAT STAYS PUBLIC"><p>Wallet addresses, ownership links, transaction activity, timestamps, tournament prize amounts and public results remain visible or inferable. Tournament squad IDs are public after reveal. The interface hides opponent details, but does not provide anonymous matchmaking.</p></Panel>
      <Panel title="LIMITS & TESTING"><p>Multiple wallets can bypass per-wallet XP restrictions. Tournament squads are not locked across rounds and open lobbies can be accepted by third parties. Complete live four- and eight-player brackets and winner payouts have not yet been verified end to end.</p></Panel>
    </div>
    <section className={`${panel} mt-6`}><h2 className={heading}>EXPLORE ON SEPOLIA</h2>{contracts?.veilbornArenaAddress && <p className={copy}>Current arena: <a className="break-all text-amber-300 underline" href={`https://sepolia.etherscan.io/address/${contracts.veilbornArenaAddress}`} target="_blank" rel="noreferrer">{contracts.veilbornArenaAddress}</a></p>}{contracts?.veilPrizeTournamentV3Address && <p className={copy}>Prize tournament V3: <a className="break-all text-amber-300 underline" href={`https://sepolia.etherscan.io/address/${contracts.veilPrizeTournamentV3Address}`} target="_blank" rel="noreferrer">{contracts.veilPrizeTournamentV3Address}</a></p>}<p className="text-xs text-stone-400">Opening an explorer exposes public blockchain information. See <a className="text-amber-300 underline" href="/guide">How to Play</a> for player-facing steps and costs.</p></section>
  </>;
}

export function InfoPage({ page }: { page: 'guide' | 'combatants' | 'protocol' }) {
  const item = pages.find(p => p.href === `/${page}`)!;
  return <div className="min-h-screen bg-[#080609] text-stone-100">
    <header className="border-b border-red-950/70 bg-black/80"><div className="max-w-6xl mx-auto px-5 py-5 flex items-center justify-between"><a href="/" aria-label="Veilborn home" className="flex items-center gap-2 font-veil text-xl font-black tracking-widest text-white"><img src="/favicon.svg" alt="" className="h-9 w-9"/>VEILBORN</a><a href="/" className="text-xs font-bold text-amber-300 flex items-center gap-2"><ArrowLeft className="h-4 w-4"/> RETURN TO ARENA</a></div></header>
    <main className="max-w-6xl mx-auto px-5 py-12"><p className="text-xs font-black uppercase tracking-[.25em] text-red-400">{item.eyebrow}</p><h1 className="font-veil text-3xl sm:text-5xl font-black text-white mt-2">{item.title}</h1><p className="mt-3 max-w-2xl text-stone-300">{item.text}</p>
      {page === 'guide' && <Guide/>}{page === 'combatants' && <Combatants/>}{page === 'protocol' && <Protocol/>}
    </main><InfoCards/><footer className="border-t border-stone-900 py-6 text-center text-xs text-stone-500">VEILBORN · Experimental Sepolia testnet game</footer>
  </div>;
}
