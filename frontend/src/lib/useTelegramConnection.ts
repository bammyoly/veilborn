import {useCallback, useEffect, useRef, useState} from 'react';
import type {Address, WalletClient} from 'viem';
import {api, TelegramStatusAuthorizationRequired} from './api';
import {walletClientMatches} from './zamaWallet';

type Phase = 'checking' | 'verify' | 'linked' | 'unlinked' | 'pending' | 'error';
type View = {scope:string; phase:Phase; username:string|null; url:string; notice:string};
type Options = {account:Address|null; wallet:WalletClient|null; chainId:number|undefined; connector:unknown; visible:boolean};
const empty = (scope:string,phase:Phase='checking'):View => ({scope,phase,username:null,url:'',notice:''});
function safeTelegramLink(value:string): boolean {
  try {
    const u=new URL(value);
    const keys=[...u.searchParams.keys()];
    return u.protocol==='https:' && u.hostname==='t.me' && !u.port && !u.username && !u.password && !u.hash && /^\/[A-Za-z0-9_]{5,32}$/.test(u.pathname) && keys.length===1 && keys[0]==='start' && /^[A-Za-z0-9_-]{32}$/.test(u.searchParams.get('start')||'');
  } catch { return false; }
}

export function useTelegramConnection(options:Options, client:typeof api=api) {
  const {account,wallet,chainId,connector,visible}=options;
  const scope=account?.toLowerCase() || '';
  const identity=useRef({scope,wallet,connector,chainId,generation:0});
  if (identity.current.scope!==scope || identity.current.wallet!==wallet || identity.current.connector!==connector || identity.current.chainId!==chainId) {
    identity.current={scope,wallet,connector,chainId,generation:identity.current.generation+1};
  }
  const generation=identity.current.generation;
  const mounted=useRef(true);
  const seq=useRef(0), actionBusy=useRef(new Set<number>());
  const [busyState,setBusyState]=useState({generation:-1,busy:false});
  const busy=busyState.generation===generation && busyState.busy;
  const [view,setView]=useState<View>(()=>empty(scope));
  const scopedView=view.scope===scope ? view : empty(scope);
  const viewRef=useRef(scopedView);viewRef.current=scopedView;
  const isCurrent=useCallback(() => {
    return !!account && mounted.current && identity.current.generation===generation;
  },[account,generation]);
  const refresh=useCallback(async () => {
    if (!scope || !account || !client.enabled || actionBusy.current.has(generation) || !isCurrent()) return;
    const request=++seq.current;
    try {
      const result=await client.telegramStatus(account);
      if (!isCurrent() || seq.current!==request) return;
      if (result.linked) setView({scope,phase:'linked',username:result.username || null,url:'',notice:''});
      else if (viewRef.current.phase==='pending' && viewRef.current.url) setView(v=>v.scope===scope?{...v,phase:'pending'}:v);
      else setView(empty(scope,'unlinked'));
    } catch (error) {
      if (!isCurrent() || seq.current!==request) return;
      if (error instanceof TelegramStatusAuthorizationRequired || (error instanceof Error && error.name==='TelegramStatusAuthorizationRequired')) setView(empty(scope,'verify'));
      else setView({...empty(scope,'error'),notice:'Unable to check Telegram status. Try again.'});
    }
  },[scope,account,client,generation,isCurrent]);
  useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;++seq.current;};},[]);
  useEffect(()=>{
    if (!scope || !visible) return;
    if (!client.enabled) {setView({...empty(scope,'error'),notice:'Configure the backend to use Telegram alerts.'});return;}
    let alive=true;
    const update=()=>{if(alive && document.visibilityState!=='hidden') void refresh();};
    update();
    const timer=window.setInterval(update,scopedView.phase==='pending'?5000:30000);
    const onVisibility=()=>{if(document.visibilityState==='visible')update();};
    window.addEventListener('focus',update);document.addEventListener('visibilitychange',onVisibility);
    return ()=>{alive=false;window.clearInterval(timer);window.removeEventListener('focus',update);document.removeEventListener('visibilitychange',onVisibility);};
  },[scope,visible,client,refresh,scopedView.phase==='pending']);

  const act=useCallback(async (action:'link'|'unlink')=>{
    if (!account || !wallet || !scope || actionBusy.current.has(generation)) return;
    if (!walletClientMatches(wallet,account,chainId)) {setView({...empty(scope,'error'),notice:'Connect the selected wallet on Sepolia, then retry.'});return;}
    actionBusy.current.add(generation);setBusyState({generation,busy:true});++seq.current;
    try {
      await client.signIn(account,message=>wallet.signMessage({account,message}));
      if (!isCurrent()) return;
      if (action==='unlink') {
        await client.telegram('unlink',account);
        if (isCurrent()) {++seq.current;setView({...empty(scope,'unlinked'),notice:'Telegram disconnected.'});}
      } else {
        // Existing links are checked before generating a fresh one-time link.
        const status=await client.telegram('status',account);
        if (!isCurrent()) return;
        if (status.linked) {++seq.current;setView({scope,phase:'linked',username:status.username||null,url:'',notice:''});return;}
        const result=await client.telegram('link',account);
        if (!isCurrent()) return;
        if (!result.url || !safeTelegramLink(result.url)) throw new Error('The backend returned an invalid Telegram link. Please retry.');
        ++seq.current;setView({scope,phase:'pending',username:null,url:result.url,notice:'Open the private link and tap Start. The status updates automatically.'});
      }
    } catch (error) {
      if (isCurrent()) {++seq.current;setView({...empty(scope,'error'),notice:error instanceof Error?error.message:'Telegram setup failed.'});}
    } finally {
      actionBusy.current.delete(generation);
      if (isCurrent()) setBusyState(v=>v.generation===generation ? {generation,busy:false} : v);
    }
  },[account,wallet,scope,chainId,client,isCurrent,generation]);
  return { ...scopedView,busy,connect:()=>void act('link'),disconnect:()=>void act('unlink'),retry:()=>void refresh() };
}
