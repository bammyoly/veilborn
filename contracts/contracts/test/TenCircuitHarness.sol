// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;
import {FHE, ebool, euint64, euint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {VeilFHECircuitTen} from "../VeilFHECircuitTen.sol";
contract TenCircuitHarness is ZamaEthereumConfig {
    ebool private valid; euint64 private output; euint8 private clue;
    function calculate(uint64 a, uint64 b) external {
        (valid, output) = VeilFHECircuitTen.computeStrictForgedWord(FHE.asEuint64(a), FHE.asEuint64(b));
        FHE.allowThis(valid); FHE.allowThis(output); FHE.allow(valid, msg.sender); FHE.allow(output, msg.sender);
    }
    function roll(uint8 archetype) external {
        output = VeilFHECircuitTen.rollEncryptedFighter(FHE.asEbool(true),0,true,archetype);
        FHE.allowThis(output); FHE.allow(output,msg.sender);
    }
    function scout(uint64 card) external {
        euint64[3] memory cards = [FHE.asEuint64(card), FHE.asEuint64(card), FHE.asEuint64(card)];
        clue = VeilFHECircuitTen.computeScoutClue(0, cards, cards[0]);
        FHE.allowThis(clue); FHE.allow(clue,msg.sender);
    }
    function clueHandle() external view returns(euint8) { return clue; }
    function handles() external view returns(ebool,euint64) { return(valid,output); }
}
