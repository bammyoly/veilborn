import * as fs from 'fs';import * as path from 'path';import {ethers,network} from 'hardhat';
async function main(){
 if(network.name!=='sepolia'||(await ethers.provider.getNetwork()).chainId!==11155111n)throw Error('Sepolia only');
 const f=path.join(__dirname,'..','deployment-staging','once-faucet-sepolia.json');const j=JSON.parse(fs.readFileSync(f,'utf8'));if(j.status!=='staged')throw Error('Deployment is not staged');if(j.smoke)throw Error('Smoke journal exists; inspect it instead of duplicating.');
 const [owner]=await ethers.getSigners();if(owner.address.toLowerCase()!==j.deployer.toLowerCase()||!process.env.DEPLOYER_PRIVATE_KEY)throw Error('Explicit deployment signer required');
 const wallet=ethers.Wallet.createRandom().connect(ethers.provider);const update=()=>fs.writeFileSync(f,JSON.stringify(j,null,2)+'\n');j.smoke={status:'created',testWallet:wallet.address};update();
 const fund=await owner.sendTransaction({to:wallet.address,value:ethers.parseEther('0.00002')});j.smoke.status='funding-submitted';j.smoke.fundTx=fund.hash;update();console.log('Disposable test wallet funded transaction:',fund.hash);await fund.wait();j.smoke.status='funded';update();
 const shard=await ethers.getContractAt('VeilShardOnce',j.shard,wallet);const claim=await shard.claimFaucet(true);j.smoke.status='claim-submitted';j.smoke.claimTx=claim.hash;update();console.log('Starter claim transaction:',claim.hash);const receipt=await claim.wait();if(!receipt||receipt.status!==1)throw Error('Claim did not confirm');
 const blockTag=receipt.blockNumber;const [claimed,last,approved]=await Promise.all([shard.starterClaimed(wallet.address,{blockTag}),shard.lastFaucetClaim(wallet.address,{blockTag}),shard.isOperator(wallet.address,j.arena,{blockTag})]);if(!claimed||last===0n||!approved)throw Error('First claim verification failed');
 let rejected=false;try{await shard.claimFaucet.staticCall(true,{blockTag})}catch(e:any){let info;try{info=shard.interface.parseError(e.data)}catch{}if(info?.name!=='StarterAlreadyClaimed')throw e;rejected=true;}if(!rejected)throw Error('Second claim was not rejected');j.smoke.status='passed';j.smoke.block=blockTag;j.smoke.secondClaimRejected=true;update();console.log('First claim confirmed; a second claim from the same wallet was rejected on-chain.');
}
main().catch(e=>{console.error('Smoke test stopped:',e.shortMessage||e.message);process.exitCode=1;});
