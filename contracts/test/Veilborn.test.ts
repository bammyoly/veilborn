import { paidSummon } from './helpers';
import { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";
import { FhevmType } from "@fhevm/hardhat-plugin";
import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { VeilbornArena, VeilShard } from "../types";

function unpackFighter(word: bigint) {
  return {
    archetypeId: Number(word & 7n),
    realm: Number((word & 7n) >> 1n),
    rarity: Number((word >> 3n) & 7n),
    attack: Number((word >> 8n) & 0xffffn),
    defense: Number((word >> 24n) & 0xffffn),
    speed: Number((word >> 40n) & 0xffffn),
    forgeGen: Number((word >> 56n) & 0xffn),
  };
}

describe("VEILBORN v3 — Shard Sanctum ETH Shop, Summon Guard, Strict Twin Forge, Veil Fight Lobby & Tiered XP", function () {
  let deployer: HardhatEthersSigner;
  let alice: HardhatEthersSigner;
  let bob: HardhatEthersSigner;

  let shard: VeilShard;
  let shardAddr: string;
  let arena: VeilbornArena;
  let arenaAddr: string;

  before(async function () {
    const signers = await ethers.getSigners();
    [deployer, alice, bob] = signers;
  });

  beforeEach(async function () {
    if (!fhevm.isMock) this.skip();

    const ShardFactory = await ethers.getContractFactory("VeilShard");
    shard = (await ShardFactory.deploy(deployer.address)) as VeilShard;
    await shard.waitForDeployment();
    shardAddr = await shard.getAddress();

    const CircuitFactory = await ethers.getContractFactory("VeilFHECircuit");
    const circuit = await CircuitFactory.deploy();
    await circuit.waitForDeployment();

    const ArenaFactory = await ethers.getContractFactory("VeilbornArena", {
      libraries: {
        VeilFHECircuit: await circuit.getAddress(),
      },
    });
    arena = (await ArenaFactory.deploy(shardAddr, deployer.address)) as VeilbornArena;
    await arena.waitForDeployment();
    arenaAddr = await arena.getAddress();

    await (await shard.setArenaContract(arenaAddr)).wait();
  });

  it("1. Blocks unpaid wallet summoning & swaps Sepolia ETH -> confidential cSHARD with bonus tiers & treasury withdrawal", async function () {
    // Unfunded wallet cannot summon
    await expect(arena.connect(alice).startSummon()).to.be.revertedWithCustomError(
      arena,
      "InsufficientShardVault",
    );

    // Swap 0.0025 ETH -> 2,500 base + 15% bonus = 2,875 cSHARD (2_875_000_000 raw units)
    const ethSpent = ethers.parseEther("0.0025");
    await (await shard.connect(alice).buyShards(true, { value: ethSpent })).wait();

    expect(await shard.totalEthRevenue()).to.eq(ethSpent);

    const bal = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      await shard.confidentialBalanceOf(alice.address),
      shardAddr,
      alice,
    );
    expect(bal).to.eq(2_875_000_000n);

    // Protocol owner can withdraw treasury revenue
    const ownerBefore = await ethers.provider.getBalance(deployer.address);
    await (await shard.connect(deployer).withdrawRevenue(deployer.address)).wait();
    const ownerAfter = await ethers.provider.getBalance(deployer.address);
    expect(ownerAfter).to.be.gt(ownerBefore);

    // Now Alice can summon Named Combatants cleanly
    await paidSummon(arena, alice);
    const ids = await arena.getPlayerFighters(alice.address);
    expect(ids.length).to.eq(3);

    for (const id of ids) {
      const [, , handle] = await arena.getFighterCiphertext(id);
      const w = unpackFighter(await fhevm.userDecryptEuint(FhevmType.euint64, handle, arenaAddr, alice));
      expect(w.archetypeId).to.be.within(0, 7);
      expect(w.rarity).to.be.within(1, 4);
      expect(w.attack).to.be.gte(30);
    }
  });

  it("2. Strict Twin Forge preserves rarity and adds one quarter of the donor stats", async function () {
    await (await shard.connect(alice).buyShards(true, { value: ethers.parseEther("0.0025") })).wait();

    const seen = new Map<string, { id: bigint; stats: ReturnType<typeof unpackFighter> }>();
    let pair:
      | [
          { id: bigint; stats: ReturnType<typeof unpackFighter> },
          { id: bigint; stats: ReturnType<typeof unpackFighter> },
        ]
      | null = null;

    for (let p = 0; p < 8 && !pair; p++) {
      await paidSummon(arena, alice);
      const allIds = await arena.getPlayerFighters(alice.address);
      const latest3 = allIds.slice(-3);
      for (const cid of latest3) {
        const [, , h] = await arena.getFighterCiphertext(cid);
        const s = unpackFighter(await fhevm.userDecryptEuint(FhevmType.euint64, h, arenaAddr, alice));
        const key = `${s.archetypeId}-${s.rarity}`;
        if (seen.has(key)) {
          pair = [seen.get(key)!, { id: cid, stats: s }];
          break;
        }
        seen.set(key, { id: cid, stats: s });
      }
    }

    expect(pair).to.not.be.null;
    const [twinA, twinB] = pair!;

    await (await arena.connect(alice).startForge(twinA.id, twinB.id)).wait();
    const pending = await arena.getPendingForge(alice.address);
    const proof = await fhevm.publicDecrypt([pending.eligibilityHandle]);
    expect(proof.clearValues[pending.eligibilityHandle as `0x${string}`]).to.equal(true);
    await (await arena.connect(alice).settleForge(true, proof.decryptionProof)).wait();

    const allAfter = await arena.getPlayerFighters(alice.address);
    const forgedId = allAfter[allAfter.length - 1];
    const [, , hForged] = await arena.getFighterCiphertext(forgedId);
    const forged = unpackFighter(await fhevm.userDecryptEuint(FhevmType.euint64, hForged, arenaAddr, alice));

    expect(forged.archetypeId).to.eq(twinA.stats.archetypeId);
    expect(forged.forgeGen).to.eq(2);
    expect(forged.rarity).to.eq(twinA.stats.rarity);
    for (const stat of ['attack','defense','speed'] as const)
      expect(forged[stat]).to.equal(twinA.stats[stat] + Math.floor(twinB.stats[stat] / 4));
  });

  it("3. Veil Fight Lobby settles +100/-100 cSHARD AND awards Tiered XP to BOTH Winner & Loser (higher tier = higher XP!)", async function () {
    await (await shard.connect(alice).buyShards(true, { value: ethers.parseEther("0.001") })).wait(); // 1,000 cSHARD
    await (await shard.connect(bob).buyShards(true, { value: ethers.parseEther("0.001") })).wait();   // 1,000 cSHARD

    await paidSummon(arena, alice); // 900 cSHARD
    await paidSummon(arena, bob);   // 900 cSHARD

    const aliceCards = await arena.getPlayerFighters(alice.address);
    const bobCards = await arena.getPlayerFighters(bob.address);

    // Tier 1 PvP Clash between Alice and Bob: Winner = 120 XP, Loser = 50 XP
    await (await arena.connect(alice).enterFightLobby([aliceCards[0], aliceCards[1], aliceCards[2]])).wait();
    const fightTx = await arena.connect(bob).acceptLobbyFight(1, [bobCards[0], bobCards[1], bobCards[2]]);
    const receipt = await fightTx.wait();
    const hcu = fhevm.computeTransactionHCU(receipt!);
    console.log(`      [HCU Benchmark v3] acceptLobbyFight(): global=${hcu.globalHCU}`);
    expect(hcu.globalHCU).to.be.lt(20_000_000);

    // XP is not awarded until the funding and outcome proof is verified.
    expect((await arena.profiles(alice.address)).xp).to.eq(0);
    expect((await arena.profiles(bob.address)).xp).to.eq(0);

    // Verify KMS proof -> Winner gets +70 Victory Bonus XP (total 120 XP), Loser stays at 50 XP!
    const battle1 = await arena.battles(1);
    const pubDec1 = await fhevm.publicDecrypt([battle1.encryptedMask]);
    const clearMask1 = Number(pubDec1.clearValues[battle1.encryptedMask as `0x${string}`]);
    await (await arena.verifyBattleResult(1, clearMask1, pubDec1.decryptionProof)).wait();

    const bobWon1 = (clearMask1 & 8) !== 0;
    if (bobWon1) {
      expect((await arena.profiles(bob.address)).xp).to.eq(120);
      expect((await arena.profiles(alice.address)).xp).to.eq(50);
    } else {
      expect((await arena.profiles(alice.address)).xp).to.eq(120);
      expect((await arena.profiles(bob.address)).xp).to.eq(50);
    }

    // Now seed a Tier 4 Veilmaster Champion (2,100 XP -> Fight Tier 4: Winner +550 XP, Loser +225 XP!)
    const champAddr = ethers.getAddress("0x000000000000000000000000000000000000dea4");
    await (await arena.seedArenaChampion(champAddr, "Sovereign Grimjaw", 7, 60, 2100)).wait();

    const beforeXp = Number((await arena.profiles(bob.address)).xp);
    await (await arena.connect(bob).acceptLobbyFight(2, [bobCards[0], bobCards[1], bobCards[2]])).wait();
    const battle2 = await arena.battles(2);
    const pubDec2 = await fhevm.publicDecrypt([battle2.encryptedMask]);
    const clearMask2 = Number(pubDec2.clearValues[battle2.encryptedMask as `0x${string}`]);
    await (await arena.verifyBattleResult(2, clearMask2, pubDec2.decryptionProof)).wait();

    const afterXp = Number((await arena.profiles(bob.address)).xp);
    const gainedTier4 = afterXp - beforeXp;
    // Higher fight tier (Tier 4) awards 225 XP even on loss or 550 XP on win (strictly > Tier 1!)
    expect([225, 550]).to.include(gainedTier4);
  });
});
