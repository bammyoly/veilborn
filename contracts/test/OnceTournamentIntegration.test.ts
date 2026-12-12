import { expect } from 'chai';
import { ethers, fhevm } from 'hardhat';
import { FhevmType } from '@fhevm/hardhat-plugin';
import { time } from '@nomicfoundation/hardhat-network-helpers';
import { paidSummon } from './helpers';

describe('One-time faucet tournament integration', function(){
 this.timeout(300000);
 it('checks funding proofs, pays only the verified winner and rejects repeats',async function(){
  if(!fhevm.isMock)this.skip(); const [owner,host,...all]=await ethers.getSigners(); const players=all.slice(0,4);
  const shard=await (await ethers.getContractFactory('VeilShardOnce')).deploy(owner.address);
  const circuit=await (await ethers.getContractFactory('VeilFHECircuitTen')).deploy();
  const arena=await (await ethers.getContractFactory('VeilbornArenaTen',{libraries:{VeilFHECircuitTen:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);
  await shard.setArenaContract(await arena.getAddress());
  const t=await (await ethers.getContractFactory('VeilPrizeTournamentV3')).deploy(await arena.getAddress(),await shard.getAddress());
  const addr=await t.getAddress(), sa=await shard.getAddress();
  const balance=async(p:any)=>fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(p.address),sa,p);
  const prove=async(id:bigint)=>{const data=await t.getTournament(id);const d=await fhevm.publicDecrypt([data.proofHandle]);return {value:Boolean(d.clearValues[data.proofHandle as `0x${string}`]),proof:d.decryptionProof};};
  await shard.connect(host).claimFaucet(false);await shard.connect(host).setOperator(addr,2n**48n-1n);
  const before=await balance(host);await t.connect(host).startTournament('The Veil Cup',100_000_000n,4,BigInt((await time.latest())+86400),BigInt((await time.latest())+172800));expect(await balance(host)).eq(before-100_000_000n);
  expect((await t.getTournament(1)).status).eq(1);await expect(t.connect(players[0]).joinTournament(1,ethers.id('x'))).to.be.revertedWithCustomError(t,'InvalidState');
  const fp=await prove(1n);expect(fp.value).eq(true);await expect(t.settleFunding(1,false,fp.proof)).to.be.reverted;await t.settleFunding(1,true,fp.proof);
  const squads=new Map<string,bigint[]>(),salts=new Map<string,string>();
  for(const p of players){await shard.connect(p).claimFaucet(true);await paidSummon(arena,p);const ids=[...await arena.getPlayerFighters(p.address)];squads.set(p.address,ids);const salt=ethers.hexlify(ethers.randomBytes(32));salts.set(p.address,salt);const h=ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint256[3]','bytes32'],[ids,salt]));await t.connect(p).joinTournament(1,h);}
  for(const p of players)await t.connect(p).revealSquad(1,squads.get(p.address)!,salts.get(p.address)!);
  await expect(t.startBattles(1)).to.be.revertedWithCustomError(t,'RegistrationStillOpen');const registrationDeadline=(await t.getTournament(1)).registrationDeadline;await time.increaseTo(registrationDeadline);await t.startBattles(1);
  const fight=async(a:any,b:any,i:number)=>{const lobby=await arena.nextLobbyId();await arena.connect(a).enterFightLobby(squads.get(a.address)!);const battle=await arena.nextBattleId();await arena.connect(b).acceptLobbyFight(lobby,squads.get(b.address)!);const r=await arena.battles(battle);const d=await fhevm.publicDecrypt([r.encryptedMask]);const mask=Number(d.clearValues[r.encryptedMask as `0x${string}`]);await expect(t.advanceWithBattle(1,i,battle)).to.be.revertedWithCustomError(t,'InvalidBattle');await arena.verifyBattleResult(battle,mask,d.decryptionProof);await t.advanceWithBattle(1,i,battle);return mask&8?b:a;};
  const a=await fight(players[0],players[1],0),b=await fight(players[2],players[3],1),winner=await fight(a,b,2);
  const result=await t.getTournament(1);expect(result.recipient).eq(winner.address);expect(result.status).eq(4);
  const old=await balance(winner);await t.startRelease(1);expect(await balance(winner)).eq(old+100_000_000n);await expect(t.startRelease(1)).to.be.revertedWithCustomError(t,'InvalidState');
  const rp=await prove(1n);expect(rp.value).eq(true);await expect(t.settleRelease(1,false,rp.proof)).to.be.reverted;await t.settleRelease(1,true,rp.proof);expect((await t.getTournament(1)).status).eq(6);await expect(t.startRelease(1)).to.be.revertedWithCustomError(t,'InvalidState');
 });

});
