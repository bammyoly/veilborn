// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {IERC7984} from "@openzeppelin/confidential-contracts/interfaces/IERC7984.sol";
import {ITournamentArena} from "./VeilTournament.sol";

/// @notice Four or eight player host-funded tournament with separate registration and battle deadlines.
/// @dev Registration closes at registrationDeadline; all verified battles must finish before deadline.
/// Every result must be verified AND advanced before the round deadline. Anyone
/// may cancel an expired round and return the prize to its host. No forced wins.
contract VeilPrizeTournamentV3 is ZamaEthereumConfig {
    ITournamentArena public immutable arena;
    IERC7984 public immutable shard;
    uint256 public nextTournamentId = 1;
    // Pending funding -> Open -> Running -> Claimable -> TransferPending -> Paid
    // Rejected is an unfunded request. Claimable may mean host refund or prize.
    enum Status { None, Funding, Open, Running, Claimable, TransferPending, Paid, Rejected }
    struct Bracket {
        address host; uint64 prize; uint40 deadline; uint40 registrationDeadline; uint8 count; uint8 capacity; Status status; string name;
        address[8] entrants; address[7] winners; uint256[7] battleIds;
        uint256 firstBattleId; uint256[7] minimumBattleIds; address recipient;
        euint64 escrow; ebool proofHandle;
    }
    mapping(uint256 => Bracket) private brackets;
    mapping(uint256 => mapping(address => bytes32)) public squadCommitment;
    mapping(uint256 => mapping(address => bytes32)) public revealedSquadHash;
    mapping(uint256 => bool) public usedBattle;
    error InvalidTournament(); error InvalidState(); error Unauthorized(); error InvalidPrize(); error InvalidSettings();
    error Expired(); error NotExpired(); error RegistrationStillOpen(); error Full(); error AlreadyJoined(); error InvalidCommitment();
    error InvalidSquad(); error NotOwner(); error InvalidMatch(); error InvalidBattle(); error BattleUsed();
    event FundingStarted(uint256 indexed id,address indexed host,uint64 prize,bytes32 paymentHandle);
    event TournamentOpened(uint256 indexed id,uint40 deadline);
    event BattlePhaseStarted(uint256 indexed id,uint40 registrationDeadline,uint40 battleDeadline);
    event FundingRejected(uint256 indexed id);
    event EntrantJoined(uint256 indexed id,address indexed player,uint8 slot);
    event SquadRevealed(uint256 indexed id,address indexed player);
    event MatchAdvanced(uint256 indexed id,uint8 indexed matchIndex,address indexed winner,uint256 battleId);
    event PrizeAssigned(uint256 indexed id,address indexed recipient,bool refunded);
    event TransferStarted(uint256 indexed id,address indexed recipient,bytes32 paymentHandle);
    event TransferResult(uint256 indexed id,bool success);

    constructor(address arenaAddress,address shardAddress) {
        require(arenaAddress != address(0) && shardAddress != address(0));
        arena=ITournamentArena(arenaAddress); shard=IERC7984(shardAddress);
    }
    function _get(uint256 id) private view returns(Bracket storage b) { b=brackets[id]; if(b.status==Status.None) revert InvalidTournament(); }
    function getTournament(uint256 id) external view returns(address host,uint64 prize,uint40 deadline,uint8 count,uint8 capacity,Status status,string memory name,address[8] memory entrants,address[7] memory winners,uint256[7] memory battleIds,address recipient,bytes32 proofHandle,uint40 registrationDeadline) {
        Bracket storage b=_get(id);
        return(b.host,b.prize,b.deadline,b.count,b.capacity,b.status,b.name,b.entrants,b.winners,b.battleIds,b.recipient,FHE.toBytes32(b.proofHandle),b.registrationDeadline);
    }
    /// @notice The prize is expressed in raw cSHARD units (6 decimals).
    function startTournament(string calldata name,uint64 prize,uint8 capacity,uint40 registrationDeadline,uint40 deadline) external returns(uint256 id) {
        if(prize==0) revert InvalidPrize();
        if(bytes(name).length == 0 || bytes(name).length > 64 || (capacity != 4 && capacity != 8) || registrationDeadline <= block.timestamp || deadline <= registrationDeadline) revert InvalidSettings();
        euint64 amount=FHE.asEuint64(prize);
        FHE.allowTransient(amount,address(shard));
        euint64 received=shard.confidentialTransferFrom(msg.sender,address(this),amount);
        ebool paid=FHE.ge(received,prize);
        FHE.allowThis(received); FHE.allowThis(paid); FHE.makePubliclyDecryptable(paid);
        id=nextTournamentId++; Bracket storage b=brackets[id];
        b.host=msg.sender;b.prize=prize;b.capacity=capacity;b.registrationDeadline=registrationDeadline;b.deadline=deadline;b.name=name;b.status=Status.Funding;b.escrow=received;b.proofHandle=paid;
        emit FundingStarted(id,msg.sender,prize,FHE.toBytes32(paid));
    }
    function _check(ebool handle,bool result,bytes calldata proof) private {
        bytes32[] memory handles=new bytes32[](1);handles[0]=FHE.toBytes32(handle);
        FHE.checkSignatures(handles,abi.encode(result),proof);
    }
    function settleFunding(uint256 id,bool paid,bytes calldata proof) external {
        Bracket storage b=_get(id); if(b.status!=Status.Funding) revert InvalidState();
        _check(b.proofHandle,paid,proof);
        if(!paid){b.status=Status.Rejected;emit FundingRejected(id);return;}
        if(block.timestamp>=b.registrationDeadline){b.status=Status.Claimable;b.recipient=b.host;emit PrizeAssigned(id,b.host,true);return;}
        b.status=Status.Open;emit TournamentOpened(id,b.deadline);
    }
    /// @notice Recover a stuck funding request without waiting for KMS.
    function cancelFunding(uint256 id) external {
        Bracket storage b=_get(id);if(b.status!=Status.Funding)revert InvalidState();if(msg.sender!=b.host)revert Unauthorized();
        b.status=Status.Claimable;b.recipient=b.host;emit PrizeAssigned(id,b.host,true);
    }
    function joinTournament(uint256 id,bytes32 commitment) external {
        Bracket storage b=_get(id);if(b.status!=Status.Open)revert InvalidState();if(block.timestamp>=b.registrationDeadline)revert Expired();
        if(b.count>=b.capacity)revert Full();if(squadCommitment[id][msg.sender]!=bytes32(0))revert AlreadyJoined();if(commitment==bytes32(0))revert InvalidCommitment();
        uint8 slot=b.count;b.entrants[slot]=msg.sender;b.count=slot+1;squadCommitment[id][msg.sender]=commitment;
        emit EntrantJoined(id,msg.sender,slot);
    }
    /// @notice Anyone can start the full bracket once registration has closed.
    function startBattles(uint256 id) external {
        Bracket storage b=_get(id);
        if(b.status!=Status.Open || b.count!=b.capacity) revert InvalidState();
        if(block.timestamp<b.registrationDeadline) revert RegistrationStillOpen();
        if(block.timestamp>=b.deadline) revert Expired();
        b.firstBattleId=arena.nextBattleId();b.status=Status.Running;
        emit BattlePhaseStarted(id,b.registrationDeadline,b.deadline);
    }
    function revealSquad(uint256 id,uint256[3] calldata ids,bytes32 salt) external {
        Bracket storage b=_get(id);if(b.status!=Status.Open && b.status!=Status.Running)revert InvalidState();if(block.timestamp>=b.deadline)revert Expired();
        if(squadCommitment[id][msg.sender]==bytes32(0))revert Unauthorized();
        if(revealedSquadHash[id][msg.sender]!=bytes32(0))revert InvalidSquad();
        if(keccak256(abi.encode(ids,salt))!=squadCommitment[id][msg.sender])revert InvalidCommitment();
        if(ids[0]==ids[1]||ids[1]==ids[2]||ids[0]==ids[2])revert InvalidSquad();
        for(uint i=0;i<3;i++){(address owner,bool burned,)=arena.getFighterCiphertext(ids[i]);if(owner!=msg.sender||burned)revert NotOwner();}
        revealedSquadHash[id][msg.sender]=keccak256(abi.encode(ids));emit SquadRevealed(id,msg.sender);
    }
    function _players(Bracket storage b,uint8 matchIndex) private view returns(address a,address c,uint256 minimum) {
        if(b.status!=Status.Running)revert InvalidState();if(block.timestamp>=b.deadline)revert Expired();
        uint8 firstRound=b.capacity/2;
        if(matchIndex>=b.capacity-1)revert InvalidMatch();
        if(matchIndex<firstRound)return(b.entrants[matchIndex*2],b.entrants[matchIndex*2+1],b.firstBattleId);
        uint8 left=(matchIndex-firstRound)*2;
        if(b.winners[left]==address(0)||b.winners[left+1]==address(0)||b.minimumBattleIds[matchIndex]==0)revert InvalidMatch();
        return(b.winners[left],b.winners[left+1],b.minimumBattleIds[matchIndex]);
    }
    function _advance(uint256 id,Bracket storage b,uint8 i,address winner,uint256 battleId) private {
        b.winners[i]=winner;b.battleIds[i]=battleId;emit MatchAdvanced(id,i,winner,battleId);
        if(i==b.capacity-2){b.status=Status.Claimable;b.recipient=winner;emit PrizeAssigned(id,winner,false);return;}
        uint8 parent=b.capacity/2+i/2;
        uint8 left=(parent-b.capacity/2)*2;
        if(b.winners[left]!=address(0)&&b.winners[left+1]!=address(0))b.minimumBattleIds[parent]=arena.nextBattleId();
    }
    function advanceWithBattle(uint256 id,uint8 i,uint256 battleId) external {
        Bracket storage b=_get(id);(address a,address c,uint256 minimum)=_players(b,i);
        if(b.winners[i]!=address(0))revert InvalidMatch();if(usedBattle[battleId])revert BattleUsed();if(battleId<minimum)revert InvalidBattle();
        (address attacker,address defender,,,bool lobby,bool verified,uint8 result,)=arena.battles(battleId);
        if(!lobby||!verified||(result&16)==0||!((attacker==a&&defender==c)||(attacker==c&&defender==a)))revert InvalidBattle();
        bytes32 ah=revealedSquadHash[id][a];bytes32 ch=revealedSquadHash[id][c];
        if(ah==bytes32(0)||ch==bytes32(0)||arena.battleSquadHash(battleId,a)!=ah||arena.battleSquadHash(battleId,c)!=ch)revert InvalidBattle();
        usedBattle[battleId]=true;_advance(id,b,i,(result&8)!=0?attacker:defender,battleId);
    }
    function forfeit(uint256 id,uint8 i) external {
        Bracket storage b=_get(id);(address a,address c,)=_players(b,i);
        if(b.winners[i]!=address(0))revert InvalidMatch();if(msg.sender!=a&&msg.sender!=c)revert Unauthorized();
        _advance(id,b,i,msg.sender==a?c:a,0);
    }
    function cancelExpired(uint256 id) external {
        Bracket storage b=_get(id);if(b.status!=Status.Open&&b.status!=Status.Running)revert InvalidState();
        if(b.status==Status.Open && b.count<b.capacity){if(block.timestamp<b.registrationDeadline)revert NotExpired();}
        else if(block.timestamp<b.deadline)revert NotExpired();b.status=Status.Claimable;b.recipient=b.host;emit PrizeAssigned(id,b.host,true);
    }
    /// @notice Transfer the actual escrow; the result must be proven before retry or completion.
    function startRelease(uint256 id) external {
        Bracket storage b=_get(id);if(b.status!=Status.Claimable)revert InvalidState();
        b.status=Status.TransferPending;FHE.allowTransient(b.escrow,address(shard));
        euint64 sent=shard.confidentialTransfer(b.recipient,b.escrow);
        ebool success=FHE.eq(sent,b.escrow);FHE.allowThis(success);FHE.makePubliclyDecryptable(success);b.proofHandle=success;
        emit TransferStarted(id,b.recipient,FHE.toBytes32(success));
    }
    function settleRelease(uint256 id,bool success,bytes calldata proof) external {
        Bracket storage b=_get(id);if(b.status!=Status.TransferPending)revert InvalidState();_check(b.proofHandle,success,proof);
        b.status=success?Status.Paid:Status.Claimable;emit TransferResult(id,success);
    }
}
