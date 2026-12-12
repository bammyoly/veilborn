import * as fs from 'fs';
import * as path from 'path';
import { ethers, network } from 'hardhat';

async function main() {
  const key=process.env.DEPLOYER_PRIVATE_KEY?.trim().replace(/^0x/,'');
  if(!key || key.length!==64) throw Error('Explicit DEPLOYER_PRIVATE_KEY required; refusing test-mnemonic fallback.');
  if(network.name!=='sepolia') throw Error('This script is only for Sepolia.');
  const file=path.join(__dirname,'..','deployments','sepolia.json');
  const deployment=JSON.parse(fs.readFileSync(file,'utf8'));
  const shard=deployment.contracts.VeilShard.address;const arena=deployment.contracts.VeilbornArena.address;
  const [signer]=await ethers.getSigners();
  if(signer.address.toLowerCase()!==deployment.deployer.toLowerCase())throw Error('Configured signer does not match recorded deployer.');
  if((await ethers.provider.getNetwork()).chainId!==11155111n)throw Error('Wrong chain.');
  if((await ethers.provider.getCode(shard))==='0x'||(await ethers.provider.getCode(arena))==='0x')throw Error('Arena or cSHARD missing on chain.');
  const token=await ethers.getContractAt('VeilShard',shard);
  if((await token.arenaContract()).toLowerCase()!==arena.toLowerCase())throw Error('The token is linked to a different arena.');
  const staged=path.join(__dirname,'..','deployment-staging','prize-tournament-sepolia.json');
  if(fs.existsSync(staged))throw Error('Staged deployment already exists; inspect it before deploying again.');
  fs.mkdirSync(path.dirname(staged),{recursive:true});
  const factory=await ethers.getContractFactory('VeilPrizeTournament');
  const contract=await factory.deploy(arena,shard);const tx=contract.deploymentTransaction();if(!tx)throw Error('Deployment transaction missing.');
  const address=await contract.getAddress();
  fs.writeFileSync(staged,JSON.stringify({status:'submitted',network:'sepolia',arena,shard,address,txHash:tx.hash,deployer:signer.address},null,2)+'\n');
  console.log('Submitted:',tx.hash,'address:',address);
  const receipt=await tx.wait();if(!receipt||receipt.status!==1)throw Error('Deployment did not succeed. Inspect staged record.');
  if((await contract.arena()).toLowerCase()!==arena.toLowerCase()||(await contract.shard()).toLowerCase()!==shard.toLowerCase()||(await contract.WINDOW())!==172800n)throw Error('Post-deploy verification failed.');
  fs.writeFileSync(staged,JSON.stringify({status:'deployed',network:'sepolia',arena,shard,address,txHash:tx.hash,blockNumber:receipt.blockNumber,deployer:signer.address},null,2)+'\n');
  console.log('Deployment staged and verified; frontend not switched.');
}
main().catch(error=>{console.error(error);process.exitCode=1;});
