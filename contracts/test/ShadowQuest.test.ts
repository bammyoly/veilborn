import { paidSummon } from './helpers';
import { expect } from 'chai';
import { ethers, fhevm } from 'hardhat';
import { FhevmType } from '@fhevm/hardhat-plugin';

describe('Shadow Quest on-chain rewards', function () {
  it('locks fighters, prevents premature or fake claims, proves a result, and pays a victory exactly once', async function () {
    if (!fhevm.isMock) this.skip();
    const [owner, player] = await ethers.getSigners();
    const shard = await (await ethers.getContractFactory('VeilShard')).deploy(owner.address);
    const circuit = await (await ethers.getContractFactory('VeilFHECircuit')).deploy();
    const arena = await (await ethers.getContractFactory('VeilbornArena', { libraries: { VeilFHECircuit: await circuit.getAddress() } })).deploy(await shard.getAddress(), owner.address);
    await shard.setArenaContract(await arena.getAddress());
    await shard.connect(player).claimFaucet(true);
    await paidSummon(arena, player);
    const ids = [...await arena.getPlayerFighters(player.address)];
    await expect(arena.connect(player).startQuest(0, 1, ids)).to.be.revertedWithCustomError(arena, 'QuestStageLocked');
    await arena.connect(player).setDefenseSquad(ids);
    await expect(arena.connect(player).startQuest(0, 0, ids)).to.be.revertedWithCustomError(arena, 'QuestCardUnavailable');
    await arena.connect(player).clearDefenseSquad();
    expect((await arena.profiles(player.address)).hasDefenseSquad).to.equal(false);
    let won = false;
    for (let attempt = 0; attempt < 30 && !won; attempt++) {
      const xpBefore = (await arena.profiles(player.address)).xp;
      const balBefore = await fhevm.userDecryptEuint(FhevmType.euint64, await shard.confidentialBalanceOf(player.address), await shard.getAddress(), player);
      const started = await (await arena.connect(player).startQuest(0, 0, ids)).wait();
      const hcu = fhevm.computeTransactionHCU(started!);
      console.log(`      quest start HCU: ${hcu.globalHCU}`);
      expect(hcu.globalHCU).to.be.lt(20_000_000);
      expect(await arena.fighterOnQuest(ids[0])).to.equal(true);
      await expect(arena.connect(player).enterFightLobby(ids)).to.be.revertedWithCustomError(arena, 'QuestCardUnavailable');
      await expect(arena.connect(player).startForge(ids[0], ids[1])).to.be.revertedWithCustomError(arena, 'QuestCardUnavailable');
      await expect(arena.connect(player).requestQuestReveal()).to.be.revertedWithCustomError(arena, 'QuestNotReady');
      await expect(arena.connect(player).settleQuest(true, '0x')).to.be.revertedWithCustomError(arena, 'QuestRevealNotRequested');
      await ethers.provider.send('evm_increaseTime', [31]);
      await ethers.provider.send('evm_mine', []);
      await arena.connect(player).requestQuestReveal();
      const q = await arena.getQuest(player.address);
      const decrypted = await fhevm.publicDecrypt([q.resultHandle]);
      won = Boolean(decrypted.clearValues[q.resultHandle as `0x${string}`]);
      await expect(arena.connect(player).settleQuest(!won, decrypted.decryptionProof)).to.be.reverted;
      await arena.connect(player).settleQuest(won, decrypted.decryptionProof);
      expect(await arena.fighterOnQuest(ids[0])).to.equal(false);
      expect((await arena.profiles(player.address)).xp).to.equal(xpBefore + (won ? 20n : 0n));
      const balAfter = await fhevm.userDecryptEuint(FhevmType.euint64, await shard.confidentialBalanceOf(player.address), await shard.getAddress(), player);
      expect(balAfter).to.equal(balBefore + (won ? 25_000_000n : 0n));
      await expect(arena.connect(player).settleQuest(won, decrypted.decryptionProof)).to.be.revertedWithCustomError(arena, 'NoQuest');
    }
    expect(won, 'probabilistic mock test did not win within 30 attempts').to.equal(true);
    expect(await arena.nextQuestLevel(player.address)).to.equal(1);
    await expect(arena.connect(player).startQuest(0, 0, ids)).to.be.revertedWithCustomError(arena, 'QuestStageLocked');
  });
});
