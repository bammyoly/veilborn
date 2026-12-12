import { expect } from 'chai';
import { ethers, fhevm } from 'hardhat';
import { FhevmType } from '@fhevm/hardhat-plugin';
import { time } from '@nomicfoundation/hardhat-network-helpers';
import { paidSummon } from './helpers';

describe('Flexible prize tournament V2', function(){
 this.timeout(300000);
 it('checks funding proofs, pays only the verified winner and rejects repeats',async function(){
  if(!fhevm.isMock)this.skip(); const [owner,host,...all]=await ethers.getSigners(); const players=all.slice(0,4);
  const shard=await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);
  const circuit=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
  const arena=await (await ethers.getContractFactory('VeilbornArena',{libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);
  await shard.setArenaContract(await arena.getAddress());
  const t=await (await ethers.getContractFactory('VeilPrizeTournamentV2')).deploy(await arena.getAddress(),await shard.getAddress());
  const addr=await t.getAddress(), sa=await shard.getAddress();
  const balance=async(p:any)=>fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(p.address),sa,p);
  const prove=async(id:bigint)=>{const data=await t.getTournament(id);const d=await fhevm.publicDecrypt([data.proofHandle]);return {value:Boolean(d.clearValues[data.proofHandle as `0x${string}`]),proof:d.decryptionProof};};
  await shard.connect(host).claimFaucet(false);await shard.connect(host).setOperator(addr,2n**48n-1n);
  const before=await balance(host);await t.connect(host).startTournament('The Veil Cup',100_000_000n,4,BigInt((await time.latest())+86400));expect(await balance(host)).eq(before-100_000_000n);
  expect((await t.getTournament(1)).status).eq(1);await expect(t.connect(players[0]).joinTournament(1,ethers.id('x'))).to.be.revertedWithCustomError(t,'InvalidState');
  const fp=await prove(1n);expect(fp.value).eq(true);await expect(t.settleFunding(1,false,fp.proof)).to.be.reverted;await t.settleFunding(1,true,fp.proof);
  const squads=new Map<string,bigint[]>(),salts=new Map<string,string>();
  for(const p of players){await shard.connect(p).claimFaucet(true);await paidSummon(arena,p);const ids=[...await arena.getPlayerFighters(p.address)];squads.set(p.address,ids);const salt=ethers.hexlify(ethers.randomBytes(32));salts.set(p.address,salt);const h=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256[3]','bytes32'],[ids,salt]));await t.connect(p).joinTournament(1,h);}
  for(const p of players)await t.connect(p).revealSquad(1,squads.get(p.address)!,salts.get(p.address)!);
  const fight=async(a:any,b:any,i:number)=>{const lobby=await arena.nextLobbyId();await arena.connect(a).enterFightLobby(squads.get(a.address)!);const battle=await arena.nextBattleId();await arena.connect(b).acceptLobbyFight(lobby,squads.get(b.address)!);const r=await arena.battles(battle);const d=await fhevm.publicDecrypt([r.encryptedMask]);const mask=Number(d.clearValues[r.encryptedMask as `0x${string}`]);await expect(t.advanceWithBattle(1,i,battle)).to.be.revertedWithCustomError(t,'InvalidBattle');await arena.verifyBattleResult(battle,mask,d.decryptionProof);await t.advanceWithBattle(1,i,battle);return mask&8?b:a;};
  const a=await fight(players[0],players[1],0),b=await fight(players[2],players[3],1),winner=await fight(a,b,2);
  const result=await t.getTournament(1);expect(result.recipient).eq(winner.address);expect(result.status).eq(4);
  const old=await balance(winner);await t.startRelease(1);expect(await balance(winner)).eq(old+100_000_000n);await expect(t.startRelease(1)).to.be.revertedWithCustomError(t,'InvalidState');
  const rp=await prove(1n);expect(rp.value).eq(true);await expect(t.settleRelease(1,false,rp.proof)).to.be.reverted;await t.settleRelease(1,true,rp.proof);expect((await t.getTournament(1)).status).eq(6);await expect(t.startRelease(1)).to.be.revertedWithCustomError(t,'InvalidState');
 });
 it('advances seven proof-verified lobby fights in an eight-player bracket',async function(){
  if(!fhevm.isMock)this.skip();const [owner,host,...rest]=await ethers.getSigners();const players=rest.slice(0,8);
  const shard=await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);const circuit=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();const arena=await (await ethers.getContractFactory('VeilbornArena',{libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);await shard.setArenaContract(await arena.getAddress());
  const t=await (await ethers.getContractFactory('VeilPrizeTournamentV2')).deploy(await arena.getAddress(),await shard.getAddress());await shard.connect(host).claimFaucet(false);await shard.connect(host).setOperator(await t.getAddress(),2n**48n-1n);await t.connect(host).startTournament('Eight live fights',10_000_000n,8,(await time.latest())+100000);let q=await t.getTournament(1);let proof=await fhevm.publicDecrypt([q.proofHandle]);await t.settleFunding(1,true,proof.decryptionProof);
  const squads=new Map<string,bigint[]>(),salts=new Map<string,string>();for(const p of players){await shard.connect(p).claimFaucet(true);await paidSummon(arena,p);const ids=[...await arena.getPlayerFighters(p.address)];squads.set(p.address,ids);const salt=ethers.hexlify(ethers.randomBytes(32));salts.set(p.address,salt);const h=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256[3]','bytes32'],[ids,salt]));await t.connect(p).joinTournament(1,h);}
  for(const p of players)await t.connect(p).revealSquad(1,squads.get(p.address)!,salts.get(p.address)!);
  const fight=async(a:any,b:any,i:number)=>{const lobby=await arena.nextLobbyId();await arena.connect(a).enterFightLobby(squads.get(a.address)!);const battle=await arena.nextBattleId();await arena.connect(b).acceptLobbyFight(lobby,squads.get(b.address)!);const r=await arena.battles(battle);const d=await fhevm.publicDecrypt([r.encryptedMask]);const mask=Number(d.clearValues[r.encryptedMask as `0x${string}`]);await arena.verifyBattleResult(battle,mask,d.decryptionProof);await t.advanceWithBattle(1,i,battle);return mask&8?b:a;};
  const w0=await fight(players[0],players[1],0),w1=await fight(players[2],players[3],1),w2=await fight(players[4],players[5],2),w3=await fight(players[6],players[7],3);const f0=await fight(w0,w1,4),f1=await fight(w2,w3,5),winner=await fight(f0,f1,6);q=await t.getTournament(1);expect(q.recipient).eq(winner.address);expect(q.status).eq(4);await t.startRelease(1);q=await t.getTournament(1);proof=await fhevm.publicDecrypt([q.proofHandle]);await t.settleRelease(1,true,proof.decryptionProof);expect((await t.getTournament(1)).status).eq(6);
 });
 it('supports eight entrants through all rounds and keeps one unchanged deadline',async function(){
  if(!fhevm.isMock)this.skip();const [owner,host,...rest]=await ethers.getSigners();const players=rest.slice(0,8);
  const shard=await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);const circuit=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
  const arena=await (await ethers.getContractFactory('VeilbornArena',{libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);
  const t=await (await ethers.getContractFactory('VeilPrizeTournamentV2')).deploy(await arena.getAddress(),await shard.getAddress());await shard.connect(host).claimFaucet(false);await shard.connect(host).setOperator(await t.getAddress(),2n**48n-1n);
  const deadline=BigInt((await time.latest())+100000);await t.connect(host).startTournament('Eight player cup',10_000_000n,8,deadline);let b=await t.getTournament(1);expect(b.name).eq('Eight player cup');expect(b.capacity).eq(8);expect(b.deadline).eq(deadline);
  const proof=await fhevm.publicDecrypt([b.proofHandle]);await t.settleFunding(1,true,proof.decryptionProof);for(const p of players)await t.connect(p).joinTournament(1,ethers.id(p.address));
  await expect(t.connect(players[0]).forfeit(1,4)).to.be.revertedWithCustomError(t,'InvalidMatch');
  for(let i=0;i<4;i++)await t.connect(players[2*i]).forfeit(1,i);
  await t.connect(players[1]).forfeit(1,4);await t.connect(players[5]).forfeit(1,5);await t.connect(players[3]).forfeit(1,6);
  b=await t.getTournament(1);expect(b.deadline).eq(deadline);expect(b.status).eq(4);expect(b.recipient).eq(players[7].address);await t.startRelease(1);b=await t.getTournament(1);const paid=await fhevm.publicDecrypt([b.proofHandle]);await t.settleRelease(1,true,paid.decryptionProof);expect((await t.getTournament(1)).status).eq(6);
 });
 it('validates settings, refunds expired brackets, and handles late funding proof',async function(){
  if(!fhevm.isMock)this.skip();const [owner,host,p]=await ethers.getSigners();const shard=await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);const circuit=await (await ethers.getContractFactory('VeilFHECircuit')).deploy();const arena=await (await ethers.getContractFactory('VeilbornArena',{libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);const t=await (await ethers.getContractFactory('VeilPrizeTournamentV2')).deploy(await arena.getAddress(),await shard.getAddress());await shard.connect(host).claimFaucet(false);await shard.connect(host).setOperator(await t.getAddress(),2n**48n-1n);let now=await time.latest();
  await expect(t.connect(host).startTournament('',1,4,now+100)).to.be.revertedWithCustomError(t,'InvalidSettings');await expect(t.connect(host).startTournament('x',1,5,now+100)).to.be.revertedWithCustomError(t,'InvalidSettings');await expect(t.connect(host).startTournament('x',1,4,now)).to.be.revertedWithCustomError(t,'InvalidSettings');
  await t.connect(host).startTournament('Late proof',10_000_000n,4,now+100);let b=await t.getTournament(1);const proof=await fhevm.publicDecrypt([b.proofHandle]);await time.increaseTo(now+100);await t.settleFunding(1,true,proof.decryptionProof);b=await t.getTournament(1);expect(b.status).eq(4);expect(b.recipient).eq(host.address);await t.startRelease(1);b=await t.getTournament(1);let release=await fhevm.publicDecrypt([b.proofHandle]);await t.settleRelease(1,true,release.decryptionProof);
  now=await time.latest();await t.connect(host).startTournament('Expires',10_000_000n,4,now+100);b=await t.getTournament(2);const fp=await fhevm.publicDecrypt([b.proofHandle]);await t.settleFunding(2,true,fp.decryptionProof);await time.increaseTo(now+100);await expect(t.connect(p).joinTournament(2,ethers.id('x'))).to.be.revertedWithCustomError(t,'Expired');await t.connect(p).cancelExpired(2);expect((await t.getTournament(2)).recipient).eq(host.address);
 });
});
