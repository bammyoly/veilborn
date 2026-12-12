import {useCallback,useEffect,useRef,useState} from 'react';
import type {Address,WalletClient} from 'viem';
import {api,type SavedSquad,type SavedSquadSet} from './api';

export function useSavedSquads(account:Address|null,arena:Address|undefined,wallet:WalletClient|null){
  const [data,setData]=useState<SavedSquadSet>({version:0,squads:[]});const [loaded,setLoaded]=useState(false);const [busy,setBusy]=useState(false);const [error,setError]=useState('');
  const scope=`${account?.toLowerCase()||''}:${arena?.toLowerCase()||''}`;const scopeRef=useRef(scope);scopeRef.current=scope;
  const load=useCallback(async()=>{
    if(!account||!arena)return;
    try{setBusy(true);setError('');if(api.enabled){if(!wallet)throw Error('Connect a wallet to load saved squads.');await api.signIn(account,message=>wallet.signMessage({account,message}));}
      const result=await api.getSquads(account,arena);if(scopeRef.current===scope){setData(result);setLoaded(true);}
    }catch(e){if(scopeRef.current===scope)setError((e as Error).message||'Could not load squads.');}finally{if(scopeRef.current===scope)setBusy(false);}
  },[account,arena,wallet,scope]);
  useEffect(()=>{setData({version:0,squads:[]});setLoaded(false);setError('');if(account&&arena&&!api.enabled)void load();},[scope]);
  const save=async(squads:SavedSquad[])=>{
    if(!account||!arena||!loaded||busy)throw Error('Load your squads before saving.');
    try{setBusy(true);setError('');if(api.enabled){if(!wallet)throw Error('Wallet disconnected.');await api.signIn(account,message=>wallet.signMessage({account,message}));}
      const result=await api.saveSquads(account,arena,{version:data.version,squads});if(scopeRef.current===scope)setData(result);return true;
    }catch(e){if(scopeRef.current===scope)setError((e as Error).message||'Could not save squads.');return false;}finally{if(scopeRef.current===scope)setBusy(false);}
  };
  return {squads:data.squads,loaded,busy,error,load,save,remote:api.enabled};
}
export type SquadStore=ReturnType<typeof useSavedSquads>;
