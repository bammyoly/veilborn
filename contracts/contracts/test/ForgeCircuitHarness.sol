// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;
import {FHE, ebool, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {VeilFHECircuit} from "../VeilFHECircuit.sol";
contract ForgeCircuitHarness is ZamaEthereumConfig {
    ebool private valid;
    euint64 private output;
    function calculate(uint64 a, uint64 b) external {
        (valid, output) = VeilFHECircuit.computeStrictForgedWord(FHE.asEuint64(a), FHE.asEuint64(b));
        FHE.allowThis(valid); FHE.allowThis(output); FHE.allow(valid, msg.sender); FHE.allow(output, msg.sender);
    }
    function handles() external view returns (ebool, euint64) { return (valid, output); }
}
