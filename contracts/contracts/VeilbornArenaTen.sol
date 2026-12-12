// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {VeilShard} from "./VeilShard.sol";
import {VeilFHECircuitTen} from "./VeilFHECircuitTen.sol";

/// @title VeilbornArena — Confidential Veil Fighter Arena, Tiered XP & 100-Shard Veil Fight Lobby
/// @notice Tagline: "You only ever know your own strength."
contract VeilbornArenaTen is ZamaEthereumConfig, Ownable {
    uint64 public constant PACK_COST = 100_000_000;      // 100 cSHARD (Summons 3 Combatants)
    uint64 public constant FORGE_COST = 75_000_000;      //  75 cSHARD (Twin Name + Same Rarity Fusion)
    uint64 public constant SCOUT_COST = 25_000_000;      //  25 cSHARD (1 Confidential Recon Clue)
    uint64 public constant AMBUSH_COST = 40_000_000;     //  40 cSHARD (Async Guard Raid)
    uint64 public constant AMBUSH_WIN = 70_000_000;      //  70 cSHARD
    uint64 public constant REPEL_REWARD = 30_000_000;    //  30 cSHARD
    uint64 public constant LOBBY_STAKE = 100_000_000;    // 100 cSHARD
    uint64 public constant LOBBY_POT = 200_000_000;      // 200 cSHARD total payout to winner
    uint256 public constant AMBUSH_COOLDOWN = 3 minutes;

    VeilShard public immutable shardToken;

    struct PlayerProfile {
        string handle;
        uint32 xp;
        uint32 wins;
        uint32 losses;
        uint32 successfulDefenses;
        bool hasDefenseSquad;
        bool isNpcGuardian;
    }

    struct FighterMeta {
        address owner;
        bool burned;
        euint64 packedData;
    }

    struct LobbyChallenge {
        uint256 lobbyId;
        address host;
        uint256[3] hostFighterIds;
        euint64 hostEscrow;
        bool active;
        bool isChampionBot;
        uint40 createdAt;
        uint256 lastBattleId;
    }

    struct BattleRecord {
        address attacker;
        address defender;
        uint40 timestamp;
        uint8 fightTier;
        bool isLobbyFight;
        bool settledOnLeaderboard;
        uint8 revealedMask;
        euint8 encryptedMask;
    }

    struct Quest {
        uint8 realm;
        uint8 stage;
        uint40 readyAt;
        uint256[3] fighterIds;
        ebool encryptedVictory;
        bool revealRequested;
        bool exists;
    }
    mapping(address => Quest) private activeQuest;
    mapping(address => uint8) public nextQuestLevel; // 0..50; strictly sequential
    mapping(uint256 => bool) public fighterOnQuest;
    event QuestStarted(address indexed player, uint8 realm, uint8 stage, uint40 readyAt);
    event QuestRevealRequested(address indexed player, bytes32 resultHandle);
    event QuestSettled(address indexed player, uint8 realm, uint8 stage, bool victory, uint64 bountyRaw, uint32 xp);
    error QuestActive();
    error NoQuest();
    error QuestNotReady();
    error QuestStageLocked();
    error QuestCardUnavailable();
    error QuestRevealNotRequested();

    // A forge is committed first, then completed only after a KMS-signed
    // decryption proves both a matching pair and full encrypted payment.
    struct PendingForge {
        uint256 idA;
        uint256 idB;
        euint64 escrow;
        euint64 forgedWord;
        ebool eligible;
        bool exists;
    }
    mapping(address => PendingForge) private pendingForges;
    mapping(uint256 => bool) public fighterInForge;
    event ForgeStarted(address indexed player, uint256 idA, uint256 idB, bytes32 eligibilityHandle);
    event ForgeRejected(address indexed player, uint256 idA, uint256 idB);
    event ForgeCancelled(address indexed player, uint256 idA, uint256 idB);
    error ForgeAlreadyPending();
    error NoPendingForge();
    error ForgeCardUnavailable();

    struct PendingSummon { euint64 escrow; ebool paid; bool exists; }
    mapping(address => PendingSummon) private pendingSummons;
    event SummonStarted(address indexed player, bytes32 paymentHandle);
    event SummonRejected(address indexed player);
    event SummonCancelled(address indexed player);
    error SummonAlreadyPending();
    error NoPendingSummon();

    uint32 public constant DAILY_BATTLE_XP_CAP = 1000;
    mapping(address => uint256) public battleXpDay;
    mapping(address => uint32) public battleXpToday;
    mapping(address => mapping(address => uint256)) public battleXpPairDay;
    event BattleXpAwarded(uint256 indexed battleId, address indexed player, uint32 amount);
    event BattleInvalid(uint256 indexed battleId);

    uint256 public nextFighterId = 1;
    uint256 public nextLobbyId = 1;
    uint256 public nextBattleId = 1;

    mapping(address => PlayerProfile) public profiles;
    mapping(address => bool) private listedInDirectory;
    address[] public commanderDirectory;

    mapping(uint256 => FighterMeta) private fighters;
    mapping(address => uint256[]) private ownedFighterIds;
    mapping(address => uint256[3]) public defenseSquad;

    mapping(uint256 => LobbyChallenge) public lobbies;
    mapping(address => uint256) public activeLobbyOfHost;
    uint256[] private allLobbyIds;

    mapping(address => mapping(address => uint256)) public lastAmbushAt;
    mapping(address => mapping(address => euint8)) private latestScoutClue;
    mapping(uint256 => BattleRecord) public battles;
    // Hashes bind tournament entries to the ordered squads used in each lobby fight.
    // The underlying IDs are already public in lobby state or transaction calldata.
    mapping(uint256 => mapping(address => bytes32)) public battleSquadHash;

    event HandleRegistered(address indexed player, string handle);
    event PackOpened(address indexed player, uint256[3] fighterIds);
    event FightersForged(address indexed player, uint256 burnedA, uint256 burnedB, uint256 newFighterId);
    event DefenseSquadSet(address indexed player);
    event LobbyEntered(uint256 indexed lobbyId, address indexed host, bool isChampionBot);
    event LobbyCancelled(uint256 indexed lobbyId, address indexed host);
    event LobbyFightResolved(
        uint256 indexed lobbyId,
        uint256 indexed battleId,
        address indexed challenger,
        address host,
        uint8 fightTier,
        uint32 engagementXpAwarded,
        bytes32 resultHandle
    );
    event DefenderScouted(address indexed attacker, address indexed defender, uint8 clueType, bytes32 clueHandle);
    event AmbushResolved(
        uint256 indexed battleId,
        address indexed attacker,
        address indexed defender,
        uint8 fightTier,
        uint32 engagementXpAwarded,
        bytes32 resultHandle
    );
    event BattleVerified(
        uint256 indexed battleId,
        address indexed winner,
        uint8 resultMask,
        uint32 victoryBonusXp
    );

    error NotCardOwner();
    error CardAlreadyBurned();
    error DuplicateSquadCard();
    error DefenderNotReady();
    error CannotFightSelf();
    error CooldownActive(uint256 readyAt);
    error InvalidClueType();
    error BattleAlreadySettled();
    error AlreadyInLobby(uint256 existingLobbyId);
    error LobbyNotOpen();
    error NotLobbyHost();
    error CardLockedInActiveLobby();
    error InsufficientShardVault();

    constructor(address _shardToken, address initialOwner) Ownable(initialOwner) {
        shardToken = VeilShard(_shardToken);
    }

    // -------------------------------------------------------------------------
    // XP & Division Schedule ("Higher the fight, higher the XP")
    // -------------------------------------------------------------------------

    function getDivisionTier(uint32 xp) public pure returns (uint8) {
        if (xp >= 1800) return 4;
        if (xp >= 800) return 3;
        if (xp >= 300) return 2;
        return 1;
    }

    function getTierXpSchedule(
        uint8 fightTier,
        bool isLobbyFight
    ) public pure returns (uint32 winnerTotalXp, uint32 loserEngageXp) {
        if (isLobbyFight) {
            if (fightTier >= 4) return (550, 225);
            if (fightTier == 3) return (340, 140);
            if (fightTier == 2) return (200, 85);
            return (120, 50);
        } else {
            if (fightTier >= 4) return (385, 160);
            if (fightTier == 3) return (240, 100);
            if (fightTier == 2) return (140, 60);
            return (85, 35);
        }
    }

    function previewBoutXp(
        address fighterA,
        address fighterB,
        bool isLobbyFight
    ) public view returns (uint8 fightTier, uint32 winnerXp, uint32 loserXp) {
        uint8 tierA = getDivisionTier(profiles[fighterA].xp);
        uint8 tierB = getDivisionTier(profiles[fighterB].xp);
        fightTier = tierA >= tierB ? tierA : tierB;
        (winnerXp, loserXp) = getTierXpSchedule(fightTier, isLobbyFight);
    }

    // -------------------------------------------------------------------------
    // 1. Identity & Veil Champion Seeding
    // -------------------------------------------------------------------------

    function setHandle(string calldata handle) external {
        _ensureCommanderListed(msg.sender);
        profiles[msg.sender].handle = handle;
        emit HandleRegistered(msg.sender, handle);
    }

    function seedArenaChampion(
        address championAddr,
        string calldata name,
        uint8 fixedArchetype,
        uint16 statBias,
        uint32 initialXp
    ) external onlyOwner {
        _ensureCommanderListed(championAddr);
        profiles[championAddr].handle = name;
        profiles[championAddr].xp = initialXp;
        profiles[championAddr].isNpcGuardian = true;
        profiles[championAddr].hasDefenseSquad = true;

        uint256[3] memory cIds;
        for (uint256 i = 0; i < 3; i++) {
            euint64 card = VeilFHECircuitTen.rollEncryptedFighter(
                FHE.asEbool(true),
                statBias,
                true,
                uint8((uint256(fixedArchetype) + i) % 10)
            );
            uint256 fId = nextFighterId++;
            fighters[fId] = FighterMeta({owner: championAddr, burned: false, packedData: card});
            FHE.allowThis(card);
            cIds[i] = fId;
        }
        defenseSquad[championAddr] = cIds;

        euint64 botStake = FHE.asEuint64(LOBBY_STAKE);
        FHE.allowTransient(botStake, address(shardToken));
        shardToken.mintConfidentialReward(address(this), botStake);
        FHE.allowThis(botStake);

        uint256 lId = nextLobbyId++;
        lobbies[lId] = LobbyChallenge({
            lobbyId: lId,
            host: championAddr,
            hostFighterIds: cIds,
            hostEscrow: botStake,
            active: true,
            isChampionBot: true,
            createdAt: uint40(block.timestamp),
            lastBattleId: 0
        });
        activeLobbyOfHost[championAddr] = lId;
        allLobbyIds.push(lId);

        emit LobbyEntered(lId, championAddr, true);
    }

    // -------------------------------------------------------------------------
    // 2. Summon Combatants (Requires Initialized cSHARD Vault; 100 cSHARD / 3)
    // -------------------------------------------------------------------------

    /// @notice Escrow the payment; no cards are created before its verified result.
    function startSummon() external {
        if (pendingSummons[msg.sender].exists) revert SummonAlreadyPending();
        _requireVault(msg.sender);
        euint64 cost = FHE.asEuint64(PACK_COST);
        FHE.allowTransient(cost, address(shardToken));
        euint64 escrow = shardToken.confidentialTransferFrom(msg.sender, address(this), cost);
        ebool paid = FHE.ge(escrow, PACK_COST);
        FHE.allowThis(escrow);
        FHE.allowThis(paid);
        FHE.makePubliclyDecryptable(paid);
        pendingSummons[msg.sender] = PendingSummon(escrow, paid, true);
        emit SummonStarted(msg.sender, FHE.toBytes32(paid));
    }

    function getPendingSummon(address player) external view returns (bytes32 paymentHandle, bool exists) {
        PendingSummon storage pending = pendingSummons[player];
        return (FHE.toBytes32(pending.paid), pending.exists);
    }

    /// @notice A signed false result mints nothing; a signed true result rolls three cards.
    function settleSummon(bool paid, bytes calldata proof) external {
        PendingSummon storage pending = pendingSummons[msg.sender];
        if (!pending.exists) revert NoPendingSummon();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(pending.paid);
        FHE.checkSignatures(handles, abi.encode(paid), proof);
        delete pendingSummons[msg.sender];
        if (!paid) { emit SummonRejected(msg.sender); return; }
        _ensureCommanderListed(msg.sender);
        uint256[3] memory mintedIds;
        for (uint256 i = 0; i < 3; i++) {
            euint64 packedCard = VeilFHECircuitTen.rollEncryptedFighter(FHE.asEbool(true), 0, false, 0);
            uint256 fId = nextFighterId++;
            fighters[fId] = FighterMeta({owner: msg.sender, burned: false, packedData: packedCard});
            ownedFighterIds[msg.sender].push(fId);
            FHE.allowThis(packedCard);
            FHE.allow(packedCard, msg.sender);
            mintedIds[i] = fId;
        }
        emit PackOpened(msg.sender, mintedIds);
    }

    /// @notice Recover escrow without a KMS proof if the user cannot settle.
    function cancelSummon() external {
        PendingSummon storage pending = pendingSummons[msg.sender];
        if (!pending.exists) revert NoPendingSummon();
        euint64 escrow = pending.escrow;
        delete pendingSummons[msg.sender];
        FHE.allowTransient(escrow, address(shardToken));
        shardToken.confidentialTransfer(msg.sender, escrow);
        emit SummonCancelled(msg.sender);
    }

    // -------------------------------------------------------------------------
    // 3. Twin Forge (STRICT RULE: Must Match Combatant Name AND Rarity!)
    // -------------------------------------------------------------------------

    /// @notice Escrow only for an encrypted matching pair and lock both fighters.
    /// The single public result reveals only whether the request can be settled.
    function startForge(uint256 idA, uint256 idB) external {
        if (pendingForges[msg.sender].exists) revert ForgeAlreadyPending();
        if (idA == idB) revert DuplicateSquadCard();
        if (fighterOnQuest[idA] || fighterOnQuest[idB]) revert QuestCardUnavailable();
        if (fighterInForge[idA] || fighterInForge[idB]) revert ForgeCardUnavailable();
        if (_isCardInActiveLobby(msg.sender, idA) || _isCardInActiveLobby(msg.sender, idB)) revert CardLockedInActiveLobby();
        if (profiles[msg.sender].hasDefenseSquad) {
            uint256[3] storage guard = defenseSquad[msg.sender];
            if (guard[0] == idA || guard[1] == idA || guard[2] == idA || guard[0] == idB || guard[1] == idB || guard[2] == idB) revert ForgeCardUnavailable();
        }
        FighterMeta storage fA = fighters[idA];
        FighterMeta storage fB = fighters[idB];
        if (fA.owner != msg.sender || fB.owner != msg.sender) revert NotCardOwner();
        if (fA.burned || fB.burned) revert CardAlreadyBurned();
        _requireVault(msg.sender);

        (ebool matchOk, euint64 forgedWord) = VeilFHECircuitTen.computeStrictForgedWord(fA.packedData, fB.packedData);
        // A non-match transfers zero. ERC-7984 transfers either the whole
        // requested amount or zero, including when the balance is insufficient.
        euint64 requested = FHE.select(matchOk, FHE.asEuint64(FORGE_COST), FHE.asEuint64(0));
        FHE.allowTransient(requested, address(shardToken));
        euint64 escrow = shardToken.confidentialTransferFrom(msg.sender, address(this), requested);
        ebool eligible = FHE.and(matchOk, FHE.ge(escrow, FORGE_COST));
        FHE.allowThis(escrow);
        FHE.allowThis(forgedWord);
        FHE.allowThis(eligible);
        FHE.makePubliclyDecryptable(eligible);
        fighterInForge[idA] = true;
        fighterInForge[idB] = true;
        pendingForges[msg.sender] = PendingForge(idA, idB, escrow, forgedWord, eligible, true);
        emit ForgeStarted(msg.sender, idA, idB, FHE.toBytes32(eligible));
    }

    function getPendingForge(address player) external view returns (uint256 idA, uint256 idB, bytes32 eligibilityHandle, bool exists) {
        PendingForge storage f = pendingForges[player];
        return (f.idA, f.idB, FHE.toBytes32(f.eligible), f.exists);
    }

    /// @notice A false proof unlocks both fighters. True burns them and mints
    /// the committed fused fighter. A fake, stale or replayed proof fails.
    function settleForge(bool eligible, bytes calldata decryptionProof) external {
        PendingForge storage pending = pendingForges[msg.sender];
        if (!pending.exists) revert NoPendingForge();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(pending.eligible);
        FHE.checkSignatures(handles, abi.encode(eligible), decryptionProof);
        uint256 idA = pending.idA;
        uint256 idB = pending.idB;
        euint64 forgedWord = pending.forgedWord;
        delete pendingForges[msg.sender];
        fighterInForge[idA] = false;
        fighterInForge[idB] = false;
        if (!eligible) {
            // Ineligible implies the confidential transfer was zero: a
            // mismatch requested zero; insufficient balance transferred zero.
            emit ForgeRejected(msg.sender, idA, idB);
            return;
        }
        fighters[idA].burned = true;
        fighters[idB].burned = true;
        uint256 newId = nextFighterId++;
        fighters[newId] = FighterMeta(msg.sender, false, forgedWord);
        ownedFighterIds[msg.sender].push(newId);
        FHE.allowThis(forgedWord);
        FHE.allow(forgedWord, msg.sender);
        emit FightersForged(msg.sender, idA, idB, newId);
    }

    /// @notice Recovery if the KMS or wallet cannot complete the proof. The
    /// actual encrypted escrow (75 or zero) is returned without disclosing it.
    function cancelForge() external {
        PendingForge storage pending = pendingForges[msg.sender];
        if (!pending.exists) revert NoPendingForge();
        uint256 idA = pending.idA;
        uint256 idB = pending.idB;
        euint64 escrow = pending.escrow;
        delete pendingForges[msg.sender];
        fighterInForge[idA] = false;
        fighterInForge[idB] = false;
        FHE.allowTransient(escrow, address(shardToken));
        shardToken.confidentialTransfer(msg.sender, escrow);
        emit ForgeCancelled(msg.sender, idA, idB);
    }

    // -------------------------------------------------------------------------
    // 4. Veil Fight Lobby (100 cSHARD Escrow + Tiered Engagement & Victory XP!)
    // -------------------------------------------------------------------------

    function enterFightLobby(uint256[3] calldata fighterIds) external returns (uint256 lobbyId) {
        _requireVault(msg.sender);
        uint256 existing = activeLobbyOfHost[msg.sender];
        if (existing != 0 && lobbies[existing].active) {
            revert AlreadyInLobby(existing);
        }
        _validateOwnedTrio(msg.sender, fighterIds);
        _ensureCommanderListed(msg.sender);

        euint64 stakeAmount = FHE.asEuint64(LOBBY_STAKE);
        FHE.allowTransient(stakeAmount, address(shardToken));
        euint64 escrowed = shardToken.confidentialTransferFrom(msg.sender, address(this), stakeAmount);
        FHE.allowThis(escrowed);

        lobbyId = nextLobbyId++;
        lobbies[lobbyId] = LobbyChallenge({
            lobbyId: lobbyId,
            host: msg.sender,
            hostFighterIds: fighterIds,
            hostEscrow: escrowed,
            active: true,
            isChampionBot: false,
            createdAt: uint40(block.timestamp),
            lastBattleId: 0
        });
        activeLobbyOfHost[msg.sender] = lobbyId;
        allLobbyIds.push(lobbyId);

        emit LobbyEntered(lobbyId, msg.sender, false);
    }

    function cancelFightLobby(uint256 lobbyId) external {
        LobbyChallenge storage l = lobbies[lobbyId];
        if (!l.active || l.isChampionBot) revert LobbyNotOpen();
        if (l.host != msg.sender) revert NotLobbyHost();

        l.active = false;
        activeLobbyOfHost[msg.sender] = 0;

        FHE.allowTransient(l.hostEscrow, address(shardToken));
        shardToken.confidentialTransfer(msg.sender, l.hostEscrow);

        emit LobbyCancelled(lobbyId, msg.sender);
    }

    function acceptLobbyFight(
        uint256 lobbyId,
        uint256[3] calldata challengerFighterIds
    ) external returns (uint256 battleId) {
        _requireVault(msg.sender);
        LobbyChallenge storage l = lobbies[lobbyId];
        if (!l.active) revert LobbyNotOpen();
        if (l.host == msg.sender) revert CannotFightSelf();
        _validateOwnedTrio(msg.sender, challengerFighterIds);
        _ensureCommanderListed(msg.sender);

        euint64 stakeReq = FHE.asEuint64(LOBBY_STAKE);
        FHE.allowTransient(stakeReq, address(shardToken));
        euint64 challengerEscrow = shardToken.confidentialTransferFrom(msg.sender, address(this), stakeReq);

        ebool hostFunded = FHE.ge(l.hostEscrow, LOBBY_STAKE);
        ebool chalFunded = FHE.ge(challengerEscrow, LOBBY_STAKE);
        ebool bothFunded = FHE.and(hostFunded, chalFunded);

        (ebool challengerWon, euint8 resultMask) = VeilFHECircuitTen.evaluateThreeLanes(
            bothFunded,
            _loadWords(challengerFighterIds),
            _loadWords(l.hostFighterIds)
        );

        _settleLobbyPot(l, challengerEscrow, bothFunded, challengerWon);

        (uint8 fightTier, , uint32 engageXp) = previewBoutXp(msg.sender, l.host, true);
        // XP is awarded only after the funding/outcome proof is verified.

        battleId = nextBattleId++;
        battleSquadHash[battleId][msg.sender] = keccak256(abi.encode(challengerFighterIds));
        battleSquadHash[battleId][l.host] = keccak256(abi.encode(l.hostFighterIds));
        l.lastBattleId = battleId;

        battles[battleId] = BattleRecord({
            attacker: msg.sender,
            defender: l.host,
            timestamp: uint40(block.timestamp),
            fightTier: fightTier,
            isLobbyFight: true,
            settledOnLeaderboard: false,
            revealedMask: 0,
            encryptedMask: resultMask
        });

        FHE.allowThis(resultMask);
        FHE.makePubliclyDecryptable(resultMask);

        emit LobbyFightResolved(
            lobbyId,
            battleId,
            msg.sender,
            l.host,
            fightTier,
            engageXp,
            FHE.toBytes32(resultMask)
        );
    }

    // -------------------------------------------------------------------------
    // 5. Hidden Guard Squad, Scouting & Async Shadow Raid
    // -------------------------------------------------------------------------

    function setDefenseSquad(uint256[3] calldata cardIds) external {
        _validateOwnedTrio(msg.sender, cardIds);
        _ensureCommanderListed(msg.sender);
        defenseSquad[msg.sender] = cardIds;
        profiles[msg.sender].hasDefenseSquad = true;
        emit DefenseSquadSet(msg.sender);
    }

    /// @notice Retire a legacy guard squad so its fighters can join quests.
    function clearDefenseSquad() external {
        profiles[msg.sender].hasDefenseSquad = false;
        delete defenseSquad[msg.sender];
        emit DefenseSquadSet(msg.sender);
    }

    function scoutDefender(address defender, uint8 clueType, uint256 myLeadCardId) external returns (euint8 clue) {
        if (!profiles[defender].hasDefenseSquad) revert DefenderNotReady();
        if (clueType > 2) revert InvalidClueType();
        if (clueType == 1 && fighters[myLeadCardId].owner != msg.sender) revert NotCardOwner();
        if (clueType == 1 && fighterOnQuest[myLeadCardId]) revert QuestCardUnavailable();
        if (clueType == 1 && fighterInForge[myLeadCardId]) revert ForgeCardUnavailable();

        ebool paid = _chargeConfidentialFee(SCOUT_COST);
        euint8 rawClue = VeilFHECircuitTen.computeScoutClue(
            clueType,
            _loadWords(defenseSquad[defender]),
            fighters[myLeadCardId].packedData
        );

        clue = FHE.select(paid, rawClue, FHE.asEuint8(255));
        latestScoutClue[msg.sender][defender] = clue;

        FHE.allowThis(clue);
        FHE.allow(clue, msg.sender);

        emit DefenderScouted(msg.sender, defender, clueType, FHE.toBytes32(clue));
    }

    function ambush(address defender, uint256[3] calldata attackCardIds) external returns (uint256 battleId) {
        if (defender == msg.sender) revert CannotFightSelf();
        if (!profiles[defender].hasDefenseSquad) revert DefenderNotReady();
        _validateOwnedTrio(msg.sender, attackCardIds);
        _ensureCommanderListed(msg.sender);

        if (!profiles[defender].isNpcGuardian) {
            uint256 readyAt = lastAmbushAt[msg.sender][defender] + AMBUSH_COOLDOWN;
            if (block.timestamp < readyAt) revert CooldownActive(readyAt);
            lastAmbushAt[msg.sender][defender] = block.timestamp;
        }

        ebool paid = _chargeConfidentialFee(AMBUSH_COST);
        (ebool matchWon, euint8 resultMask) = VeilFHECircuitTen.evaluateThreeLanes(
            paid,
            _loadWords(attackCardIds),
            _loadWords(defenseSquad[defender])
        );

        euint64 attackerPayout = FHE.select(matchWon, FHE.asEuint64(AMBUSH_WIN), FHE.asEuint64(0));
        FHE.allowTransient(attackerPayout, address(shardToken));
        shardToken.mintConfidentialReward(msg.sender, attackerPayout);

        if (!profiles[defender].isNpcGuardian) {
            ebool defenderRepelled = FHE.and(paid, FHE.not(matchWon));
            euint64 defenderPayout = FHE.select(defenderRepelled, FHE.asEuint64(REPEL_REWARD), FHE.asEuint64(0));
            FHE.allowTransient(defenderPayout, address(shardToken));
            shardToken.mintConfidentialReward(defender, defenderPayout);
        }

        (uint8 fightTier, , uint32 engageXp) = previewBoutXp(msg.sender, defender, false);
        // XP is awarded only after the funding/outcome proof is verified.

        battleId = nextBattleId++;
        battles[battleId] = BattleRecord({
            attacker: msg.sender,
            defender: defender,
            timestamp: uint40(block.timestamp),
            fightTier: fightTier,
            isLobbyFight: false,
            settledOnLeaderboard: false,
            revealedMask: 0,
            encryptedMask: resultMask
        });

        FHE.allowThis(resultMask);
        FHE.makePubliclyDecryptable(resultMask);

        emit AmbushResolved(
            battleId,
            msg.sender,
            defender,
            fightTier,
            engageXp,
            FHE.toBytes32(resultMask)
        );
    }

    function verifyBattleResult(uint256 battleId, uint8 cleartextMask, bytes calldata decryptionProof) external {
        BattleRecord storage b = battles[battleId];
        if (b.settledOnLeaderboard) revert BattleAlreadySettled();

        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(b.encryptedMask);

        FHE.checkSignatures(handles, abi.encode(cleartextMask), decryptionProof);

        b.settledOnLeaderboard = true;
        b.revealedMask = cleartextMask;
        if ((cleartextMask & 16) == 0) {
            emit BattleInvalid(battleId);
            return;
        }
        (uint32 winTotalXp, uint32 engageXp) = getTierXpSchedule(b.fightTier, b.isLobbyFight);
        bool attackerWon = (cleartextMask & 8) != 0;
        address winner = attackerWon ? b.attacker : b.defender;
        if (attackerWon) {
            profiles[b.attacker].wins += 1;
            if (!profiles[b.defender].isNpcGuardian) profiles[b.defender].losses += 1;
        } else {
            profiles[b.attacker].losses += 1;
            if (!profiles[b.defender].isNpcGuardian) {
                if (b.isLobbyFight) profiles[b.defender].wins += 1;
                else profiles[b.defender].successfulDefenses += 1;
            }
        }
        uint32 attackerXp = _awardBattleXp(b.attacker, b.defender, attackerWon ? winTotalXp : engageXp);
        uint32 defenderXp = _awardBattleXp(b.defender, b.attacker, attackerWon ? engageXp : winTotalXp);
        emit BattleXpAwarded(battleId, b.attacker, attackerXp);
        emit BattleXpAwarded(battleId, b.defender, defenderXp);
        uint32 winnerXp = attackerWon ? attackerXp : defenderXp;
        emit BattleVerified(battleId, winner, cleartextMask, winnerXp > engageXp ? winnerXp - engageXp : 0);
    }

    /// @dev At most one rewarded battle per opponent per UTC day, and at most
    /// 1000 battle XP per wallet per UTC day. This mitigates, not prevents, Sybils.
    function _awardBattleXp(address player, address opponent, uint32 requested) internal returns (uint32 amount) {
        if (profiles[player].isNpcGuardian) return 0;
        uint256 day = block.timestamp / 1 days + 1;
        if (battleXpPairDay[player][opponent] == day) return 0;
        battleXpPairDay[player][opponent] = day;
        if (battleXpDay[player] != day) { battleXpDay[player] = day; battleXpToday[player] = 0; }
        uint32 remaining = DAILY_BATTLE_XP_CAP - battleXpToday[player];
        amount = requested < remaining ? requested : remaining;
        battleXpToday[player] += amount;
        profiles[player].xp += amount;
    }

    // Shadow Quests: new deployment required. A single quest per wallet; result
    // is committed encrypted at start, revealed only after the on-chain timer.
    function getQuest(address player) external view returns (uint8 realm, uint8 stage, uint40 readyAt, uint256[3] memory ids, bytes32 resultHandle, bool revealRequested, bool exists) {
        Quest storage q = activeQuest[player];
        return (q.realm, q.stage, q.readyAt, q.fighterIds, FHE.toBytes32(q.encryptedVictory), q.revealRequested, q.exists);
    }

    function questTerms(uint8 level) public pure returns (uint32 targetPower, uint64 bountyRaw, uint32 xp, uint32 durationSeconds) {
        if (level >= 50) revert QuestStageLocked();
        return (220 + uint32(level) * 22, (25 + uint64(level) * 10) * 1_000_000, 20 + uint32(level) * 7, 30 + uint32(level) * 5);
    }

    function startQuest(uint8 realm, uint8 stage, uint256[3] calldata ids) external {
        if (activeQuest[msg.sender].exists) revert QuestActive();
        if (realm >= 10 || stage >= 5 || uint16(realm) * 5 + stage != nextQuestLevel[msg.sender]) revert QuestStageLocked();
        _validateOwnedTrio(msg.sender, ids);
        for (uint256 i = 0; i < 3; i++) {
            if (_isCardInActiveLobby(msg.sender, ids[i])) revert QuestCardUnavailable();
            if (profiles[msg.sender].hasDefenseSquad) {
                uint256[3] storage guard = defenseSquad[msg.sender];
                if (guard[0] == ids[i] || guard[1] == ids[i] || guard[2] == ids[i]) revert QuestCardUnavailable();
            }
            fighterOnQuest[ids[i]] = true;
        }
        (uint32 target,,, uint32 duration) = questTerms(nextQuestLevel[msg.sender]);
        ebool result = VeilFHECircuitTen.evaluateQuest(_loadWords(ids), target);
        FHE.allowThis(result);
        uint40 readyAt = uint40(block.timestamp + duration);
        activeQuest[msg.sender] = Quest(realm, stage, readyAt, ids, result, false, true);
        _ensureCommanderListed(msg.sender);
        emit QuestStarted(msg.sender, realm, stage, readyAt);
    }

    function requestQuestReveal() external {
        Quest storage q = activeQuest[msg.sender];
        if (!q.exists) revert NoQuest();
        if (block.timestamp < q.readyAt) revert QuestNotReady();
        if (!q.revealRequested) {
            q.revealRequested = true;
            FHE.makePubliclyDecryptable(q.encryptedVictory);
        }
        emit QuestRevealRequested(msg.sender, FHE.toBytes32(q.encryptedVictory));
    }

    function settleQuest(bool victory, bytes calldata decryptionProof) external {
        Quest storage q = activeQuest[msg.sender];
        if (!q.exists) revert NoQuest();
        if (!q.revealRequested) revert QuestRevealNotRequested();
        bytes32[] memory handles = new bytes32[](1);
        handles[0] = FHE.toBytes32(q.encryptedVictory);
        FHE.checkSignatures(handles, abi.encode(victory), decryptionProof);
        uint8 realm = q.realm;
        uint8 stage = q.stage;
        uint256[3] memory ids = q.fighterIds;
        delete activeQuest[msg.sender];
        for (uint256 i = 0; i < 3; i++) fighterOnQuest[ids[i]] = false;
        uint64 bountyRaw;
        uint32 xp;
        if (victory) {
            (, bountyRaw, xp,) = questTerms(nextQuestLevel[msg.sender]);
            nextQuestLevel[msg.sender]++;
            profiles[msg.sender].xp += xp;
            euint64 reward = FHE.asEuint64(bountyRaw);
            FHE.allowTransient(reward, address(shardToken));
            shardToken.mintConfidentialReward(msg.sender, reward);
        }
        emit QuestSettled(msg.sender, realm, stage, victory, bountyRaw, xp);
    }

    // -------------------------------------------------------------------------
    // View & Internal Helpers
    // -------------------------------------------------------------------------

    function getPlayerFighters(address player) external view returns (uint256[] memory) {
        return ownedFighterIds[player];
    }

    function getFighterCiphertext(uint256 fighterId) external view returns (address owner, bool burned, bytes32 handle) {
        FighterMeta storage f = fighters[fighterId];
        return (f.owner, f.burned, FHE.toBytes32(f.packedData));
    }

    function getAllLobbyIds() external view returns (uint256[] memory) {
        return allLobbyIds;
    }

    function getLobbyFighterIds(uint256 lobbyId) external view returns (uint256[3] memory) {
        return lobbies[lobbyId].hostFighterIds;
    }

    function getLatestScoutHandle(address attacker, address defender) external view returns (bytes32) {
        return FHE.toBytes32(latestScoutClue[attacker][defender]);
    }

    function getCommanderCount() external view returns (uint256) {
        return commanderDirectory.length;
    }

    function _loadWords(uint256[3] memory ids) internal view returns (euint64[3] memory words) {
        words[0] = fighters[ids[0]].packedData;
        words[1] = fighters[ids[1]].packedData;
        words[2] = fighters[ids[2]].packedData;
    }

    function _ensureCommanderListed(address cmd) internal {
        if (!listedInDirectory[cmd]) {
            listedInDirectory[cmd] = true;
            commanderDirectory.push(cmd);
        }
    }

    function _requireVault(address user) internal view {
        if (!FHE.isInitialized(shardToken.confidentialBalanceOf(user))) {
            revert InsufficientShardVault();
        }
    }

    function _validateOwnedTrio(address ownerAddr, uint256[3] calldata ids) internal view {
        if (ids[0] == ids[1] || ids[1] == ids[2] || ids[0] == ids[2]) {
            revert DuplicateSquadCard();
        }
        for (uint256 i = 0; i < 3; i++) {
            FighterMeta storage f = fighters[ids[i]];
            if (f.owner != ownerAddr) revert NotCardOwner();
            if (f.burned) revert CardAlreadyBurned();
            if (fighterOnQuest[ids[i]]) revert QuestCardUnavailable();
            if (fighterInForge[ids[i]]) revert ForgeCardUnavailable();
        }
    }

    function _isCardInActiveLobby(address host, uint256 cardId) internal view returns (bool) {
        uint256 lId = activeLobbyOfHost[host];
        if (lId == 0 || !lobbies[lId].active) return false;
        uint256[3] storage cIds = lobbies[lId].hostFighterIds;
        return cIds[0] == cardId || cIds[1] == cardId || cIds[2] == cardId;
    }

    function _settleLobbyPot(
        LobbyChallenge storage l,
        euint64 challengerEscrow,
        ebool bothFunded,
        ebool challengerWon
    ) internal {
        euint64 challengerPayout = FHE.select(
            bothFunded,
            FHE.select(challengerWon, FHE.asEuint64(LOBBY_POT), FHE.asEuint64(0)),
            challengerEscrow
        );
        FHE.allowTransient(challengerPayout, address(shardToken));
        shardToken.confidentialTransfer(msg.sender, challengerPayout);

        if (l.isChampionBot) {
            euint64 refill = FHE.select(challengerWon, FHE.asEuint64(LOBBY_STAKE), FHE.asEuint64(0));
            FHE.allowTransient(refill, address(shardToken));
            shardToken.mintConfidentialReward(address(this), refill);
        } else {
            l.active = false;
            activeLobbyOfHost[l.host] = 0;

            euint64 hostPayout = FHE.select(
                bothFunded,
                FHE.select(challengerWon, FHE.asEuint64(0), FHE.asEuint64(LOBBY_POT)),
                l.hostEscrow
            );
            FHE.allowTransient(hostPayout, address(shardToken));
            shardToken.confidentialTransfer(l.host, hostPayout);
        }
    }

    function _chargeConfidentialFee(uint64 cost) internal returns (ebool paid) {
        _requireVault(msg.sender);
        euint64 encCost = FHE.asEuint64(cost);
        FHE.allowTransient(encCost, address(shardToken));
        euint64 transferred = shardToken.confidentialTransferFrom(msg.sender, address(this), encCost);
        paid = FHE.ge(transferred, cost);
    }
}
