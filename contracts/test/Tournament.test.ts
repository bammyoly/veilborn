import { expect } from 'chai';
import { ethers, fhevm } from 'hardhat';
import { paidSummon } from './helpers';

describe('Four-player proof-verified tournament', function () {
  it('binds committed squads to paid verified battles and advances a three-match bracket', async function () {
    if(!fhevm.isMock)this.skip();
    const [owner,...players]=await ethers.getSigners();const competitors=players.slice(0,4);
    const shard=await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);
    const circuit=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
    const arena=await (await ethers.getContractFactory('VeilbornArena',{libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);
    await shard.setArenaContract(await arena.getAddress());
    const bracket=await (await ethers.getContractFactory('VeilTournament')).deploy(await arena.getAddress());
    const squads=new Map<string,bigint[]>(), salts=new Map<string,string>();
    for(const p of competitors){await shard.connect(p).claimFaucet(true);await paidSummon(arena,p);squads.set(p.address,[...await arena.getPlayerFighters(p.address)]);salts.set(p.address,ethers.hexlify(ethers.randomBytes(32)));}
    await bracket.createTournament();const coder=ethers.AbiCoder.defaultAbiCoder();
    for(const p of competitors){const commit=ethers.keccak256(coder.encode(['uint256[3]','bytes32'],[squads.get(p.address),salts.get(p.address)]));await bracket.connect(p).joinTournament(1,commit);}
    await expect(bracket.connect(competitors[0]).revealSquad(1,squads.get(competitors[0].address)!,ethers.ZeroHash)).to.be.revertedWithCustomError(bracket,'InvalidCommitment');
    for(const p of competitors)await bracket.connect(p).revealSquad(1,squads.get(p.address)!,salts.get(p.address)!);
    const fight=async(host:any,challenger:any, override?:bigint[])=>{
      const lobby=await arena.nextLobbyId();await arena.connect(host).enterFightLobby(squads.get(host.address)!);
      const battle=await arena.nextBattleId();await arena.connect(challenger).acceptLobbyFight(lobby,override || squads.get(challenger.address)!);
      const record=await arena.battles(battle);const proof=await fhevm.publicDecrypt([record.encryptedMask]);const mask=Number(proof.clearValues[record.encryptedMask as `0x${string}`]);
      return {battle,mask,proof,winner:(mask&8)!==0?challenger:host};
    };
    const wrongOrder=[...squads.get(competitors[1].address)!].reverse();
    const wrong=await fight(competitors[0],competitors[1],wrongOrder);
    await arena.verifyBattleResult(wrong.battle,wrong.mask,wrong.proof.decryptionProof);
    await expect(bracket.advanceWithBattle(1,0,wrong.battle)).to.be.revertedWithCustomError(bracket,'InvalidBattle');
    const first=await fight(competitors[0],competitors[1]);
    await expect(bracket.advanceWithBattle(1,0,first.battle)).to.be.revertedWithCustomError(bracket,'InvalidBattle');
    await arena.verifyBattleResult(first.battle,first.mask,first.proof.decryptionProof);
    await expect(bracket.advanceWithBattle(1,1,first.battle)).to.be.revertedWithCustomError(bracket,'InvalidBattle');
    await bracket.advanceWithBattle(1,0,first.battle);
    const second=await fight(competitors[2],competitors[3]);await arena.verifyBattleResult(second.battle,second.mask,second.proof.decryptionProof);await bracket.advanceWithBattle(1,1,second.battle);
    await expect(bracket.advanceWithBattle(1,2,first.battle)).to.be.revertedWithCustomError(bracket,'BattleUsed');
    const final=await fight(first.winner,second.winner);await arena.verifyBattleResult(final.battle,final.mask,final.proof.decryptionProof);await bracket.advanceWithBattle(1,2,final.battle);
    const result=await bracket.getTournament(1);expect(result.winners[2]).to.equal(final.winner.address);expect(result.battleIds[2]).to.equal(final.battle);
    await expect(bracket.advanceWithBattle(1,2,final.battle)).to.be.revertedWithCustomError(bracket,'InvalidMatch');
  });
  it('allows only a current participant to voluntarily forfeit', async function () {
    if(!fhevm.isMock)this.skip();const [owner,a,b,c,d,other]=await ethers.getSigners();
    const shard=await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);
    const circuit=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
    const arena=await (await ethers.getContractFactory('VeilbornArena',{libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);
    const tournament=await (await ethers.getContractFactory('VeilTournament')).deploy(await arena.getAddress());
    await tournament.createTournament();for(const p of [a,b,c,d])await tournament.connect(p).joinTournament(1,ethers.keccak256(ethers.toUtf8Bytes(p.address)));
    await expect(tournament.connect(other).forfeit(1,0)).to.be.revertedWithCustomError(tournament,'NotParticipant');
    await tournament.connect(a).forfeit(1,0);expect((await tournament.getTournament(1)).winners[0]).to.equal(b.address);
  });
});
