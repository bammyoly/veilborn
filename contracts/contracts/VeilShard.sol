// SPDX-License-Identifier: BSD-3-Clause-Clear
pragma solidity ^0.8.27;

import {FHE, euint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ERC7984} from "@openzeppelin/confidential-contracts/token/ERC7984/ERC7984.sol";

/// @title VeilShard (cSHARD) — Confidential ERC-7984 Currency & ETH Revenue Shop for Veilborn
/// @notice Hides player Shard balances, pack summons, Twin Forge fusions, and 100-Shard Veil Fight Lobby wagers,
///         while generating protocol ETH revenue via the Shard Sanctum ETH -> cSHARD swap.
contract VeilShard is ZamaEthereumConfig, ERC7984, Ownable {
    /// @notice ERC-7984 uses 6 decimals: 1 cSHARD = 1_000_000 raw units.
    ///         Starter Faucet grants 500 cSHARD (500_000_000 raw units) every 30 minutes.
    uint64 public constant FAUCET_AMOUNT = 500_000_000;
    uint256 public constant FAUCET_COOLDOWN = 30 minutes;

    /// @notice Base exchange rate in the Shard Sanctum Shop:
    ///         1 Sepolia ETH = 1,000,000 cSHARD (so 0.0001 ETH = 100 cSHARD, 0.001 ETH = 1,000 cSHARD).
    uint256 public constant BASE_SHARDS_PER_ETH = 1_000_000;
    uint256 public constant MIN_PURCHASE_WEI = 0.0001 ether; // Minimum swap = 100 cSHARD

    address public arenaContract;
    uint256 public totalEthRevenue;
    uint256 public totalShardsSoldRaw;

    mapping(address => uint256) public lastFaucetClaim;

    error FaucetCooldownActive(uint256 nextClaimTimestamp);
    error UnauthorizedArena();
    error BelowMinimumEthPurchase(uint256 minimumWei);
    error ShardPurchaseOverflow();
    error TreasuryTransferFailed();

    event FaucetClaimed(address indexed player, uint256 timestamp);
    event ShardsPurchased(
        address indexed buyer,
        uint256 weiPaid,
        uint64 rawUnitsMinted,
        uint8 bonusPercent
    );
    event TreasuryWithdrawn(address indexed to, uint256 amountWei);
    event ArenaConfigured(address indexed arena);

    constructor(address initialOwner)
        ERC7984("Veilborn Confidential Shard", "cSHARD", "https://veilborn.game/metadata/cshard.json")
        Ownable(initialOwner)
    {}

    function setArenaContract(address _arena) external onlyOwner {
        arenaContract = _arena;
        emit ArenaConfigured(_arena);
    }

    /// @notice Calculates exact confidential cSHARD raw units (6 decimals) + bonus tier for an ETH amount.
    /// @dev >= 0.005 ETH earns +25% bonus Shards; >= 0.0025 ETH earns +15% bonus Shards.
    function quoteBuyShards(uint256 weiAmount) public pure returns (uint64 rawUnits, uint8 bonusPercent) {
        if (weiAmount < MIN_PURCHASE_WEI) return (0, 0);

        if (weiAmount >= 0.005 ether) {
            bonusPercent = 25;
        } else if (weiAmount >= 0.0025 ether) {
            bonusPercent = 15;
        } else {
            bonusPercent = 0;
        }

        // 1 ETH (1e18 wei) -> 1_000_000 cSHARD * 1e6 decimals = 1e12 raw units -> weiAmount / 1e6
        uint256 baseRaw = (weiAmount * BASE_SHARDS_PER_ETH * 1_000_000) / 1 ether;
        uint256 totalRaw = (baseRaw * (100 + uint256(bonusPercent))) / 100;
        if (totalRaw > type(uint64).max) revert ShardPurchaseOverflow();

        rawUnits = uint64(totalRaw);
    }

    /// @notice Swap Sepolia ETH for confidential ERC-7984 cSHARD in the Shard Sanctum Shop.
    ///         Generates protocol ETH revenue stored in contract treasury.
    function buyShards(bool approveArena) external payable returns (uint64 rawUnitsMinted) {
        if (msg.value < MIN_PURCHASE_WEI) revert BelowMinimumEthPurchase(MIN_PURCHASE_WEI);

        (uint64 rawUnits, uint8 bonusPct) = quoteBuyShards(msg.value);
        totalEthRevenue += msg.value;
        totalShardsSoldRaw += rawUnits;

        euint64 encryptedMint = FHE.asEuint64(rawUnits);
        _mint(msg.sender, encryptedMint);

        if (approveArena && arenaContract != address(0)) {
            _setOperator(msg.sender, arenaContract, type(uint48).max);
        }

        emit ShardsPurchased(msg.sender, msg.value, rawUnits, bonusPct);
        return rawUnits;
    }

    /// @notice Withdraw accumulated ETH shop revenue to protocol treasury.
    function withdrawRevenue(address payable recipient) external onlyOwner {
        uint256 bal = address(this).balance;
        (bool ok, ) = recipient.call{value: bal}("");
        if (!ok) revert TreasuryTransferFailed();
        emit TreasuryWithdrawn(recipient, bal);
    }

    /// @notice Starter testnet faucet minting 500 confidential cSHARD + auto-operator approval.
    function claimFaucet(bool approveArena) external virtual {
        uint256 nextAllowed = lastFaucetClaim[msg.sender] + FAUCET_COOLDOWN;
        if (block.timestamp < nextAllowed) {
            revert FaucetCooldownActive(nextAllowed);
        }
        lastFaucetClaim[msg.sender] = block.timestamp;

        euint64 encryptedMint = FHE.asEuint64(FAUCET_AMOUNT);
        _mint(msg.sender, encryptedMint);

        if (approveArena && arenaContract != address(0)) {
            _setOperator(msg.sender, arenaContract, type(uint48).max);
        }

        emit FaucetClaimed(msg.sender, block.timestamp);
    }

    /// @notice Allows the VeilbornArena contract to mint confidential raid bounties or Champion Lobby liquidity.
    function mintConfidentialReward(address to, euint64 encryptedAmount) external {
        if (msg.sender != arenaContract) revert UnauthorizedArena();
        _mint(to, encryptedAmount);
    }
}
