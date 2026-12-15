# VEILBORN — the confidential arena

**Build your squad. Enter the Veil. Fight without seeing what your opponent has chosen.**

VEILBORN is a confidential on-chain arena battler on **Ethereum Sepolia**, powered by the **Zama Protocol**. Summon encrypted fighters, assemble a three-combatant squad, challenge players or guardians, and verify battle results on-chain. Fuse fighters, take on quests, and compete in prize tournaments as you grow your roster.

**Play:** [veilborn-arena.vercel.app](https://veilborn-arena.vercel.app/)
**Demo Video** [https://youtu.be/YVFS95df3nY](https://youtu.be/YVFS95df3nY)
**Network:** Ethereum Sepolia (`11155111`) · Sepolia ETH is needed for gas  
**Wallet:** OKX Wallet is recommended through an injected-wallet connection where supported. The domain has been flagged by Blockaid and an appeal is in progress.
**Explore:** [How to Play](https://veilborn-arena.vercel.app/guide) · [The Combatants](https://veilborn-arena.vercel.app/combatants) · [The Protocol](https://veilborn-arena.vercel.app/protocol)

> **This project is not audited, endorsed or operated by Zama. Use at your own risk.**
>
> VEILBORN uses Sepolia test assets; keep your wallet credentials private.

## Why confidentiality matters

In VEILBORN, the surprise is part of the strategy. Fighter character, rarity and stats are encrypted; opponents are not granted permission to decrypt your fighter data, and the interface presents their cards as sealed. Players choose their squads without the app revealing the other side's fighter details, then the arena computes the fight over encrypted values. Owners can privately decrypt their own fighters with an authorized wallet.

This experience depends on more than a hidden card design: the [FHE combat circuit](contracts/contracts/VeilFHECircuitTen.sol) operates on encrypted fighter data using Zama's protocol, while the [arena](contracts/contracts/VeilbornArenaTen.sol) records and executes the game on Sepolia. Original fighters have fixed stats for each character and rarity; knowing both can therefore reveal their starting stat profile.

## How VEILBORN meets the challenge

| Challenge objective | VEILBORN implementation |
| --- | --- |
| **Zama confidentiality** | Zama FHE-powered smart contracts compute summons, battles, quests and fusion using encrypted values and permissioned decryption. |
| **On-chain game on Sepolia** | The arena, FHE circuit, cSHARD and prize tournament contracts are deployed on Sepolia. The React frontend guides players through wallet approval, summoning, battling and proof verification. |
| **Meaningful hidden state** | Fighter properties stay encrypted during play; owners can unmask their own cards while opponents enter fights without an automatic fighter-data reveal. |
| **ERC-7984 token** | cSHARD extends OpenZeppelin's ERC-7984 confidential token and supports confidential balances and in-game transfers. |
| **Chance and verification** | Encrypted on-chain pseudorandom values drive summons, fight jitter and quests. A signed public decryption proof allows a fight's recorded result to be verified on-chain. |
| **Gameplay and accessibility** | Three-lane fights, saved squads, forge, quests, player and guardian lobbies, tournaments, touch controls, reduced-motion support and optional Telegram alerts add variety and replayability. |
| **Live proof** | [Fight #1](https://sepolia.etherscan.io/tx/0xcddf3d0381f76b970cd86b24b187f03cabbaf78959bfe46a1dd8780d87f8731f) and its separate [result verification](https://sepolia.etherscan.io/tx/0xbe4fc69feedffb8799cc0804dbef497e68aaf0645f9ce5d20026d9225e160371) both succeeded on the deployed arena. |

The verification transaction confirms that the public result matches the recorded encrypted handle under Zama's proof system. The contract does not publish an independently replayable proof of each random draw. Lobby pot transfers are computed during the fight; the separate verification transaction records the result and eligible XP.

## Judge's quick tour

1. Open the landing page and visit **How to Play**, **The Combatants** and **The Protocol**. These can be viewed before connecting a wallet.
2. Connect a Sepolia wallet with test ETH. In the **Shard Sanctum**, claim the 500 cSHARD test faucet once per wallet; unmask the balance.
3. At the **Summon Altar**, start a 100 cSHARD summon, then verify the payment proof. Reveal the three minted fighters. A pending summon can be resumed or cancelled.
4. In **Barracks**, unmask your fighters and choose three for a fight. Presets are optional; drag/drop and tap-based selection are supported.
5. In the **Veil Fight Lobby**, select an open challenger and confirm the transaction. The encrypted fight determines the confidential pot transfers during execution. The result screen shows a fight ID; decrypt and verify the public result to record eligible battle XP. Find existing fights by ID in the Veil Fight Lobby; proof and network delays may take time.
6. Explore **Shadow Quests**, **Twin Forge**, and the separate **Tournaments** page.

**What to look for:** unmask your own fighters, choose a squad against sealed opponents, and verify a real battle result on Sepolia. Combat uses the shared realm, speed, attack, defense and random-jitter rules described below; named character abilities are lore.

## How summoning and fights work

This section describes the active `VeilbornArenaTen`, `VeilFHECircuitTen` and `VeilShardOnce` contracts. Read the [arena source](contracts/contracts/VeilbornArenaTen.sol) and [circuit source](contracts/contracts/VeilFHECircuitTen.sol) for the authoritative rules.

### 1. Claim cSHARD and summon fighters

1. Connect a wallet on Sepolia with test ETH for transaction gas. The one-time starter faucet grants **500 cSHARD per wallet** on this deployment. cSHARD is an ERC-7984 confidential token; the arena needs operator authorization to transfer the required amounts. A per-wallet limit is not a per-person limit.
2. Start a summon costing **100 cSHARD**. The arena escrows the confidential payment and marks a payment-success flag for public decryption. The client obtains the signed decryption proof, and the player confirms a separate settlement transaction. If proof verification succeeds and the flag is true, the contract generates and records three fighters. A pending summon can instead be cancelled to recover its actual escrow; a failed payment does not mint cards.
3. For each fighter, `rollEncryptedFighter` calls `FHE.randEuint64()` within the settlement transaction. The circuit derives an encrypted character bucket and rarity roll, then packs character, rarity, attack, defense and speed into an encrypted fighter word. Zama's protocol tracks ciphertext handles on-chain and uses coprocessors for encrypted computation. The arena grants itself and the fighter's owner permission to use the handle; the owner can request a private decryption through the SDK and wallet. Merely animating a reveal in the UI does not mint another fighter.
4. Each ordinary unforged fighter has a fixed starting-stat profile determined by its character and rarity. Fusion increases those stats, while guardians can have an additional configured bias.

#### Summon probabilities

The rarity uses eight bits of the encrypted random seed. Assuming those values are uniformly distributed, each rarity's probability is:

| Rarity | Roll values | Probability per fighter |
| --- | ---: | ---: |
| Common | 0–153 | 154/256 = **60.15625%** |
| Rare | 154–217 | 64/256 = **25%** |
| Epic | 218–245 | 28/256 = **10.9375%** |
| Legendary | 246–255 | 10/256 = **3.90625%** |

The character uses another eight bits. Ten buckets cannot divide 256 exactly: the first six roster entries each have **26/256 (10.15625%)**, and the last four each have **25/256 (9.765625%)**, assuming uniform random bytes. The implementation is therefore near-uniform, not exactly 10% each. These are specified algorithmic odds, not a guarantee about any small sample or an independent per-roll fairness proof. Zama documents the encrypted on-chain pseudorandom API [here](https://docs.zama.org/protocol/solidity-guides/smart-contract/operations/random).

### 2. Form a squad and enter the Veil Fight Lobby

1. Choose **three distinct, eligible owned fighters**, in order, for three lanes. A saved Barracks squad is optional. Some states, such as an active quest or forge reservation, make a fighter unavailable. The chosen fighter IDs and wallet addresses are public; the packed fighter properties are not automatically revealed.
2. A host opens a player lobby with a **100 cSHARD** confidential stake. A challenger selects their own three fighters and attempts to contribute another **100 cSHARD**. Both also pay their own network gas. Players can alternatively challenge pre-seeded guardian lobbies; guardian liquidity and refill behavior are handled by the contract.
3. The arena checks both encrypted escrow amounts and calls the FHE circuit on the two encrypted squads. If either side is insufficiently funded, the result is flagged invalid and the contract processes any eligible escrow refund; it is not a normal win. A player-hosted lobby closes after acceptance. The contract makes transfers based on the encrypted result **during this fight transaction**, not during the later proof-verification transaction.

### 3. How the three encrypted lanes are decided

The circuit compares one attacker fighter with one defender fighter in each lane without revealing either packed fighter word. It uses a fresh `FHE.randEuint32()` battle value, from which it derives an encrypted **0–7 jitter** for each side in each lane. For each fighter, conceptually:

```text
score = attack + defense + jitter
      + floor(attack / 4) if its realm has the advantage
      + floor(attack / 8) if its speed is strictly greater than its opponent's
```

Realm advantage follows the contract's cycle: **Ember → Tide → Gale → Stone → Ember**; the arrow means the first has the advantage over the second. Each lane goes to the challenger only if its score is **strictly greater**; a tied lane goes to the defender. The challenger wins the match by taking at least two of the three lanes; otherwise the defender wins. Named abilities on the character pages are lore, not separate combat abilities. The fight replay represents the revealed lane outcome bits; it is not a public replay of hidden stats, individual random draws or exact damage.

### 4. Decrypt, verify and find a fight by ID

1. A completed fight receives a **fight ID** (also called battle ID). This is distinct from its lobby ID and any tournament ID. The arena stores an encrypted result handle and makes it publicly decryptable when the fight executes. Anyone can request that result's decryption—even before the verification transaction—but the fighter words remain separately permissioned.
2. In the result screen select **Decrypt & verify result**. The Zama SDK obtains the public result and its KMS-signed decryption proof. Approve the separate `verifyBattleResult` transaction and wait for its confirmation. This transaction consumes gas and checks the signed result against the recorded handle. If valid and funded, it records the public winner and eligible XP; the contract rejects a second settlement for the same fight. XP is subject to daily and repeat-opponent limits.
3. If you leave, open **Veil Fight Lobby → Find a Fight**, enter the fight ID and select **Search fight**. Searching the public record is read-only. If it is still unverified, use **Decrypt & verify result** and confirm the wallet transaction. If a submission is pending, check its transaction before retrying. If the record is already verified, the app shows its public status instead of submitting a second proof.
4. The proof confirms that the disclosed result matches the recorded handle under Zama’s proof system. It does not independently prove the distribution of each random draw. Lobby pot transfers occur during the fight; tournament bracket advancement, where relevant, is a separate action.

### 5. Real Sepolia example: fight #1

| Evidence | Observed on the active arena |
| --- | --- |
| Arena / network | [`0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21`](https://sepolia.etherscan.io/address/0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21), Ethereum Sepolia, chain ID `11155111` |
| Lobby and fight | Player-hosted **lobby #5**, **fight #1**. The lobby record reports `isChampionBot = false`. |
| Fight transaction | [`0xcddf3d0381f76b970cd86b24b187f03cabbaf78959bfe46a1dd8780d87f8731f`](https://sepolia.etherscan.io/tx/0xcddf3d0381f76b970cd86b24b187f03cabbaf78959bfe46a1dd8780d87f8731f), successful in block `12335205`; emitted `LobbyFightResolved` for fight #1. |
| Proof verification | [`0xbe4fc69feedffb8799cc0804dbef497e68aaf0645f9ce5d20026d9225e160371`](https://sepolia.etherscan.io/tx/0xbe4fc69feedffb8799cc0804dbef497e68aaf0645f9ce5d20026d9225e160371), successful in block `12335210`; called `verifyBattleResult(1, ...)` and emitted `PublicDecryptionVerified` and `BattleVerified`. |
| Verified result | Public result mask **31** (`0b11111`): funded, challenger won the match and all three lanes. The battle record has `settledOnLeaderboard = true`; the `BattleVerified` event names the challenger as winner. |

The attacker/challenger was `0x76233C3D6c4D1A715Acad5D83031E686b2a88349`; the host/defender was `0x5C98f3e84Dbc650AD6fbA458525A6A07cdD7402c`. The result and addresses are public. `BattleXpAwarded` events record 120 XP to the challenger and 50 XP to the host for this fight. These receipts provide a real on-chain example of the fight and result-verification flow. Some explorer method or event names may require the repository ABI to decode.

**How to interpret a result mask:** bits 0–2 indicate challenger lane wins, bit 3 indicates the challenger won at least two lanes, and bit 4 indicates valid funding. A zero mask denotes an invalid/unfunded fight, not an ordinary defender victory. The contract verifies the mask against the battle's recorded encrypted handle before updating the verified record.

### Judge FAQ

- **Why does this game use FHE?** A sealed interface alone would not protect plaintext fighter data on-chain. VEILBORN uses encrypted fighter words so the arena can compute a fight while the players' fighter details remain protected by Zama's access controls.
- **Who can unmask a fighter?** The arena grants the owner permission to request private decryption of their fighter data; opponents are not automatically granted that permission.
- **How is the result verified?** The SDK obtains a KMS-signed public decryption proof for the recorded result handle. `verifyBattleResult` checks it on Sepolia and records the outcome and eligible XP.
- **How is chance generated?** The circuit uses Zama's encrypted on-chain pseudorandom functions for summons, fights and quests. See the rarity and character odds above. Result proofs verify the disclosed result against its handle, rather than providing a separate public proof of each random draw's distribution.
- **Where can I inspect a real fight?** Follow the two fight #1 transactions above or search fight ID `1` under **Find a Fight** in the current arena.

## Features and rules

| Feature | How it works |
| --- | --- |
| **Summon** | 100 cSHARD for three fighters. A request escrows payment; proof-verified settlement mints them. Pending requests can be cancelled. Revealing cards is presentation after minting, not another ownership transaction. |
| **Barracks and squads** | Choose three fighters and optionally save up to 20 named presets. A fighter can appear in multiple presets. Presets don't reserve fighters; availability is checked again when used. |
| **Veil Fight Lobby** | Each participant stakes 100 cSHARD in a three-lane fight. The encrypted result drives confidential pot settlement; result verification records eligible XP. The replay animates revealed lane bits, not invented damage. |
| **Twin Forge** | Match the same fighter archetype and rarity; 75 cSHARD. Each resulting stat is `min(4095, base + floor(donor / 4))`. Rarity stays the same, and the badge counts combined original contributors up to 255. Originals are burned only after successful proof settlement. |
| **Shadow Quests** | Ten sequential realms with five stages each, encrypted outcomes and proof-settled rewards. Quest rewards mint new cSHARD. |
| **Tournaments** | Four- or eight-player single elimination with host-chosen registration and battle deadlines. A host funds the winner's cSHARD prize; joining is free, but each qualifying lobby fight still has its normal 100 cSHARD stake **per player**, plus gas. See the tournament walkthrough below. |

**Combatants:** Ronin-9, Ember, Goliath, Spark, Shadow, Valkyrie, Orion, Nightshade, Ironclad and Kai. The fresh ten-character arena uses its own fighter encoding and contract deployment.

**Starter faucet:** The deployed cSHARD contract permits one 500 cSHARD starter claim per wallet address for this deployment. This does not prevent one person from using multiple wallets, and it does not affect other reward or purchase mechanisms. A new deployment has a separate claim history. The inherited `FAUCET_COOLDOWN` getter is a legacy compatibility constant and does not govern this token’s overridden claim function. Sepolia ETH is required for gas.

**Summon odds:** Assuming uniform distribution of the implemented 8-bit FHE roll, Common 60.15625%, Rare 25%, Epic 10.9375% and Legendary 3.90625%. These are algorithmic probabilities, not a per-roll public fairness proof.

**Starting fighter stats:** For ordinary newly summoned, unforged fighters, attack, defense and speed are fixed by character and rarity. Two originals of the same character and rarity have identical stats; different characters may have different totals, and each higher rarity has greater starting power. Fusion increases stats using the formula above. NPC guardians can have an additional configured stat bias. Character and rarity are selected using encrypted randomness.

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
│   └── test/                       # Hardhat contract regression tests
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

## Encrypted gameplay and player control

- **Your fighters:** Character, rarity and stats are held in an encrypted fighter word. Your wallet is authorized to decrypt your own fighters; opponents aren't automatically granted that permission.
- **Your squad:** Choose and order three fighters. The opponent's fighter details are presented as sealed, and combat evaluates encrypted values.
- **Your cSHARD:** ERC-7984 keeps balances encrypted, with permissioned access for in-game transfers.
- **The result:** The result handle becomes publicly decryptable after a fight, and anyone can submit its signed proof for on-chain verification. Wallet addresses, fighter IDs, transactions and verified outcomes are public; the published game rules also determine original stat profiles.
- **Tournaments:** Players commit a squad before revealing its ordered fighter IDs and salt. Keep the reveal backup safe until it is needed.

## Sepolia contracts and verification

| Contract | Address | Deployment block |
| --- | --- | ---: |
| VeilbornArenaTen | [`0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21`](https://sepolia.etherscan.io/address/0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21) | 12328564 |
| VeilShardOnce (cSHARD) | [`0x0C10601bD98450544d68D33E4C8f6bcEB2044968`](https://sepolia.etherscan.io/address/0x0C10601bD98450544d68D33E4C8f6bcEB2044968) | 12328562 |
| VeilFHECircuitTen | [`0x25e3d517124fa9683Fd236Fc717aBaCf521f0912`](https://sepolia.etherscan.io/address/0x25e3d517124fa9683Fd236Fc717aBaCf521f0912) | 12328563 |
| Two-phase prize tournament V3 | [`0x9Eac0AF71BD77799a584DF1d59BD0D4Fe5F3fF3c`](https://sepolia.etherscan.io/address/0x9Eac0AF71BD77799a584DF1d59BD0D4Fe5F3fF3c) | 12328567 |

These addresses are the active **Sepolia testnet** contracts. The deployer is [`0x76233C3D6c4D1A715Acad5D83031E686b2a88349`](https://sepolia.etherscan.io/address/0x76233C3D6c4D1A715Acad5D83031E686b2a88349). Contract source is linked below; Etherscan source verification is not yet confirmed.

The fresh arena is a new testnet deployment: fighters, cSHARD, XP and quest progress are separate from the prior contracts and are not migrated. Four seeded NPC guardians have three fighters and one lobby each; player accounts start with none. The current hosted frontend bundle contains this active arena address; verify the rest of the hosted configuration before submission. If Telegram is enabled, update the backend `ARENA_ADDRESS` and `TELEGRAM_START_BLOCK` (12328564) and restart its single worker. Existing watcher cursor state may need appropriate reinitialization; do not reuse the old arena address.

For the backend Telegram watcher, set these **public, non-secret** deployment values in your backend environment and restart the worker:

```dotenv
ARENA_ADDRESS=0x2201fB74D30338a6aC7A8EE10623D1bE7E759d21
TELEGRAM_START_BLOCK=12328564
```

`ARENA_ADDRESS` identifies the game contract; it is not a wallet address, a private key, or a MongoDB connection string. Configure bot and database credentials separately and privately.

Key source: [arena](contracts/contracts/VeilbornArenaTen.sol), [FHE circuit](contracts/contracts/VeilFHECircuitTen.sol), [cSHARD](contracts/contracts/VeilShardOnce.sol), [two-phase prize tournament](contracts/contracts/VeilPrizeTournamentV3.sol), and [frontend deployment manifest](frontend/src/contracts/deployments.json).

A live [summon settlement](https://sepolia.etherscan.io/tx/0x92b30de8d7e53c32b823d8ac415afebb52baa318081eafa640e4e5219af04e46) and [fight #1 result verification](https://sepolia.etherscan.io/tx/0xbe4fc69feedffb8799cc0804dbef497e68aaf0645f9ce5d20026d9225e160371) demonstrate the deployed Sepolia flow.

## Future improvements

- Expand community playtesting and accessibility refinements.
- Continue security and privacy reviews, dependency maintenance and contract source verification.
- Extend tournament experiences, replayability and notification reliability.
- Explore additional ways to make encrypted game randomness and result verification easier to inspect.

## Local setup and tests

**Prerequisites:** Node.js 22 or newer is recommended by the installed Zama SDK, npm, a Sepolia wallet, Sepolia ETH and network access to an RPC and Zama services. Dependency scans have flagged a critical MongoDB driver advisory; review and remediate affected dependencies before production use. The frontend can be explored without deploying contracts. Do not place private keys or bot secrets in frontend files or share them with judges.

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
# Targeted permission, combat and tournament regression checks:
npx hardhat test test/PrivacyPermissions.test.ts test/TenFighters.test.ts test/OnceTournamentIntegration.test.ts
```

The frontend deployment manifest points to Sepolia. The backend is optional: without `VITE_API_URL`, supported profile and squad storage is browser-local; configured API failures do not silently fall back. To use the API, configure `VITE_API_URL` in the frontend and follow the backend and Telegram setup below. When on-chain quests are unavailable, the app does not offer the former browser-only quest mode.

For Vercel, set the project root to `frontend`; `frontend/vercel.json` configures the SPA fallback for `/guide`, `/combatants`, and `/protocol`. For other static hosts, configure an equivalent rewrite to `index.html`. Media files are under `frontend/public/video/`; the supplied music is at `frontend/public/audio/music.mp3`.

## Backend and Telegram lobby alerts

1. In `backend`, run `npm ci`, copy `.env.example` to `.env`, and privately configure `MONGODB_URI`, `AUTH_SECRET` (at least 32 random characters), `CORS_ORIGINS`, `NODE_ENV=production` and `PORT`. Host an HTTPS-accessible backend with persistent MongoDB and **one worker**. Set `CORS_ORIGINS` to the exact frontend origin with no trailing slash (comma-separated for multiple origins). Set frontend `VITE_API_URL` to the backend origin and redeploy the frontend.
2. Create a bot through Telegram BotFather. If a bot token was shared in chat or otherwise exposed, **revoke it and generate a replacement**. Privately set `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME` (without @), `TELEGRAM_WEBHOOK_SECRET` (random letters, digits, `_` or `-`), `SEPOLIA_RPC_URL`, and the active `ARENA_ADDRESS` in the backend. Never put secrets in frontend variables or source control. Optionally set `TELEGRAM_START_BLOCK` before the first startup to backfill historical events.
3. In a trusted terminal, privately export the same bot token and webhook secret, plus `TELEGRAM_WEBHOOK_URL` set to your HTTPS backend's `/api/telegram/webhook` endpoint. Run `npm run telegram:webhook` from `backend`. Do not put credentials in commands or chat. Telegram supports only one webhook per bot.
4. In Veil Lobby, connect your wallet, choose **Connect Telegram**, sign the wallet challenge, open the one-time link and press Start in the bot. The link expires after ten minutes and is single-use. The bot confirms a valid link, and the lobby shows **Connected** automatically when you return (while pending it checks about every five seconds). Connect is disabled while linked; use **Disconnect Telegram** to stop alerts. If it does not connect, request and open a fresh link. Every linked wallet receives a notification when a player opens a new lobby; preset bot lobbies are excluded. All linked wallets, including the host, receive the new-lobby notification. A second wallet challenging the host creates a fight; after six confirmations the backend alerts the linked host. A separate result alert follows proof verification. Disconnect Telegram to stop alerts.

The connection badge shows the Telegram username if Telegram supplied one when linking. Older links may show “username not available”; reconnecting can supply it, but some Telegram users do not have a username. Status is wallet-scoped, not public. A new tab or expired authorization may require you to choose **Verify or connect Telegram** and sign once; no unsolicited signature is requested. A read-only status token is held in tab session storage for up to 12 hours so status can refresh without repeated prompts; it cannot perform wallet writes. Anyone with access to that tab's storage (including malicious scripts) could read that wallet's Telegram connection status, so use a trusted device and browser.

**Configuration notes:** Use the bot username without `@`. `TELEGRAM_WEBHOOK_SECRET` is a separate random shared secret, not the BotFather token; generate one privately with `openssl rand -hex 32`, use the same value for backend configuration and webhook registration, and never share it. The registration script reads shell environment variables, not `backend/.env` automatically. For a keyless Sepolia test RPC, `https://ethereum-sepolia-rpc.publicnode.com` is supported; production-like monitoring should use a provider with suitable uptime, rate limits and `eth_getLogs` history. `TOURNAMENT_V2_ADDRESS` is only for the optional **legacy V2** discovery endpoint. Leave it empty for the current V3 arena; do not put the V3 address in this setting. V3 discovery reads the current manifest on-chain.

The new-lobby feed uses a separate persistent cursor. On first activation it starts at the current six-confirmation-safe block rather than replaying older lobbies; events observed while the worker is later offline can be processed when it resumes. An alert reports that a lobby opened, not that it is still available. The lobby list auto-refreshes about every 12 seconds while visible and also has a **Refresh lobby** button; actual timing depends on the RPC and network.

The `/api/health` endpoint checks API and database health, not bot authentication, webhook registration, delivery or an individual wallet's link. The API root (`/`) is not a homepage and may return `Cannot GET /`; the Telegram webhook accepts POST, not a browser GET. Registering a webhook replaces any existing webhook for that bot, so verify the intended bot and backend before doing so. Never share bot tokens, webhook secrets or one-time linking URLs.

Sleeping hosts can delay alerts; retries or reorganizations can produce duplicates. Alerts are queued per linked wallet: multiple linked wallets using the same Telegram chat may receive multiple messages. A single configured watcher tracks one arena address, so switching deployments also requires updating its backend configuration. Alerts are not tournament registration notifications.

### Tournament backups

Keep a private backup of each tournament reveal secret **and its ordered three fighter IDs**. The reveal publishes those IDs and the salt; it does not reveal encrypted stats. Registration and battle deadlines are separate; incomplete brackets can be cancelled with eligible host refunds. Assets on separate testnet deployments remain on those contracts and are not migrated. Verify payout or refund proofs on-chain.

### Database reset (optional and destructive)

No database reset is required for an on-chain redeployment. A MongoDB wipe deletes **every document** in the chosen database, including profiles, squads, Telegram links, jobs and notification cursors. It does not delete on-chain assets or browser-local data. It retains collections and indexes; a failure can leave a partial wipe.

1. Back up the exact **test** database, stop backend workers, and privately configure `MONGODB_URI` in `backend/.env` (or the process environment). Never put credentials in the command or share the URI.
2. From `backend`, run `npm ci` if needed, then run the dry run: `node clear-db.js --db veilborn` (use your actual database name). Check the printed host, database and collection counts.
3. Only if they are correct, execute: `node clear-db.js --db veilborn --execute --confirm-db veilborn --confirm-host YOUR-CLUSTER-HOST --confirm-wipe DELETE_ALL_DOCUMENTS`. Replace `YOUR-CLUSTER-HOST` with the exact host value from the dry run, and use your actual database name in both database arguments. For a standard replica-set URI, the host value is the entire comma-separated seed list including ports; for a single-host or SRV URI, use the host shown by the script. The script deletes without further prompts; the confirmations are mandatory.
4. Restart the backend worker. If Telegram cursors were deleted, the watcher may scan again from `TELEGRAM_START_BLOCK` and could enqueue historical events. `node clear-db.js --help` shows usage. The equivalent npm command is `npm run db:clear --` followed by the same arguments.

### Before pushing to GitHub

Only the **root README.md** is allowed by `.gitignore`; all other Markdown files remain local. Secrets, dependencies and generated output are ignored. Review public addresses and transaction journals before publishing and confirm rights to bundled music and artwork. Git ignore rules do not untrack files or erase history: inspect `git status --short` and `git ls-files -ci --exclude-standard`, remove specifically reviewed tracked files with `git rm --cached -- path/to/file`, and rotate exposed credentials.
