import { paidSummon } from './helpers';
import { expect } from 'chai';
import { ethers, fhevm } from 'hardhat';
import { FhevmType } from '@fhevm/hardhat-plugin';

describe('Safe proof-settled Twin Forge', function () {
  it('escrows only matching paid requests, protects fighters, verifies proofs, and recovers on cancel', async function () {
    if (!fhevm.isMock) this.skip();
    const [owner, player, other] = await ethers.getSigners();
    const shard = await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);
    const circuit = await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
    const arena = await (await ethers.getContractFactory('VeilbornArena', { libraries: { VeilFHECircuit: await circuit.getAddress() } })).deploy(await shard.getAddress(), owner.address);
    const shardAddr = await shard.getAddress(), arenaAddr = await arena.getAddress();
    await shard.setArenaContract(arenaAddr);
    await shard.connect(player).buyShards(true, {value: ethers.parseEther('0.0025')});
    const seen = new Map<string,bigint>();
    let pair: [bigint,bigint] | undefined, mismatch: [bigint,bigint] | undefined;
    for (let i=0; i<11 && (!pair || !mismatch); i++) {
      await paidSummon(arena, player);
      for (const id of (await arena.getPlayerFighters(player.address)).slice(-3)) {
        const [, , handle] = await arena.getFighterCiphertext(id);
        const word = await fhevm.userDecryptEuint(FhevmType.euint64, handle, arenaAddr, player);
        const key = `${word & 7n}:${(word >> 3n) & 7n}`;
        if (seen.has(key) && !pair) pair = [seen.get(key)!,id];
        const different = [...seen.entries()].find(([k]) => k !== key);
        if (different && !mismatch) mismatch = [different[1],id];
        if (!seen.has(key)) seen.set(key,id);
      }
    }
    expect(pair).not.to.equal(undefined); expect(mismatch).not.to.equal(undefined);
    const [a,b] = pair!, [m,n] = mismatch!;
    const bal = async () => fhevm.userDecryptEuint(FhevmType.euint64, await shard.confidentialBalanceOf(player.address), shardAddr, player);
    const proof = async () => { const p=await arena.getPendingForge(player.address); const d=await fhevm.publicDecrypt([p.eligibilityHandle]); return { p, d, ok: Boolean(d.clearValues[p.eligibilityHandle as `0x${string}`]) }; };
    const available = async (id: bigint) => expect((await arena.getFighterCiphertext(id)).burned).to.equal(false);
    const beforeMismatch = await bal();
    await arena.connect(player).startForge(m,n);
    expect(await bal()).to.equal(beforeMismatch);
    const badMatch=await proof(); expect(badMatch.ok).to.equal(false);
    await expect(arena.connect(player).settleForge(true,badMatch.d.decryptionProof)).to.be.reverted;
    await expect(arena.connect(other).settleForge(false,badMatch.d.decryptionProof)).to.be.revertedWithCustomError(arena,'NoPendingForge');
    await arena.connect(player).settleForge(false,badMatch.d.decryptionProof);
    await available(m); await available(n); expect(await bal()).to.equal(beforeMismatch);
    await expect(arena.connect(player).settleForge(false,badMatch.d.decryptionProof)).to.be.revertedWithCustomError(arena,'NoPendingForge');

    // Drain vault after fighters exist: a valid pair with insufficient funds must not burn.
    const input = fhevm.createEncryptedInput(shardAddr, player.address); input.add64(await bal());
    const enc = await input.encrypt();
    await shard.connect(player)['confidentialTransfer(address,bytes32,bytes)'](other.address, enc.handles[0], enc.inputProof);
    expect(await bal()).to.equal(0n);
    await arena.connect(player).startForge(a,b);
    const unfunded=await proof(); expect(unfunded.ok).to.equal(false);
    await arena.connect(player).settleForge(false,unfunded.d.decryptionProof);
    await available(a); await available(b); expect(await bal()).to.equal(0n);

    await shard.connect(player).claimFaucet(true);
    const ids = [...await arena.getPlayerFighters(player.address)];
    const c=ids.find(id=>id!==a && id!==b)!;
    await arena.connect(player).setDefenseSquad([a,b,c]);
    await expect(arena.connect(player).startForge(a,b)).to.be.revertedWithCustomError(arena,'ForgeCardUnavailable');
    await arena.connect(player).clearDefenseSquad();
    const before = await bal();
    const startReceipt = await (await arena.connect(player).startForge(a,b)).wait();
    const startHcu = fhevm.computeTransactionHCU(startReceipt!);
    console.log(`      safe forge start HCU: ${startHcu.globalHCU}`);
    expect(startHcu.globalHCU).to.be.lt(20_000_000);
    expect(await bal()).to.equal(before-75_000_000n);
    expect(await arena.fighterInForge(a)).to.equal(true);
    await available(a); await available(b);
    await expect(arena.connect(player).startForge(a,b)).to.be.revertedWithCustomError(arena,'ForgeAlreadyPending');
    await expect(arena.connect(player).enterFightLobby([a,b,c])).to.be.revertedWithCustomError(arena,'ForgeCardUnavailable');
    await expect(arena.connect(player).setDefenseSquad([a,b,c])).to.be.revertedWithCustomError(arena,'ForgeCardUnavailable');
    await expect(arena.connect(player).startQuest(0,0,[a,b,c])).to.be.revertedWithCustomError(arena,'ForgeCardUnavailable');
    await arena.connect(player).cancelForge();
    expect(await bal()).to.equal(before);
    expect(await arena.fighterInForge(a)).to.equal(false);
    await available(a); await available(b);
    await expect(arena.connect(player).cancelForge()).to.be.revertedWithCustomError(arena,'NoPendingForge');

    // Re-request; stale proof from the first request cannot settle a different handle.
    await arena.connect(player).startForge(a,b);
    const success = await proof(); expect(success.ok).to.equal(true);
    // Escrow remains valid even if the player spends their remaining balance.
    const spend = fhevm.createEncryptedInput(shardAddr, player.address); spend.add64(await bal());
    const spent = await spend.encrypt();
    await shard.connect(player)['confidentialTransfer(address,bytes32,bytes)'](other.address, spent.handles[0], spent.inputProof);
    expect(await bal()).to.equal(0n);
    await expect(arena.connect(player).settleForge(false,success.d.decryptionProof)).to.be.reverted;
    await expect(arena.connect(player).settleForge(false,unfunded.d.decryptionProof)).to.be.reverted;
    await expect(arena.connect(player).settleForge(true,success.d.decryptionProof)).to.emit(arena,'FightersForged');
    expect((await arena.getFighterCiphertext(a)).burned).to.equal(true);
    expect((await arena.getFighterCiphertext(b)).burned).to.equal(true);
    expect(await arena.fighterInForge(a)).to.equal(false);
    expect(await bal()).to.equal(0n);
    await expect(arena.connect(player).settleForge(true,success.d.decryptionProof)).to.be.revertedWithCustomError(arena,'NoPendingForge');
  });
});
