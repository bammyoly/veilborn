import * as fs from "fs";
import * as path from "path";
import hre, { ethers } from "hardhat";
import { exportToFrontend, NetworkDeployment } from "./export-frontend";

const VEIL_CHAMPIONS = [
  {
    name: "Kaelen Ashpit Vanguard",
    rank: "Initiate",
    address: "0x000000000000000000000000000000000000dEa1",
    archetypeId: 0,
    statBias: 0,
    initialXp: 120,
  },
  {
    name: "Sub-Abyss Nyx",
    rank: "Blade",
    address: "0x000000000000000000000000000000000000dEa2",
    archetypeId: 2,
    statBias: 18,
    initialXp: 420,
  },
  {
    name: "Grandmaster Storm Raider",
    rank: "Warlord",
    address: "0x000000000000000000000000000000000000dEa3",
    archetypeId: 4,
    statBias: 36,
    initialXp: 1050,
  },
  {
    name: "Sovereign Grimjaw",
    rank: "Veilmaster",
    address: "0x000000000000000000000000000000000000dEa4",
    archetypeId: 7,
    statBias: 60,
    initialXp: 2100,
  },
];

async function getTxOverrides(networkName: string) {
  if (networkName !== "sepolia") return {};
  const feeData = await ethers.provider.getFeeData();
  const baseGas = feeData.gasPrice ?? ethers.parseUnits("0.1", "gwei");
  const priority = ethers.parseUnits(process.env.DEPLOY_PRIORITY_GWEI || "0.05", "gwei");
  const maxFee = baseGas * 2n + priority;
  return {
    maxPriorityFeePerGas: priority,
    maxFeePerGas: maxFee,
  };
}

async function main() {
  const networkName = hre.network.name;
  if (networkName === "localhost") {
    await hre.fhevm.initializeCLIApi();
  }

  const { chainId } = await ethers.provider.getNetwork();
  const [deployer] = await ethers.getSigners();

  if (!deployer) {
    throw new Error("No deployer signer available!");
  }

  const startBal = await ethers.provider.getBalance(deployer.address);
  console.log("==========================================================");
  console.log(`🔥 Deploying VEILBORN v3 (Shard Sanctum + XP + Veil Fight Lobby) to: ${networkName} (${chainId})`);
  console.log(`👤 Deployer: ${deployer.address}`);
  console.log(`💰 Balance : ${ethers.formatEther(startBal)} ETH`);
  console.log("==========================================================\n");

  const overrides = await getTxOverrides(networkName);

  const resumeShard = process.env.RESUME_SHARD_ADDRESS;
  let shardAddress: string;
  let shardBlockNumber: number | undefined;
  let veilShard;
  if (resumeShard) {
    shardAddress = ethers.getAddress(resumeShard);
    if ((await ethers.provider.getCode(shardAddress)) === "0x") throw new Error("Resume token has no contract code");
    veilShard = await ethers.getContractAt("VeilShard", shardAddress);
    if ((await veilShard.owner()).toLowerCase() !== deployer.address.toLowerCase()) throw new Error("Resume token owner is not the deployer");
    if ((await veilShard.arenaContract()) !== ethers.ZeroAddress) throw new Error("Resume token is already linked to an arena");
    shardBlockNumber = process.env.RESUME_SHARD_BLOCK ? Number(process.env.RESUME_SHARD_BLOCK) : undefined;
    console.log(`1/5 Resuming previously deployed, unlinked VeilShard: ${shardAddress}`);
  } else {
    console.log("1/5 Deploying VeilShard (ERC-7984 cSHARD + ETH Swap Shop + Starter Faucet)...");
    const VeilShardFactory = await ethers.getContractFactory("VeilShard");
    veilShard = await VeilShardFactory.deploy(deployer.address, overrides);
    await veilShard.waitForDeployment();
    shardAddress = await veilShard.getAddress();
    shardBlockNumber = (await veilShard.deploymentTransaction()?.wait())?.blockNumber;
    console.log(`   ✔ VeilShard deployed at: ${shardAddress}`);
  }

  console.log("2/5 Deploying VeilFHECircuit library...");
  const VeilFHECircuitFactory = await ethers.getContractFactory("VeilFHECircuit");
  const circuitLib = await VeilFHECircuitFactory.deploy(overrides);
  await circuitLib.waitForDeployment();
  const circuitAddress = await circuitLib.getAddress();
  const circuitBlockNumber = (await circuitLib.deploymentTransaction()?.wait())?.blockNumber;
  console.log(`   ✔ VeilFHECircuit deployed at: ${circuitAddress}`);

  console.log("3/5 Deploying VeilbornArena (Named Combatants + Twin Forge + Veil Fight Lobby + Tiered XP)...");
  const VeilbornArenaFactory = await ethers.getContractFactory("VeilbornArena", {
    libraries: {
      VeilFHECircuit: circuitAddress,
    },
  });
  const arena = await VeilbornArenaFactory.deploy(shardAddress, deployer.address, overrides);
  await arena.waitForDeployment();
  const arenaAddress = await arena.getAddress();
  const arenaReceipt = await arena.deploymentTransaction()?.wait();
  console.log(`   ✔ VeilbornArena deployed at: ${arenaAddress}`);

  console.log("4/6 Deploying proof-verified four-player tournament...");
  const tournament = await (await ethers.getContractFactory("VeilTournament")).deploy(arenaAddress, overrides);
  await tournament.waitForDeployment();
  const tournamentAddress = await tournament.getAddress();
  const tournamentBlockNumber = (await tournament.deploymentTransaction()?.wait())?.blockNumber;
  console.log(`   ✔ VeilTournament deployed at: ${tournamentAddress}`);

  console.log("Deploying host-funded prize tournament...");
  const prizeTournament = await (await ethers.getContractFactory("VeilPrizeTournament")).deploy(arenaAddress, shardAddress, overrides);
  await prizeTournament.waitForDeployment();
  const prizeTournamentAddress = await prizeTournament.getAddress();
  const prizeTournamentBlockNumber = (await prizeTournament.deploymentTransaction()?.wait())?.blockNumber;
  console.log(`   ✔ VeilPrizeTournament deployed at: ${prizeTournamentAddress}`);

  console.log("3/4 Linking VeilbornArena on VeilShard...");
  await (await veilShard.setArenaContract(arenaAddress, overrides)).wait();
  console.log("   ✔ Linked");

  console.log("4/4 Seeding 4 Tiered Veil Champions & 100-cSHARD Veil Fight Lobbies...");
  const seededGuardians = [];
  for (const c of VEIL_CHAMPIONS) {
    const checksumAddr = ethers.getAddress(c.address.toLowerCase());
    await (
      await arena.seedArenaChampion(
        checksumAddr,
        c.name,
        c.archetypeId,
        c.statBias,
        c.initialXp,
        overrides,
      )
    ).wait();
    console.log(`   ✔ Seeded [${c.rank} · ${c.initialXp} XP] ${c.name} (Veil Fight Lobby + Guard Squad active)`);
    seededGuardians.push({
      name: c.name,
      rank: c.rank,
      address: checksumAddr,
      archetypeId: c.archetypeId,
      statBias: c.statBias,
      initialXp: c.initialXp,
    });
  }

  const endBal = await ethers.provider.getBalance(deployer.address);
  console.log(`\n⛽ Total ETH spent: ${ethers.formatEther(startBal - endBal)} ETH (Remaining: ${ethers.formatEther(endBal)} ETH)`);

  const deploymentsDir = path.resolve(__dirname, "..", "deployments");
  fs.mkdirSync(deploymentsDir, { recursive: true });

  const manifest: NetworkDeployment = {
    network: networkName,
    chainId: Number(chainId),
    deployer: deployer.address,
    deployedAt: new Date().toISOString(),
    contracts: {
      VeilShard: { address: shardAddress, blockNumber: shardBlockNumber },
      VeilFHECircuit: { address: circuitAddress, blockNumber: circuitBlockNumber },
      VeilTournament: { address: tournamentAddress, blockNumber: tournamentBlockNumber },
      VeilPrizeTournament: { address: prizeTournamentAddress, blockNumber: prizeTournamentBlockNumber },
      VeilbornArena: { address: arenaAddress, blockNumber: arenaReceipt?.blockNumber },
    },
    npcGuardians: seededGuardians,
  };

  const staged = process.env.STAGE_DEPLOYMENT === "yes";
  const manifestName = staged ? `${networkName}.staged.json` : `${networkName}.json`;
  fs.writeFileSync(path.join(deploymentsDir, manifestName), JSON.stringify(manifest, null, 2) + "\n");
  if (staged) console.log(`\nDeployment staged in ${manifestName}; frontend not switched.`);
  else { await exportToFrontend(networkName); console.log("\n🎉 VEILBORN live & exported to frontend!"); }
}

main().catch((error) => {
  console.error("\n❌ Deployment failed:", error);
  process.exitCode = 1;
});
