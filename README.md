# VEILBORN — a confidential arena battler

VEILBORN is an experimental **Ethereum Sepolia** game built with **Zama FHEVM**. Players summon encrypted fighters, build squads, fight three-lane battles, complete quests, fuse matching fighters and host four- or eight-player tournaments with confidential cSHARD prizes. Smart contracts operate on encrypted fighter data; the player can request authorized decryption of their own fighters.

## Links

- **App:** [veilborn-arena.vercel.app](https://veilborn-arena.vercel.app/) (Testnet). The domain has been flagged by Zerion and Blockaid, and an appeal is in progress (OKX Wallet is recommended).
- **Demo video:** Not yet supplied. The transition clips inside the game are not a submission demo.
- **Network:** Ethereum Sepolia (`11155111`). Players need Sepolia ETH for gas.
- **Guides:** `/guide`, `/combatants` and `/protocol`, linked from the landing page.

## Judge's quick tour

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

**Starting fighter stats:** For ordinary newly summoned, unforged fighters, attack, defense and speed are fixed by character and rarity. Two originals of the same character and rarity have identical stats; different characters may have different totals, and each higher rarity has greater starting power. Fusion increases stats using the formula above. NPC guardians can have an additional configured stat bias. Character and rarity are still randomly selected and encrypted, but the fixed profile means an original fighter's stats are inferable when both are known.

**Forge recovery:** After reservation, the UI attempts proof retrieval and prompts for the second wallet confirmation. Until successful settlement, inputs remain locked as `IN FORGE`. Use the Barracks recovery banner or Twin Forge page to resume verification or cancel and return escrow. A pending state is not a completed fusion.

**Controls and presentation:** Quest and fight squad pickers are collapsed until opened; formations in Barracks can also be collapsed. Five local MP4 clips provide skippable, muted fight-entry, result and summon transitions; the landing hero has a separate muted, pausable background scene with a still fallback for reduced-motion users; they do not perform or delay wallet transactions. Reduced-motion preferences are respected. Sound is opt-in. The user-supplied background track is included at `frontend/public/audio/music.mp3`. Sound is opt-in and can be muted; ensure you have the rights needed to distribute the track with the game.

## Architecture

```text
 Player's browser / wallet
        |
        v
 React + Vite frontend  ---- optional authenticated API ----> Express backend
        |                   (profiles and squad presets)       |        |
        |                                                      |        +--> Telegram watcher/webhook
        |                                                      v             (optional host alerts)
        |                                                   MongoDB
        |                                             (or local JSON in development)
        |
        +---- wallet-signed transactions / reads ----> Ethereum Sepolia
        |                                               |
        |                      +------------------------+----------------------+
        |                      |                        |                      |
        |                VeilbornArenaTen       VeilShardOnce            Tournament V3
        |                fights, fighters,      confidential cSHARD      brackets, prize
        |                quests and forge       and starter faucet       funding and claims
        |                      |
        |                VeilFHECircuitTen
        |                encrypted computation
        |
        +---- Zama SDK / FHEVM relayer ----> authorized decryption and public proofs
```

- **Frontend and wallet:** React, Vite, RainbowKit and wagmi handle the interface, wallet connection and Sepolia transactions. The frontend reads contract addresses and ABIs from its deployment manifest. Wallet signatures and transactions require user approval; the site should never ask for a recovery phrase or private key.
- **Confidential game state:** The arena and FHE circuit operate on encrypted fighter data; `VeilShardOnce` supplies confidential test-token balances. The owner can request authorized decryption. Fight outcomes and other eligible results can be publicly decrypted and proof-verified; public metadata remains visible. Lobby pot transfers occur during the fight, not during the separate result-verification transaction.
- **Tournaments:** The separate V3 contract manages host prize escrow, registration, committed squads, brackets, deadlines, and proof-verified prize or refund transfers. Matches are played and verified through the arena.
- **Optional backend:** The Express API stores profiles and saved squad names/IDs in MongoDB when configured; signed wallet challenges protect relevant writes and squad access. Without a configured frontend API URL, supported profile and squad features use browser-local storage. The optional Telegram worker watches the configured arena and sends linked Telegram users alerts for new player-hosted lobbies, plus host notifications after challenges and result verification. The backend does not settle fights or custody user wallet keys.

## Project structure

```text
veilborn/
├── README.md                       # This guide (only published Markdown file)
├── frontend/
│   ├── src/
│   │   ├── App.tsx                 # Main game shell, wallet and in-game flows
│   │   ├── components/             # Landing, Combatants, squads, quests, tournaments, UI
│   │   ├── contracts/              # ABIs, active deployment manifest and fighter lore
│   │   ├── lib/                    # Zama SDK, wallet config, API, decryption and helpers
│   │   ├── index.css               # Shared styles and animations
│   │   └── main.tsx                # React, wallet and query providers
│   ├── public/                     # Character art, video, audio and static assets
│   ├── scripts/                    # UI tests and explicitly guarded testnet utilities
│   ├── package.json                # Frontend dependencies and scripts
│   └── vercel.json                 # Vite and SPA routing for Vercel
├── contracts/
│   ├── contracts/                  # Solidity arena, FHE circuit, cSHARD and tournaments
│   ├── deployments/                # Active network deployment manifest
│   ├── deployment-staging/         # Staged deployment and transaction journals
│   ├── scripts/                    # Deployment, export and guarded smoke-test scripts
│   └── test/                       # Hardhat and mock-FHE contract tests
├── backend/
│   ├── src/                        # Express API, wallet authentication and Telegram worker
│   ├── scripts/                    # Telegram setup and database-reset safeguards/tests
│   ├── clear-db.js                 # Guarded MongoDB document reset (dry run by default)
│   └── .env.example                # Environment-variable template; no real credentials
├── deployment-archive/             # Historical deployment manifests and selected ABIs
└── .gitignore                      # Secrets, generated files and documentation policy
```

Only `README.md` at the repository root is intended for publication among Markdown files. Keep actual `.env` files, private keys, database credentials and bot tokens out of version control. Historical contracts and archives are separate from the active deployment.

## Host or join a prize tournament

1. The host selects a registration close and a later battle deadline, funds the prize and confirms its public proof. Players enter using an ordered squad and a private reveal backup.
2. If the bracket is full at registration close, anyone can activate the battle phase. Otherwise anyone can cancel and prepare a host refund. Both activation and refund require transactions.
3. For a played match, coordinate a lobby fight with the bracket opponent. The normal 100 cSHARD stake per player and gas apply. Decrypt and verify the result on-chain, then advance its battle ID in the correct match before the battle deadline.
4. Start and verify the winner's prize or host refund transfer; proof confirmation is required. Keep a private backup of the reveal secret and fighter order. Battle and quest proofs require separate on-chain verification transactions.

## Privacy and trust boundaries

| Encrypted or restricted | Public or inferable |
| --- | --- |
| Encrypted fighter archetype, rarity and stats; confidential cSHARD balances; intermediate FHE calculations. Authorized owners can decrypt their data. | Wallet addresses, transactions, fighter IDs and ownership links, lobby participants, timestamps, profiles and champion information. An ordinary unforged fighter's fixed stats are inferable if its character and rarity are known. |
| Unrevealed encrypted battle and quest results. | Revealed outcome bits and quest claims; fixed costs, tournament prize amounts and repeated activity can reveal additional information. |
| Tournament squad IDs before their commitment is revealed. | Tournament entrants, the commitment, revealed squad IDs, bracket results and prize amount. |

Opponent cards are hidden **in the interface**, not anonymous on-chain. Saved squad names and IDs are visible to the optional backend operator. Battle XP is capped at 1,000 per wallet per UTC day and at one rewarded fight per opponent per UTC day, including NPCs; multiple wallets can bypass per-wallet limits. Quest XP and rewards are separate. No independent security audit or complete privacy review has been performed.

## Sepolia contracts and verification

| Contract | Address | Deployment block |
| --- | --- | ---: |
| VeilbornArenaTen | [`0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21`](https://sepolia.etherscan.io/address/0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21) | 12328564 |
| VeilShardOnce (cSHARD) | [`0x0C10601bD98450544d68D33E4C8f6bcEB2044968`](https://sepolia.etherscan.io/address/0x0C10601bD98450544d68D33E4C8f6bcEB2044968) | 12328562 |
| VeilFHECircuitTen | [`0x25e3d517124fa9683Fd236Fc717aBaCf521f0912`](https://sepolia.etherscan.io/address/0x25e3d517124fa9683Fd236Fc717aBaCf521f0912) | 12328563 |
| Two-phase prize tournament V3 | [`0x9Eac0AF71BD77799a584DF1d59BD0D4Fe5F3fF3c`](https://sepolia.etherscan.io/address/0x9Eac0AF71BD77799a584DF1d59BD0D4Fe5F3fF3c) | 12328567 |

These are the contracts recorded in the workspace's active **Sepolia testnet** manifest, not Ethereum mainnet. The deployer address is [`0x76233C3D6c4D1A715Acad5D83031E686b2a88349`](https://sepolia.etherscan.io/address/0x76233C3D6c4D1A715Acad5D83031E686b2a88349). Source verification on Etherscan has not been confirmed. Publishing the source files to GitHub is not the same as verifying them on Etherscan.

The fresh arena is a new testnet deployment: fighters, cSHARD, XP and quest progress are separate from the prior contracts and are not migrated. Four seeded NPC guardians have three fighters and one lobby each; player accounts start with none. The new manifest is in this workspace; a hosted frontend must be rebuilt and redeployed to use it. If Telegram is enabled, update the backend `ARENA_ADDRESS` and `TELEGRAM_START_BLOCK` (12328564) and restart its single worker. Existing watcher cursor state may need appropriate reinitialization; do not reuse the old arena address.

For the backend Telegram watcher, set these **public, non-secret** deployment values in your backend environment and restart the worker:

```dotenv
ARENA_ADDRESS=0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21
TELEGRAM_START_BLOCK=12328564
```

`ARENA_ADDRESS` identifies the game contract; it is not a wallet address, a private key, or a MongoDB connection string. Configure bot and database credentials separately and privately.

Key source: [arena](contracts/contracts/VeilbornArenaTen.sol), [FHE circuit](contracts/contracts/VeilFHECircuitTen.sol), [cSHARD](contracts/contracts/VeilShardOnce.sol), [two-phase prize tournament](contracts/contracts/VeilPrizeTournamentV3.sol), and [frontend deployment manifest](frontend/src/contracts/deployments.json).

The new deployment's contract links and ownership, four NPC lobbies, 12 encrypted guardian fighters and arena ACL permissions were checked on Sepolia. A disposable wallet claimed the starter grant; a second claim was rejected by an on-chain call. A separate disposable wallet completed a live summon, verified the payment proof and privately decrypted three fighters whose stats matched the fixed profiles. Local mock-FHE tests covered all ten profiles and four rarities, fusion, a proof-verified fight and a complete four-player prize tournament. The frontend production build passed locally; a hosted frontend must be rebuilt and redeployed to use the new manifest. These checks do not establish Etherscan source verification or an audit. A complete live multi-wallet tournament, hosted Telegram flow and browser-wallet journey have not been verified.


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

For Vercel, set the project root to `frontend`; `frontend/vercel.json` configures the SPA fallback for `/guide`, `/combatants`, and `/protocol`. For other static hosts, configure an equivalent rewrite to `index.html`. Media files are under `frontend/public/video/`; the supplied music is at `frontend/public/audio/music.mp3`.

## Backend and Telegram lobby alerts

1. In `backend`, run `npm ci`, copy `.env.example` to `.env`, and privately configure `MONGODB_URI`, `AUTH_SECRET` (at least 32 random characters), `CORS_ORIGINS`, `NODE_ENV=production` and `PORT`. Host an HTTPS-accessible backend with persistent MongoDB and **one worker**. Set `CORS_ORIGINS` to the exact frontend origin with no trailing slash (comma-separated for multiple origins). Set frontend `VITE_API_URL` to the backend origin and redeploy the frontend.
2. Create a bot through Telegram BotFather. If a bot token was shared in chat or otherwise exposed, **revoke it and generate a replacement**. Privately set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (without @), `TELEGRAM_WEBHOOK_SECRET` (random letters, digits, `_` or `-`), `SEPOLIA_RPC_URL`, and the active `ARENA_ADDRESS` in the backend. Never put secrets in frontend variables or source control. Optionally set `TELEGRAM_START_BLOCK` before the first startup to backfill historical events.
3. In a trusted terminal, privately export the same bot token and webhook secret, plus `TELEGRAM_WEBHOOK_URL` set to your HTTPS backend's `/api/telegram/webhook` endpoint. Run `npm run telegram:webhook` from `backend`. Do not put credentials in commands or chat. Telegram supports only one webhook per bot.
4. In Veil Lobby, connect your wallet, choose **Connect Telegram**, sign the wallet challenge, open the one-time link and press Start in the bot. The link expires after ten minutes and is single-use. The updated webhook sends a confirmation in the private chat after saving a valid link; use **Check status** in the lobby to verify it. If it reports not linked, request and open a fresh link. Every linked wallet receives a notification when a player opens a new lobby; preset bot lobbies are excluded. All linked wallets, including the host, receive the new-lobby notification. A second wallet challenging the host creates a fight; after six confirmations the backend alerts the linked host. A separate result alert follows proof verification. Disconnect Telegram to stop alerts.

**Configuration notes:** Use the bot username without `@`. `TELEGRAM_WEBHOOK_SECRET` is a separate random shared secret, not the BotFather token; generate one privately with `openssl rand -hex 32`, use the same value for backend configuration and webhook registration, and never share it. The registration script reads shell environment variables, not `backend/.env` automatically. For a keyless Sepolia test RPC, `https://ethereum-sepolia-rpc.publicnode.com` is supported; production-like monitoring should use a provider with suitable uptime, rate limits and `eth_getLogs` history. `TOURNAMENT_V2_ADDRESS` is only for the optional **legacy V2** discovery endpoint. Leave it empty for the current V3 arena; do not put the V3 address in this setting. V3 discovery reads the current manifest on-chain.

The new-lobby feed uses a separate persistent cursor. On first activation it starts at the current six-confirmation-safe block rather than replaying older lobbies; events observed while the worker is later offline can be processed when it resumes. An alert reports that a lobby opened, not that it is still available. The lobby list auto-refreshes about every 12 seconds while visible and also has a **Refresh lobby** button; actual timing depends on the RPC and network.

The `/api/health` endpoint checks API and database health, not bot authentication, webhook registration, delivery or an individual wallet's link. The API root (`/`) is not a homepage and may return `Cannot GET /`; the Telegram webhook accepts POST, not a browser GET. Registering a webhook replaces any existing webhook for that bot, so verify the intended bot and backend before doing so. Never share bot tokens, webhook secrets or one-time linking URLs.

The hosted backend health endpoint has reported MongoDB connected, but authenticated hosted workflows, webhook configuration and live end-to-end Telegram delivery have not been verified here. Sleeping hosts delay alerts; retries or reorganizations can produce duplicates. Alerts are queued per linked wallet: multiple linked wallets using the same Telegram chat may receive multiple messages. A single configured watcher tracks one arena address, so switching deployments also requires updating its backend configuration. Alerts are not tournament registration notifications.

### Tournament backups

Keep a private backup of each tournament reveal secret **and its ordered three fighter IDs**. The reveal publishes those IDs and the salt; it does not reveal encrypted stats. Registration and battle deadlines are separate; incomplete brackets can be cancelled with eligible host refunds. Older testnet contracts will not have an in-app recovery interface after the reset; their old assets remain on-chain and are not migrated. Verify payout or refund proofs on chain; the application is unaudited testnet software.

### Database reset (optional and destructive)

No database reset is required for an on-chain redeployment. A MongoDB wipe deletes **every document** in the chosen database, including profiles, squads, Telegram links, jobs and notification cursors. It does not delete on-chain assets or browser-local data. It retains collections and indexes; a failure can leave a partial wipe.

1. Back up the exact **test** database, stop backend workers, and privately configure `MONGODB_URI` in `backend/.env` (or the process environment). Never put credentials in the command or share the URI.
2. From `backend`, run `npm ci` if needed, then run the dry run: `node clear-db.js --db veilborn` (use your actual database name). Check the printed host, database and collection counts.
3. Only if they are correct, execute: `node clear-db.js --db veilborn --execute --confirm-db veilborn --confirm-host YOUR-CLUSTER-HOST --confirm-wipe DELETE_ALL_DOCUMENTS`. Replace `YOUR-CLUSTER-HOST` with the exact host value from the dry run, and use your actual database name in both database arguments. For a standard replica-set URI, the host value is the entire comma-separated seed list including ports; for a single-host or SRV URI, use the host shown by the script. The script deletes without further prompts; the confirmations are mandatory.
4. Restart the backend worker. If Telegram cursors were deleted, the watcher may scan again from `TELEGRAM_START_BLOCK` and could enqueue historical events. `node clear-db.js --help` shows usage. The equivalent npm command is `npm run db:clear --` followed by the same arguments.

### Before pushing to GitHub

Only the **root README.md** is allowed by `.gitignore`; all other Markdown files remain local. Secrets, dependencies and generated output are ignored. Review public addresses and transaction journals before publishing and confirm rights to bundled music and artwork. Git ignore rules do not untrack files or erase history: inspect `git status --short` and `git ls-files -ci --exclude-standard`, remove specifically reviewed tracked files with `git rm --cached -- path/to/file`, and rotate exposed credentials.
