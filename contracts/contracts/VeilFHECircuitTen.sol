// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, ebool, euint8, euint16, euint32, euint64} from "@fhevm/solidity/lib/FHE.sol";

/// @title VeilFHECircuit — External FHE Combat, Summon & Twin Forge Circuit Library
/// @dev Invoked via DELEGATECALL from VeilbornArena so ciphertext ACL ownership stays bound to VeilbornArena.
library VeilFHECircuitTen {
    // Avoid overflow in the 16-bit battle circuit even after repeated fusions.
    uint16 internal constant MAX_FUSED_STAT = 4095;

    function rollEncryptedFighter(
        ebool paid,
        uint16 npcBias,
        bool forceArchetype,
        uint8 fixedArch
    ) external returns (euint64) {
        euint64 seed = FHE.randEuint64();
        // Ten almost-uniform buckets: six have 26 of 256 values; four have 25.
        euint8 pick = FHE.asEuint8(seed);
        euint8 arch = FHE.asEuint8(0);
        for (uint8 i = 1; i < 10; i++) {
            uint8 threshold = i <= 6 ? i * 26 : uint8(156 + (i - 6) * 25);
            arch = FHE.add(arch, FHE.select(FHE.ge(pick, threshold), FHE.asEuint8(1), FHE.asEuint8(0)));
        }
        if (forceArchetype) { require(fixedArch < 10, "Invalid archetype"); arch = FHE.asEuint8(fixedArch); }

        euint8 roll = FHE.asEuint8(FHE.shr(seed, 8));
        return fighterFromRoll(arch, roll, npcBias, paid);
    }

    /// @dev Deterministic original stats per encrypted archetype and rarity.
    /// Character and rarity remain encrypted; no stat roll affects the result.
    /// The guardian-only bias is retained separately from the player baseline.
    /// Each packed table entry holds attack, defense, speed offsets in 4-bit nibbles.
    function fighterFromRoll(euint8 arch, euint8 roll, uint16 npcBias, ebool paid)
        internal returns (euint64)
    {
        ebool isLeg = FHE.ge(roll, 246);
        ebool isEpic = FHE.ge(roll, 218);
        ebool isRare = FHE.ge(roll, 154);

        euint8 rarity = FHE.select(
            isLeg,
            FHE.asEuint8(4),
            FHE.select(isEpic, FHE.asEuint8(3), FHE.select(isRare, FHE.asEuint8(2), FHE.asEuint8(1)))
        );

        euint16 tierBase = FHE.select(
            isLeg,
            FHE.asEuint16(125),
            FHE.select(isEpic, FHE.asEuint16(85), FHE.select(isRare, FHE.asEuint16(55), FHE.asEuint16(30)))
        );
        euint16 baseOffset = FHE.add(tierBase, FHE.asEuint16(npcBias));

        // Roster order: Ronin-9, Ember, Goliath, Spark, Shadow, Valkyrie,
        // Orion, Nightshade, Ironclad, Kai. Packed as 0xSDA.
        uint16[10] memory offsets = [uint16(0x649), 0x83a, 0x4a8, 0x848, 0x94a, 0x7a7, 0x95b, 0x97a, 0x7c8, 0xaaa];
        euint16 profile = FHE.asEuint16(offsets[0]);
        for (uint8 i = 1; i < 10; i++) {
            profile = FHE.select(FHE.eq(arch, i), FHE.asEuint16(offsets[i]), profile);
        }
        euint16 atk = FHE.add(baseOffset, FHE.and(profile, 15));
        euint16 def = FHE.add(baseOffset, FHE.and(FHE.shr(profile, 4), 15));
        euint16 spd = FHE.add(baseOffset, FHE.and(FHE.shr(profile, 8), 15));

        euint64 card = pack(arch, rarity, atk, def, spd, FHE.asEuint8(0));
        return FHE.select(paid, card, FHE.asEuint64(0));
    }

    /// @notice Computes a hidden quest result from encrypted squad power and FHE randomness.
    /// Probability is floor(clamp(power * 60 / target - 10, 5, 95)) percent,
    /// quantized to 256 possible random values. No decrypted stats enter the contract.
    function evaluateQuest(euint64[3] memory words, uint32 target) external returns (ebool) {
        euint32 power = FHE.asEuint32(0);
        for (uint256 i = 0; i < 3; i++) {
            power = FHE.add(power, FHE.asEuint32(FHE.asEuint16(FHE.shr(words[i], 8))));
            power = FHE.add(power, FHE.asEuint32(FHE.asEuint16(FHE.shr(words[i], 24))));
            power = FHE.add(power, FHE.asEuint32(FHE.asEuint16(FHE.shr(words[i], 40))));
        }
        euint32 scaled = FHE.div(FHE.mul(power, uint32(60)), target);
        // Clamp before subtraction so unsigned FHE arithmetic cannot underflow.
        scaled = FHE.max(scaled, uint32(15));
        euint32 chance = FHE.min(FHE.sub(scaled, uint32(10)), uint32(95));
        euint32 threshold = FHE.div(FHE.mul(chance, uint32(256)), uint32(100));
        return FHE.lt(FHE.asEuint32(FHE.randEuint8()), threshold);
    }

    function computeStrictForgedWord(
        euint64 wordA,
        euint64 wordB
    ) external returns (ebool validMatch, euint64 forgedWord) {
        euint8 archA = _archetype(wordA);
        euint8 archB = _archetype(wordB);
        euint8 rarA = FHE.and(FHE.asEuint8(FHE.shr(wordA, 3)), 7);
        euint8 rarB = FHE.and(FHE.asEuint8(FHE.shr(wordB, 3)), 7);

        validMatch = FHE.and(FHE.eq(archA, archB), FHE.and(FHE.eq(rarA, rarB), FHE.gt(rarA, 0)));

        // Originals store zero, which represents one contributing fighter.
        // Fused cards store the exact number of original fighters they contain.
        euint8 countA = FHE.asEuint8(FHE.shr(wordA, 56));
        euint8 countB = FHE.asEuint8(FHE.shr(wordB, 56));
        euint16 aCount = FHE.asEuint16(FHE.select(FHE.eq(countA, 0), FHE.asEuint8(1), countA));
        euint16 bCount = FHE.asEuint16(FHE.select(FHE.eq(countB, 0), FHE.asEuint8(1), countB));
        euint16 totalCount = FHE.add(aCount, bCount);
        validMatch = FHE.and(validMatch, FHE.le(totalCount, 255));

        euint16 newAtk = _fuseStat(FHE.asEuint16(FHE.shr(wordA, 8)), FHE.asEuint16(FHE.shr(wordB, 8)));
        euint16 newDef = _fuseStat(FHE.asEuint16(FHE.shr(wordA, 24)), FHE.asEuint16(FHE.shr(wordB, 24)));
        euint16 newSpd = _fuseStat(FHE.asEuint16(FHE.shr(wordA, 40)), FHE.asEuint16(FHE.shr(wordB, 40)));
        forgedWord = pack(archA, rarA, newAtk, newDef, newSpd, FHE.asEuint8(totalCount));
    }

    function evaluateThreeLanes(
        ebool validFight,
        euint64[3] memory atkWords,
        euint64[3] memory defWords
    ) external returns (ebool matchWon, euint8 resultMask) {
        euint32 battleRng = FHE.randEuint32();
        euint8 lanesWon = FHE.asEuint8(0);
        euint8 rawMask = FHE.asEuint8(0);

        for (uint8 i = 0; i < 3; i++) {
            ebool won = _resolveLane(
                atkWords[i],
                defWords[i],
                FHE.and(FHE.asEuint16(FHE.shr(battleRng, i * 8)), 7),
                FHE.and(FHE.asEuint16(FHE.shr(battleRng, i * 8 + 4)), 7)
            );
            lanesWon = FHE.add(lanesWon, FHE.select(won, FHE.asEuint8(1), FHE.asEuint8(0)));
            rawMask = FHE.add(rawMask, FHE.select(won, FHE.asEuint8(uint8(1) << i), FHE.asEuint8(0)));
        }

        matchWon = FHE.and(validFight, FHE.ge(lanesWon, 2));
        rawMask = FHE.add(rawMask, FHE.select(matchWon, FHE.asEuint8(8), FHE.asEuint8(0)));
        // Bit 4 records verified funding, so unpaid fights cannot be mistaken for a defeat.
        resultMask = FHE.select(validFight, FHE.add(rawMask, 16), FHE.asEuint8(0));
    }

    function computeScoutClue(
        uint8 clueType,
        euint64[3] memory defWords,
        euint64 myLeadWord
    ) external returns (euint8 rawClue) {
        if (clueType == 0) {
            euint8 r0 = _realm(defWords[0]);
            euint8 r1 = _realm(defWords[1]);
            euint8 r2 = _realm(defWords[2]);
            rawClue = FHE.select(
                FHE.eq(r0, r1),
                r0,
                FHE.select(FHE.eq(r0, r2), r0, FHE.select(FHE.eq(r1, r2), r1, FHE.asEuint8(4)))
            );
        } else if (clueType == 1) {
            euint16 defLeadSpd = FHE.asEuint16(FHE.shr(defWords[0], 40));
            euint16 mySpd = FHE.asEuint16(FHE.shr(myLeadWord, 40));
            rawClue = FHE.select(FHE.gt(defLeadSpd, mySpd), FHE.asEuint8(1), FHE.asEuint8(0));
        } else {
            euint16 totalPower = FHE.add(
                FHE.add(_statSum(defWords[0]), _statSum(defWords[1])),
                _statSum(defWords[2])
            );
            rawClue = FHE.select(
                FHE.gt(totalPower, 750),
                FHE.asEuint8(3),
                FHE.select(FHE.gt(totalPower, 450), FHE.asEuint8(2), FHE.asEuint8(1))
            );
        }
    }

    function _archetype(euint64 word) private returns (euint8) {
        return FHE.or(FHE.and(FHE.asEuint8(word), 7), FHE.and(FHE.asEuint8(FHE.shr(word, 3)), 8));
    }
    // Ember: 0,1; Tide: 4,7,9; Gale: 3,5; Stone: 2,6,8.
    function _realm(euint64 word) private returns (euint8) {
        euint8 a = _archetype(word);
        ebool tide = FHE.or(FHE.eq(a, 4), FHE.or(FHE.eq(a, 7), FHE.eq(a, 9)));
        ebool gale = FHE.or(FHE.eq(a, 3), FHE.eq(a, 5));
        ebool stone = FHE.or(FHE.eq(a, 2), FHE.or(FHE.eq(a, 6), FHE.eq(a, 8)));
        return FHE.select(tide, FHE.asEuint8(1), FHE.select(gale, FHE.asEuint8(2), FHE.select(stone, FHE.asEuint8(3), FHE.asEuint8(0))));
    }

    /// @dev Base stat + floor(donor stat / 4), capped so lane arithmetic is safe.
    function _fuseStat(euint16 base, euint16 donor) private returns (euint16) {
        euint32 sum = FHE.add(FHE.asEuint32(base), FHE.asEuint32(FHE.shr(donor, 2)));
        return FHE.asEuint16(FHE.min(sum, uint32(MAX_FUSED_STAT)));
    }

    function _statSum(euint64 packed) private returns (euint16) {
        euint16 atk = FHE.asEuint16(FHE.shr(packed, 8));
        euint16 def = FHE.asEuint16(FHE.shr(packed, 24));
        euint16 spd = FHE.asEuint16(FHE.shr(packed, 40));
        return FHE.add(FHE.add(atk, def), spd);
    }

    function _resolveLane(
        euint64 cardA,
        euint64 cardB,
        euint16 jitterA,
        euint16 jitterB
    ) private returns (ebool) {
        euint8 realmA = _realm(cardA);
        euint8 realmB = _realm(cardB);

        euint16 atkA = FHE.asEuint16(FHE.shr(cardA, 8));
        euint16 defA = FHE.asEuint16(FHE.shr(cardA, 24));
        euint16 spdA = FHE.asEuint16(FHE.shr(cardA, 40));

        euint16 atkB = FHE.asEuint16(FHE.shr(cardB, 8));
        euint16 defB = FHE.asEuint16(FHE.shr(cardB, 24));
        euint16 spdB = FHE.asEuint16(FHE.shr(cardB, 40));

        ebool advA = FHE.eq(FHE.and(FHE.add(realmA, 1), 3), realmB);
        ebool advB = FHE.eq(FHE.and(FHE.add(realmB, 1), 3), realmA);

        euint16 effAtkA = FHE.select(advA, FHE.add(atkA, FHE.shr(atkA, 2)), atkA);
        euint16 effAtkB = FHE.select(advB, FHE.add(atkB, FHE.shr(atkB, 2)), atkB);

        effAtkA = FHE.select(FHE.gt(spdA, spdB), FHE.add(effAtkA, FHE.shr(atkA, 3)), effAtkA);
        effAtkB = FHE.select(FHE.gt(spdB, spdA), FHE.add(effAtkB, FHE.shr(atkB, 3)), effAtkB);

        euint16 scoreA = FHE.add(FHE.add(effAtkA, defA), jitterA);
        euint16 scoreB = FHE.add(FHE.add(effAtkB, defB), jitterB);

        return FHE.gt(scoreA, scoreB);
    }

    function pack(
        euint8 arch,
        euint8 rarity,
        euint16 atk,
        euint16 def,
        euint16 spd,
        euint8 gen
    ) public returns (euint64) {
        // Bits 0..2 carry the low archetype bits; spare bit 6 carries bit 3.
        euint64 res = FHE.asEuint64(FHE.and(arch, 7));
        res = FHE.or(res, FHE.shl(FHE.asEuint64(FHE.and(arch, 8)), 3));
        res = FHE.or(res, FHE.shl(FHE.asEuint64(rarity), 3));
        res = FHE.or(res, FHE.shl(FHE.asEuint64(atk), 8));
        res = FHE.or(res, FHE.shl(FHE.asEuint64(def), 24));
        res = FHE.or(res, FHE.shl(FHE.asEuint64(spd), 40));
        res = FHE.or(res, FHE.shl(FHE.asEuint64(gen), 56));
        return res;
    }
}
