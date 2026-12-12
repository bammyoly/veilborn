# VEILBORN — a confidential arena battler

VEILBORN is an experimental **Ethereum Sepolia** game built with **Zama FHEVM**. Players summon encrypted fighters, build squads, fight three-lane battles, complete quests, fuse matching fighters and host four- or eight-player tournaments with confidential cSHARD prizes. Smart contracts operate on encrypted fighter data; the player can request authorized decryption of their own fighters.

> **Testnet prototype, not production financial software.** Contracts, privacy and economics have not been independently audited. Wallet addresses and other metadata remain public; hidden opponent details in the interface are not on-chain anonymity.

**App:** Run locally using the instructions below, or use the supplied workspace preview. A permanent public app URL is not configured here.  
**Demo video:** Not yet supplied. The in-game transition clips are not a submission demo.  
**Network:** Ethereum Sepolia (`11155111`). Players need Sepolia ETH for gas.  
**In-app guides:** `/guide`, `/combatants` and `/protocol`, linked from the landing page.

## Quick tour

1. Open the landing page and visit **How to Play**, **The Combatants** and **The Protocol**. These can be viewed before connecting a wallet.
2. Connect a Sepolia wallet with test ETH. In the **Shard Sanctum**, claim the 500 cSHARD test faucet once per wallet; unmask the balance.
3. At the **Summon Altar**, start a 100 cSHARD summon, then verify the payment proof. Reveal the three minted fighters. A pending summon can be resumed or cancelled.
4. In **Barracks**, unmask your fighters and choose three for a fight. Presets are optional; drag/drop and tap-based selection are supported.
5. In the **Veil Fight Lobby**, select an open challenger and confirm the transaction. The encrypted fight determines the confidential pot transfers during execution. The result screen shows a fight ID; decrypt and verify the public result to record eligible battle XP. Find existing fights by ID in the Veil Fight Lobby; proof and network delays may take time.
6. Explore **Shadow Quests**, **Twin Forge**, and the separate **Tournaments** page.

**What to look for:** fighter data is encrypted on-chain; the app presents opponent details as sealed; public battle outcomes can be proof-verified. Public wallets, transactions and metadata remain visible, so this demonstrates confidential gameplay—not anonymous matchmaking. Named character abilities are lore; the circuit implements shared realm, speed, attack, defense and random-jitter rules rather than individual ability mechanics.

## Features and rules

| Feature | How it works |
| --- | --- |
| **Summon** | 100 cSHARD for three fighters. A request escrows payment; proof-verified settlement mints them. Pending requests can be cancelled. Revealing cards is presentation after minting, not another ownership transaction. |
| **Barracks and squads** | Choose three fighters and optionally save up to 20 named presets. A fighter can appear in multiple presets. Presets don't reserve fighters; availability is checked again when used. |
| **Veil Fight Lobby** | Each participant stakes 100 cSHARD in a three-lane fight. The encrypted result drives confidential pot settlement; result verification records eligible XP. The replay animates revealed lane bits, not invented damage. |
| **Twin Forge** | Match the same fighter archetype and rarity; 75 cSHARD. Each resulting stat is `min(4095, base + floor(donor / 4))`. Rarity stays the same, and the badge counts combined original contributors up to 255. Originals are burned only after successful proof settlement. |
| **Shadow Quests** | Ten sequential realms with five stages each, encrypted outcomes and proof-settled rewards. Quest rewards mint new cSHARD; the game economy needs further review. |
| **Tournaments** | Four- or eight-player single elimination with host-chosen registration and battle deadlines. A host funds the winner's cSHARD prize; joining is free, but each qualifying lobby fight still has its normal 100 cSHARD stake **per player**, plus gas. See the tournament walkthrough below. |

**Combatants:** Ronin-9, Ember, Goliath, Spark, Shadow, Valkyrie, Orion, Nightshade, Ironclad and Kai. The fresh ten-character arena uses its own fighter encoding and contract deployment.

**Starter faucet:** The deployed cSHARD contract permits one 500 cSHARD starter claim per wallet address for this deployment. This does not prevent one person from using multiple wallets, and it does not affect other reward or purchase mechanisms. A new deployment has a separate claim history. The inherited `FAUCET_COOLDOWN` getter is a legacy compatibility constant and does not govern this token’s overridden claim function. Sepolia ETH is required for gas.

**Summon odds:** Assuming uniform distribution of the implemented 8-bit FHE roll, Common 60.15625%, Rare 25%, Epic 10.9375% and Legendary 3.90625%. These are algorithmic probabilities, not a per-roll public fairness proof.

**Forge recovery:** After reservation, the UI attempts proof retrieval and prompts for the second wallet confirmation. Until successful settlement, inputs remain locked as `IN FORGE`. Use the Barracks recovery banner or Twin Forge page to resume verification or cancel and return escrow. A pending state is not a completed fusion.

**Controls and presentation:** Quest and fight squad pickers are collapsed until opened; formations in Barracks can also be collapsed. Five local MP4 clips provide skippable, muted fight-entry, result and summon transitions; the landing hero has a separate muted, pausable background scene with a still fallback for reduced-motion users; they do not perform or delay wallet transactions. Reduced-motion preferences are respected. Sound is opt-in. The user-supplied background track is included at `frontend/public/audio/music.mp3`. Sound is opt-in and can be muted; ensure you have the rights needed to distribute the track with the game.

## Host or join a prize tournament

1. The host selects a registration close and a later battle deadline, funds the prize and confirms its public proof. Players enter using an ordered squad and a private reveal backup.
2. If the bracket is full at registration close, anyone can activate the battle phase. Otherwise anyone can cancel and prepare a host refund. Both activation and refund require transactions.
3. For a played match, coordinate a lobby fight with the bracket opponent. The normal 100 cSHARD stake per player and gas apply. Decrypt and verify the result on-chain, then advance its battle ID in the correct match before the battle deadline.
4. Start and verify the winner's prize or host refund transfer; proof confirmation is required. Keep a private backup of the reveal secret and fighter order. Battle and quest proofs require separate on-chain verification transactions.

## Privacy and trust boundaries

| Encrypted or restricted | Public or inferable |
| --- | --- |
| Fighter archetype, rarity and stats; confidential cSHARD balances; intermediate FHE calculations. Authorized owners can decrypt their data. | Wallet addresses, transactions, fighter IDs and ownership links, lobby participants, timestamps, profiles and champion information. |
| Unrevealed encrypted battle and quest results. | Revealed outcome bits and quest claims; fixed costs, tournament prize amounts and repeated activity can reveal additional information. |
| Tournament squad IDs before their commitment is revealed. | Tournament entrants, the commitment, revealed squad IDs, bracket results and prize amount. |

Opponent cards are hidden **in the interface**, not anonymous on-chain. Saved squad names and IDs are visible to the optional backend operator. Battle XP is capped at 1,000 per wallet per UTC day and at one rewarded fight per opponent per UTC day, including NPCs; multiple wallets can bypass per-wallet limits. Quest XP and rewards are separate. No independent security audit or complete privacy review has been performed.

## Sepolia contracts and verification

| Contract | Current address |
| --- | --- |
| VeilbornArenaTen | [`0xd439909820BCa42E5E6C6CAe0F5e725aA96cf697`](https://sepolia.etherscan.io/address/0xd439909820BCa42E5E6C6CAe0F5e725aA96cf697) |
| VeilShard (cSHARD) | [`0xd29a1c08BC0d38bF4929a067194E28a2fF2D2B6E`](https://sepolia.etherscan.io/address/0xd29a1c08BC0d38bF4929a067194E28a2fF2D2B6E) |
| VeilFHECircuitTen | [`0xF356663F9a7c5bA8bf671b123b5964754EEAd046`](https://sepolia.etherscan.io/address/0xF356663F9a7c5bA8bf671b123b5964754EEAd046) |
| Two-phase prize tournament V3 | [`0x9E861F435F3A206647767C63128aD0D3c5979538`](https://sepolia.etherscan.io/address/0x9E861F435F3A206647767C63128aD0D3c5979538) |

The fresh arena is a new testnet deployment: fighters, cSHARD, XP and quest progress are separate from the prior contracts and are not migrated. Four seeded NPC guardians have three fighters and one lobby each; player accounts start with none. The new manifest is in this workspace; a hosted frontend must be rebuilt and redeployed to use it. If Telegram is enabled, update the backend `ARENA_ADDRESS` and `TELEGRAM_START_BLOCK` (12322391) and restart its single worker. Existing watcher cursor state may need appropriate reinitialization; do not reuse the old arena address.

For the backend Telegram watcher, set these **public, non-secret** deployment values in your backend environment and restart the worker:

```dotenv
ARENA_ADDRESS=0xd439909820BCa42E5E6C6CAe0F5e725aA96cf697
TELEGRAM_START_BLOCK=12322391
```

`ARENA_ADDRESS` identifies the game contract; it is not a wallet address, a private key, or a MongoDB connection string. Configure bot and database credentials separately and privately.

Key source: [arena](contracts/contracts/VeilbornArenaTen.sol), [FHE circuit](contracts/contracts/VeilFHECircuitTen.sol), [cSHARD](contracts/contracts/VeilShardOnce.sol), [two-phase prize tournament](contracts/contracts/VeilPrizeTournamentV3.sol), and [frontend deployment manifest](frontend/src/contracts/deployments.json).

Deployment transactions, contract links, ownership, four NPC lobbies and an empty deployer Barracks were checked on Sepolia. The frontend production build passed locally; rebuild it for your hosting environment before publishing. Local mock-FHE tests covered the once-per-wallet starter grant, ten archetypes, fusion, a proof-verified fight, and a complete four-player prize tournament. A disposable Sepolia wallet successfully claimed the starter grant, and a second claim from that wallet was rejected by an on-chain call. This is unaudited testnet software; a complete live multi-wallet tournament, hosted Telegram and browser-wallet journey have not been verified.


## Local setup and tests

**Prerequisites:** Node.js 22 or newer is recommended by the installed Zama SDK, npm, a Sepolia wallet, Sepolia ETH and network access to an RPC and Zama services. The frontend can be explored without deploying contracts. Do not place private keys or bot secrets in frontend files or share them with judges.

```bash
# From the repository root
cd frontend
npm ci
npm run dev
# Open http://localhost:5173

# Frontend checks
npm run test:cards
npm run test:profile
npm run test:quest
npm run test:tournament-replay
npm run test:interactions
node scripts/test-prize-tournament.mjs
node scripts/test-info-pages.mjs
npm run build

# Contract checks, in another terminal or after leaving frontend
cd ../contracts
npm ci
npm run compile
npm test
```

The frontend deployment manifest points to Sepolia. The backend is optional: without `VITE_API_URL`, supported profile and squad storage is browser-local; configured API failures do not silently fall back. To use the API, configure `VITE_API_URL` in the frontend and follow the backend and Telegram setup below. Atlas and Telegram have not been tested end-to-end with live services. When on-chain quests are unavailable, the app does not offer the former browser-only quest mode.

For static hosting, configure SPA fallback/rewrite to `index.html` for `/guide`, `/combatants`, and `/protocol`. Media files are under `frontend/public/video/`; the supplied music is at `frontend/public/audio/music.mp3`.

## Backend and Telegram lobby alerts

1. In `backend`, run `npm ci`, copy `.env.example` to `.env`, and privately configure `MONGODB_URI`, `AUTH_SECRET` (at least 32 random characters), `CORS_ORIGINS`, `NODE_ENV=production` and `PORT`. Host an HTTPS-accessible backend with persistent MongoDB and **one worker**. Set frontend `VITE_API_URL` to the backend origin and redeploy the frontend.
2. Create a bot through Telegram BotFather. If a bot token was shared in chat or otherwise exposed, **revoke it and generate a replacement**. Privately set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (without @), `TELEGRAM_WEBHOOK_SECRET` (random letters, digits, `_` or `-`), `SEPOLIA_RPC_URL`, and the active `ARENA_ADDRESS` in the backend. Never put secrets in frontend variables or source control. Optionally set `TELEGRAM_START_BLOCK` before the first startup to backfill historical events.
3. In a trusted terminal, privately export the same bot token and webhook secret, plus `TELEGRAM_WEBHOOK_URL` set to your HTTPS backend's `/api/telegram/webhook` endpoint. Run `npm run telegram:webhook` from `backend`. Do not put credentials in commands or chat. Telegram supports only one webhook per bot.
4. In Veil Lobby, connect your wallet, choose **Connect Telegram**, sign the wallet challenge, open the one-time link and press Start in the bot. The link expires after ten minutes. Check status in the lobby. A second wallet challenging the host creates a fight; after six confirmations the backend alerts the linked host. A separate result alert follows proof verification.

**Configuration notes:** Use the bot username without `@`. `TELEGRAM_WEBHOOK_SECRET` is a separate random shared secret, not the BotFather token; generate one privately with `openssl rand -hex 32`, use the same value for backend configuration and webhook registration, and never share it. The registration script reads shell environment variables, not `backend/.env` automatically. For a keyless Sepolia test RPC, `https://ethereum-sepolia-rpc.publicnode.com` is supported; production-like monitoring should use a provider with suitable uptime, rate limits and `eth_getLogs` history. `TOURNAMENT_V2_ADDRESS` is only for the optional **legacy V2** discovery endpoint. Leave it empty for the current V3 arena; do not put the V3 address in this setting. V3 discovery reads the current manifest on-chain.

A hosted backend, MongoDB, webhook and live end-to-end Telegram delivery have not been verified here. Sleeping hosts delay alerts; retries or reorganizations can produce duplicates. A single configured watcher tracks one arena address, so switching deployments also requires updating its backend configuration. Alerts are not tournament registration notifications.

### Tournament backups

Keep a private backup of each tournament reveal secret **and its ordered three fighter IDs**. The reveal publishes those IDs and the salt; it does not reveal encrypted stats. Registration and battle deadlines are separate; incomplete brackets can be cancelled with eligible host refunds. Older testnet contracts will not have an in-app recovery interface after the reset; their old assets remain on-chain and are not migrated. Verify payout or refund proofs on chain; the application is unaudited testnet software.

### Database reset (optional and destructive)

No database reset is required for an on-chain redeployment. A MongoDB wipe deletes profiles, squads, links, jobs and notification cursors, but not on-chain assets or browser-local data. First back up the exact test database and stop workers. From `backend`, `npm run db:clear -- --db veilborn` is a dry run. Only after reviewing its exact host and database, the guarded execute form is `npm run db:clear -- --db veilborn --execute --confirm-db veilborn --confirm-host YOUR-CLUSTER-HOST --confirm-wipe DELETE_ALL_DOCUMENTS`. A failure can leave a partial wipe. Never include credentials in the command.

### Before pushing to GitHub

Only the **root README.md** is allowed by `.gitignore`; all other Markdown files remain local. Secrets, dependencies and generated output are ignored. Review public addresses and transaction journals before publishing and confirm rights to bundled music and artwork. Git ignore rules do not untrack files or erase history: inspect `git status --short` and `git ls-files -ci --exclude-standard`, remove specifically reviewed tracked files with `git rm --cached -- path/to/file`, and rotate exposed credentials.
