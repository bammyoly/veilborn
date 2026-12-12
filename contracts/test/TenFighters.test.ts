import {expect} from 'chai';
import {ethers,fhevm} from 'hardhat';
import {FhevmType} from '@fhevm/hardhat-plugin';
import {paidSummon} from './helpers';
describe('Ten-fighter arena',function(){
 this.timeout(300000);
 it('preserves each of ten unique archetypes through encrypted roll and fusion without colliding 0/8 or 1/9',async function(){
  if(!fhevm.isMock)this.skip();const [owner]=await ethers.getSigners();const lib=await (await ethers.getContractFactory('VeilFHECircuitTen')).deploy();const h=await(await ethers.getContractFactory('TenCircuitHarness',{libraries:{VeilFHECircuitTen:await lib.getAddress()}})).deploy();const a=await h.getAddress();
  const pack=(i:number,rarity=1,atk=100,def=203,spd=307,count=0)=>BigInt(i&7)|(BigInt(i&8)<<3n)|(BigInt(rarity)<<3n)|(BigInt(atk)<<8n)|(BigInt(def)<<24n)|(BigInt(spd)<<40n)|(BigInt(count)<<56n);
  const calc=async(x:bigint,y:bigint)=>{await h.calculate(x,y);const [valid,word]=await h.handles();return [await fhevm.userDecryptEbool(valid,a,owner),await fhevm.userDecryptEuint(FhevmType.euint64,word,a,owner)] as const};
  for(let i=0;i<10;i++){await h.roll(i);let [,handle]=await h.handles();let word=await fhevm.userDecryptEuint(FhevmType.euint64,handle,a,owner);expect(Number(word&7n)|Number((word>>3n)&8n)).eq(i);await h.scout(pack(i));const clue=await fhevm.userDecryptEuint(FhevmType.euint8,await h.clueHandle(),a,owner);expect(clue).eq(BigInt([0,0,3,2,1,2,3,1,3,1][i]));let [ok,out]=await calc(pack(i),pack(i,1,31,42,53));expect(ok).eq(true);expect(out).eq(pack(i,1,107,213,320,2));}
  expect((await calc(pack(0),pack(8)))[0]).eq(false);expect((await calc(pack(1),pack(9)))[0]).eq(false);expect((await calc(pack(8),pack(8,2)))[0]).eq(false);expect((await calc(pack(9,1,4090,4095,4094,254),pack(9,1,31,42,53)))[1]).eq(pack(9,1,4095,4095,4095,255));expect((await calc(pack(9,1,100,100,100,255),pack(9)))[0]).eq(false);
 });
 it('starts a new arena and supports a funded encrypted fight with proof verification',async function(){
  if(!fhevm.isMock)this.skip();const [owner,a,b]=await ethers.getSigners();const shard=await(await ethers.getContractFactory('VeilShard')).deploy(owner.address);const lib=await(await ethers.getContractFactory('VeilFHECircuitTen')).deploy();const arena=await(await ethers.getContractFactory('VeilbornArenaTen',{libraries:{VeilFHECircuitTen:await lib.getAddress()}})).deploy(await shard.getAddress(),owner.address);await shard.setArenaContract(await arena.getAddress());
  for(const p of [a,b]){await shard.connect(p).claimFaucet(true);await shard.connect(p).setOperator(await arena.getAddress(),2n**48n-1n);await paidSummon(arena,p)}
  const aa=[...await arena.getPlayerFighters(a.address)],bb=[...await arena.getPlayerFighters(b.address)];await arena.connect(a).enterFightLobby(aa);await arena.connect(b).acceptLobbyFight(1,bb);const record=await arena.battles(1),d=await fhevm.publicDecrypt([record.encryptedMask]),mask=Number(d.clearValues[record.encryptedMask as `0x${string}`]);expect(mask&16).eq(16);await expect(arena.verifyBattleResult(1,mask^8,d.decryptionProof)).to.be.reverted;await arena.verifyBattleResult(1,mask,d.decryptionProof);expect((await arena.battles(1)).settledOnLeaderboard).eq(true);
 });
});
