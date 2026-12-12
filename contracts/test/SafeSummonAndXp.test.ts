import { expect } from 'chai';
import { ethers, fhevm } from 'hardhat';
import { FhevmType } from '@fhevm/hardhat-plugin';
import { paidSummon } from './helpers';

describe('Safe summons and battle XP', function () {
  async function setup() {
    const [owner, alice, bob, sink] = await ethers.getSigners();
    const shard = await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);
    const circuit = await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
    const arena = await (await ethers.getContractFactory('VeilbornArena', {libraries:{VeilFHECircuit:await circuit.getAddress()}})).deploy(await shard.getAddress(),owner.address);
    await shard.setArenaContract(await arena.getAddress());
    return {owner,alice,bob,sink,shard,arena};
  }
  it('mints nothing for an initialized underfunded vault, rejects forged/replayed proofs, and refunds cancellation', async function () {
    if (!fhevm.isMock) this.skip();
    const {alice,bob,shard,arena}=await setup(); const token=await shard.getAddress();
    await shard.connect(alice).claimFaucet(true);
    const transfer = fhevm.createEncryptedInput(token,alice.address);transfer.add64(500_000_000n);const encrypted=await transfer.encrypt();
    await shard.connect(alice)['confidentialTransfer(address,bytes32,bytes)'](bob.address,encrypted.handles[0],encrypted.inputProof);
    await arena.connect(alice).startSummon();
    let pending=await arena.getPendingSummon(alice.address);
    let dec=await fhevm.publicDecrypt([pending.paymentHandle]);expect(dec.clearValues[pending.paymentHandle as `0x${string}`]).to.equal(false);
    await expect(arena.connect(alice).settleSummon(true,dec.decryptionProof)).to.be.reverted;
    await arena.connect(alice).settleSummon(false,dec.decryptionProof);
    expect(await arena.getPlayerFighters(alice.address)).to.have.length(0);
    await expect(arena.connect(alice).settleSummon(false,dec.decryptionProof)).to.be.revertedWithCustomError(arena,'NoPendingSummon');
    await shard.connect(alice).buyShards(true,{value:ethers.parseEther('0.0001')});
    const balance=async()=>fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(alice.address),token,alice);
    expect(await balance()).to.equal(100_000_000n);
    await arena.connect(alice).startSummon();expect(await balance()).to.equal(0n);
    await expect(arena.connect(alice).startSummon()).to.be.revertedWithCustomError(arena,'SummonAlreadyPending');
    await arena.connect(alice).cancelSummon();expect(await balance()).to.equal(100_000_000n);
    expect(await arena.getPlayerFighters(alice.address)).to.have.length(0);
    await paidSummon(arena,alice);expect(await arena.getPlayerFighters(alice.address)).to.have.length(3);
    for(const id of await arena.getPlayerFighters(alice.address)){
      const [, , handle]=await arena.getFighterCiphertext(id);
      const word=await fhevm.userDecryptEuint(FhevmType.euint64,handle,await arena.getAddress(),alice);
      expect((word>>3n)&7n).to.be.gte(1n);
    }
  });
  it('does not grant XP or a win on an unpaid fight, pays only after proof, and limits repeat opponents', async function () {
    if (!fhevm.isMock) this.skip();
    const {alice,bob,sink,shard,arena}=await setup();const token=await shard.getAddress();
    await shard.connect(alice).claimFaucet(true);await shard.connect(bob).claimFaucet(true);
    await paidSummon(arena,alice);await paidSummon(arena,bob);
    const a=[...await arena.getPlayerFighters(alice.address)], b=[...await arena.getPlayerFighters(bob.address)];
    // Drain Alice's remaining 400; she can open an initialized but unfunded lobby.
    const transfer=fhevm.createEncryptedInput(token,alice.address);transfer.add64(400_000_000n);const enc=await transfer.encrypt();
    await shard.connect(alice)['confidentialTransfer(address,bytes32,bytes)'](sink.address,enc.handles[0],enc.inputProof);
    await arena.connect(alice).enterFightLobby(a);await arena.connect(bob).acceptLobbyFight(1,b);
    expect(await fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(bob.address),token,bob)).to.equal(400_000_000n);
    expect(await fhevm.userDecryptEuint(FhevmType.euint64,await shard.confidentialBalanceOf(alice.address),token,alice)).to.equal(0n);
    expect((await arena.profiles(alice.address)).xp).to.equal(0n);expect((await arena.profiles(bob.address)).xp).to.equal(0n);
    let battle=await arena.battles(1);let d=await fhevm.publicDecrypt([battle.encryptedMask]);let m=Number(d.clearValues[battle.encryptedMask as `0x${string}`]);expect(m).to.equal(0);
    await expect(arena.verifyBattleResult(1,16,d.decryptionProof)).to.be.reverted;
    await expect(arena.verifyBattleResult(1,m,d.decryptionProof)).to.emit(arena,'BattleInvalid');
    expect((await arena.profiles(alice.address)).xp).to.equal(0n);expect((await arena.profiles(bob.address)).xp).to.equal(0n);
    expect((await arena.profiles(alice.address)).wins).to.equal(0n);expect((await arena.profiles(bob.address)).losses).to.equal(0n);
    await expect(arena.verifyBattleResult(1,m,d.decryptionProof)).to.be.revertedWithCustomError(arena,'BattleAlreadySettled');
    await shard.connect(alice).buyShards(true,{value:ethers.parseEther('0.001')});
    for(let i=2;i<=3;i++){
      const oldA=(await arena.profiles(alice.address)).xp,oldB=(await arena.profiles(bob.address)).xp;
      await arena.connect(alice).enterFightLobby(a);await arena.connect(bob).acceptLobbyFight(i,b);
      expect((await arena.profiles(alice.address)).xp).to.equal(oldA);expect((await arena.profiles(bob.address)).xp).to.equal(oldB);
      battle=await arena.battles(i);d=await fhevm.publicDecrypt([battle.encryptedMask]);m=Number(d.clearValues[battle.encryptedMask as `0x${string}`]);expect(m&16).to.equal(16);
      await arena.verifyBattleResult(i,m,d.decryptionProof);
      const afterA=(await arena.profiles(alice.address)).xp,afterB=(await arena.profiles(bob.address)).xp;
      if(i===2){expect(afterA).to.be.gt(oldA);expect(afterB).to.be.gt(oldB);}else{expect(afterA).to.equal(oldA);expect(afterB).to.equal(oldB);}
      await expect(arena.verifyBattleResult(i,m,d.decryptionProof)).to.be.revertedWithCustomError(arena,'BattleAlreadySettled');
    }
    await ethers.provider.send('evm_increaseTime',[86401]);await ethers.provider.send('evm_mine',[]);
    const nextDayA=(await arena.profiles(alice.address)).xp;
    await arena.connect(alice).enterFightLobby(a);await arena.connect(bob).acceptLobbyFight(4,b);
    battle=await arena.battles(4);d=await fhevm.publicDecrypt([battle.encryptedMask]);m=Number(d.clearValues[battle.encryptedMask as `0x${string}`]);await arena.verifyBattleResult(4,m,d.decryptionProof);
    expect((await arena.profiles(alice.address)).xp).to.be.gt(nextDayA);
  });
  it('caps total daily battle XP even against different champions', async function () {
    if (!fhevm.isMock) this.skip();
    const {alice,shard,arena}=await setup();await shard.connect(alice).buyShards(true,{value:ethers.parseEther('0.01')});
    await paidSummon(arena,alice);const ids=[...await arena.getPlayerFighters(alice.address)];
    for(let i=1;i<=5;i++){
      const npc=ethers.getAddress(ethers.zeroPadValue(ethers.toBeHex(1000+i),20));
      await arena.seedArenaChampion(npc,`champ${i}`,i%8,0,2100);
      await arena.connect(alice).acceptLobbyFight(i,ids);
      const battle=await arena.battles(i),proof=await fhevm.publicDecrypt([battle.encryptedMask]);
      const mask=Number(proof.clearValues[battle.encryptedMask as `0x${string}`]);await arena.verifyBattleResult(i,mask,proof.decryptionProof);
    }
    expect((await arena.profiles(alice.address)).xp).to.equal(1000n);
    expect(await arena.battleXpToday(alice.address)).to.equal(1000n);
  });
  it('does not reward repeated fights against the same NPC on the same UTC day', async function () {
    if (!fhevm.isMock) this.skip();
    const {alice,shard,arena}=await setup();await shard.connect(alice).buyShards(true,{value:ethers.parseEther('0.001')});await paidSummon(arena,alice);
    const ids=[...await arena.getPlayerFighters(alice.address)];const npc=ethers.getAddress(ethers.zeroPadValue('0x1234',20));await arena.seedArenaChampion(npc,'Champion',0,0,120);
    for(let i=0;i<2;i++){
      const before=(await arena.profiles(alice.address)).xp,battleId=await arena.nextBattleId();await arena.connect(alice).acceptLobbyFight(1,ids);
      const battle=await arena.battles(battleId),proof=await fhevm.publicDecrypt([battle.encryptedMask]);const mask=Number(proof.clearValues[battle.encryptedMask as `0x${string}`]);
      await arena.verifyBattleResult(battleId,mask,proof.decryptionProof);const after=(await arena.profiles(alice.address)).xp;
      if(i===0)expect(after).to.be.gt(before);else expect(after).to.equal(before);
    }
  });
  it('enforces the three-minute per-pair raid cooldown for non-NPC guards', async function () {
    if (!fhevm.isMock) this.skip();
    const {alice,bob,shard,arena}=await setup();await shard.connect(alice).claimFaucet(true);await shard.connect(bob).claimFaucet(true);
    await paidSummon(arena,alice);await paidSummon(arena,bob);
    const a=[...await arena.getPlayerFighters(alice.address)],b=[...await arena.getPlayerFighters(bob.address)];
    await arena.connect(bob).setDefenseSquad(b);await arena.connect(alice).ambush(bob.address,a);
    await expect(arena.connect(alice).ambush(bob.address,a)).to.be.revertedWithCustomError(arena,'CooldownActive');
    await ethers.provider.send('evm_increaseTime',[181]);await ethers.provider.send('evm_mine',[]);
    await arena.connect(alice).ambush(bob.address,a);
  });
});
