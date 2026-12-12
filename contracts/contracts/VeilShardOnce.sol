// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {VeilShard} from "./VeilShard.sol";

/// @notice Fresh testnet cSHARD with one starter grant per wallet, ever.
/// @dev Addresses are not identities: a person can use more than one wallet.
contract VeilShardOnce is VeilShard {
    mapping(address => bool) public starterClaimed;
    error StarterAlreadyClaimed();

    constructor(address initialOwner) VeilShard(initialOwner) {}

    function claimFaucet(bool approveArena) external override {
        if (starterClaimed[msg.sender]) revert StarterAlreadyClaimed();
        starterClaimed[msg.sender] = true;
        lastFaucetClaim[msg.sender] = block.timestamp;
        euint64 amount = FHE.asEuint64(FAUCET_AMOUNT);
        _mint(msg.sender, amount);
        if (approveArena && arenaContract != address(0)) {
            _setOperator(msg.sender, arenaContract, type(uint48).max);
        }
        emit FaucetClaimed(msg.sender, block.timestamp);
    }
}
