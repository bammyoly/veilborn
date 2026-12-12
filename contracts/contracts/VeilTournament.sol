// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

interface ITournamentArena {
    function getFighterCiphertext(uint256 id) external view returns(address owner, bool burned, bytes32 handle);
    function nextBattleId() external view returns(uint256);
    function battleSquadHash(uint256 battleId,address participant) external view returns(bytes32);
    function battles(uint256 id) external view returns(address attacker,address defender,uint40 timestamp,uint8 fightTier,bool isLobbyFight,bool settledOnLeaderboard,uint8 revealedMask,bytes32 encryptedMask);
}

/// @notice Four-player single-elimination bracket around proof-verified arena fights.
/// Commitments hide squad IDs until reveal; lobby IDs and revealed IDs are public.
/// No entry fee, prize pool, custody, or Sybil resistance. Absent players can stall.
contract VeilTournament {
    ITournamentArena public immutable arena;
    uint256 public nextTournamentId = 1;
    struct Bracket {
        address[4] entrants;
        address[3] winners; // semi 0, semi 1, final
        uint256[3] battleIds;
        uint256 firstBattleId;
        uint256 finalFirstBattleId;
        uint8 count;
    }
    mapping(uint256 => Bracket) private brackets;
    mapping(uint256 => mapping(address => bytes32)) public squadCommitment;
    mapping(uint256 => mapping(address => bytes32)) public revealedSquadHash;
    mapping(uint256 => bool) public usedBattle;
    error InvalidTournament(); error Full(); error AlreadyJoined(); error InvalidCommitment();
    error NotParticipant(); error NotReady(); error NotOwner(); error InvalidSquad();
    error InvalidMatch(); error InvalidBattle(); error BattleUsed();
    event TournamentCreated(uint256 indexed tournamentId, address indexed creator);
    event EntrantJoined(uint256 indexed tournamentId, address indexed player, uint8 slot);
    event SquadRevealed(uint256 indexed tournamentId,address indexed player);
    event MatchAdvanced(uint256 indexed tournamentId,uint8 indexed matchIndex,address indexed winner,uint256 battleId);
    constructor(address arenaAddress) { require(arenaAddress != address(0)); arena = ITournamentArena(arenaAddress); }

    function createTournament() external returns(uint256 id) {
        id = nextTournamentId++;
        emit TournamentCreated(id,msg.sender);
    }
    function getTournament(uint256 id) external view returns(address[4] memory entrants,address[3] memory winners,uint256[3] memory battleIds,uint8 count,uint256 firstBattleId,uint256 finalFirstBattleId) {
        if (id == 0 || id >= nextTournamentId) revert InvalidTournament();
        Bracket storage t=brackets[id]; return(t.entrants,t.winners,t.battleIds,t.count,t.firstBattleId,t.finalFirstBattleId);
    }
    function joinTournament(uint256 id,bytes32 commitment) external {
        if(id == 0 || id >= nextTournamentId) revert InvalidTournament();
        Bracket storage t=brackets[id]; if(t.count>=4) revert Full();
        if(squadCommitment[id][msg.sender]!=bytes32(0)) revert AlreadyJoined();
        if(commitment==bytes32(0)) revert InvalidCommitment();
        uint8 slot=t.count; t.entrants[slot]=msg.sender; t.count=slot+1;
        squadCommitment[id][msg.sender]=commitment;
        if(t.count==4)t.firstBattleId=arena.nextBattleId();
        emit EntrantJoined(id,msg.sender,slot);
    }
    /// @notice Revealing publishes the fighter IDs. Their encrypted stats stay sealed.
    function revealSquad(uint256 id,uint256[3] calldata ids,bytes32 salt) external {
        if(squadCommitment[id][msg.sender]==bytes32(0)) revert NotParticipant();
        if(revealedSquadHash[id][msg.sender]!=bytes32(0)) revert InvalidSquad();
        if(keccak256(abi.encode(ids,salt))!=squadCommitment[id][msg.sender]) revert InvalidCommitment();
        if(ids[0]==ids[1]||ids[1]==ids[2]||ids[0]==ids[2]) revert InvalidSquad();
        for(uint i=0;i<3;i++){(address owner,bool burned,)=arena.getFighterCiphertext(ids[i]);if(owner!=msg.sender||burned) revert NotOwner();}
        revealedSquadHash[id][msg.sender]=keccak256(abi.encode(ids)); emit SquadRevealed(id,msg.sender);
    }
    function _players(Bracket storage t,uint8 matchIndex) private view returns(address a,address b,uint256 minimum) {
        if(t.count!=4) revert NotReady();
        if(matchIndex==0) return(t.entrants[0],t.entrants[1],t.firstBattleId);
        if(matchIndex==1) return(t.entrants[2],t.entrants[3],t.firstBattleId);
        if(matchIndex==2 && t.winners[0]!=address(0) && t.winners[1]!=address(0)) return(t.winners[0],t.winners[1],t.finalFirstBattleId);
        revert InvalidMatch();
    }
    function _advance(uint256 id,Bracket storage t,uint8 matchIndex,address winner,uint256 battleId) private {
        t.winners[matchIndex]=winner; t.battleIds[matchIndex]=battleId;
        if(matchIndex<2 && t.winners[0]!=address(0) && t.winners[1]!=address(0)) t.finalFirstBattleId=arena.nextBattleId();
        emit MatchAdvanced(id,matchIndex,winner,battleId);
    }
    /// @notice Anyone may submit a verified, paid lobby battle for the current pairing.
    function advanceWithBattle(uint256 id,uint8 matchIndex,uint256 battleId) external {
        Bracket storage t=brackets[id];(address a,address b,uint256 minimum)=_players(t,matchIndex);
        if(t.winners[matchIndex]!=address(0)) revert InvalidMatch();
        if(usedBattle[battleId]) revert BattleUsed();
        if(battleId<minimum) revert InvalidBattle();
        (address attacker,address defender,,,bool lobby,bool verified,uint8 result,)=arena.battles(battleId);
        if(!lobby || !verified || (result & 16)==0 || !((attacker==a && defender==b)||(attacker==b && defender==a))) revert InvalidBattle();
        bytes32 aHash=revealedSquadHash[id][a]; bytes32 bHash=revealedSquadHash[id][b];
        if(aHash==bytes32(0)||bHash==bytes32(0)||arena.battleSquadHash(battleId,a)!=aHash||arena.battleSquadHash(battleId,b)!=bHash) revert InvalidBattle();
        usedBattle[battleId]=true; _advance(id,t,matchIndex,(result&8)!=0 ? attacker : defender,battleId);
    }
    /// @notice A participant can voluntarily concede their current match. No forced timeouts.
    function forfeit(uint256 id,uint8 matchIndex) external {
        Bracket storage t=brackets[id];(address a,address b,)=_players(t,matchIndex);
        if(t.winners[matchIndex]!=address(0)) revert InvalidMatch();
        if(msg.sender!=a&&msg.sender!=b) revert NotParticipant();
        _advance(id,t,matchIndex,msg.sender==a?b:a,0);
    }
}
