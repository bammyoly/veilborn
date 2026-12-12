import {parseAbi, type Address, type Hex} from 'viem';
import type {ZamaSDK} from '@zama-fhe/sdk';
import {sepoliaPublicClient, forgetBadDecrypt} from './zama';

const ACL='0xf0Ffdc93b7E186bC2f8CB3dAA75D86d1930A433D' as Address;
const ACL_ABI=parseAbi(['function persistAllowed(bytes32 handle,address account) view returns(bool)']);
type Input={encryptedValue:Hex;contractAddress:Address};
type Decryptor=Pick<ZamaSDK['decryption'],'decryptValues'>;
const pause=(ms:number)=>new Promise<void>(resolve=>window.setTimeout(resolve,ms));

/** Retry an ACL error only if both permissions are actually present on chain.
 * Never manufacture an ACL grant or retry wallet rejections. */
export async function decryptWithAclRetry(sdk:Decryptor,inputs:Input[],account:Address,options?:{wait?:(ms:number)=>Promise<void>;checkAcl?:(handle:Hex,actor:Address)=>Promise<boolean>}):Promise<Record<string,unknown>>{
  const wait=options?.wait||pause;
  const check=options?.checkAcl||((handle:Hex,actor:Address)=>sepoliaPublicClient.readContract({address:ACL,abi:ACL_ABI,functionName:'persistAllowed',args:[handle,actor]}));
  for(let attempt=0;;attempt++){
    try{return await sdk.decryptValues(inputs);}
    catch(error){
      const e=error as {name?:string;account?:string;contractAddress?:string;encryptedValue?:string};
      const input=inputs.find(x=>x.encryptedValue.toLowerCase()===e.encryptedValue?.toLowerCase()&&x.contractAddress.toLowerCase()===e.contractAddress?.toLowerCase());
      if(attempt>=2||e.name!=='NotEntitledError'||!input||e.account?.toLowerCase()!==account.toLowerCase())throw error;
      let granted=false;try{const [user,contract]=await Promise.all([check(input.encryptedValue,account),check(input.encryptedValue,input.contractAddress)]);granted=user&&contract;}catch{/* don't assume access when RPC is unavailable */}
      if(!granted)throw error;
      await wait(1500*(attempt+1));
    }
  }
}

/** Reject malformed plaintext; evict only that handle before a bounded retry. */
export async function revealFighterWord(sdk:Decryptor,handle:Hex,contract:Address,account:Address,options?:{wait?:(ms:number)=>Promise<void>;forget?:(account:Address,contract:Address,handle:Hex)=>Promise<void>;onRetry?:()=>void}):Promise<bigint>{
 const wait=options?.wait||pause,forget=options?.forget||forgetBadDecrypt;
 for(let attempt=0;attempt<3;attempt++){
   if(attempt)options?.onRetry?.();
   const result=await decryptWithAclRetry(sdk,[{encryptedValue:handle,contractAddress:contract}],account,{wait});
   const entry=Object.entries(result).find(([key])=>key.toLowerCase()===handle.toLowerCase());
   if(entry&&entry[1]!=null){let word:bigint|undefined;try{word=BigInt(String(entry[1]));}catch{/* malformed response */}if(word!==undefined){const rarity=Number((word>>3n)&7n);if(rarity>=1&&rarity<=4)return word;}}
   await forget(account,contract,handle);
   if(attempt<2)await wait(1800);
 }
 throw Error('This fighter is taking longer to unmask. Your fighter remains in Barracks; try again shortly. No new summon or payment is needed.');
}
