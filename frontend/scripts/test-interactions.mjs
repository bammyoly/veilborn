// DOM-level interaction tests: no wallet, network, real audio or chain transactions.
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import React,{useState,act} from 'react';
import {createRoot} from 'react-dom/client';
import {createServer} from 'vite';
const dom=new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>',{url:'https://veilborn.test'});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.navigator=dom.window.navigator;globalThis.localStorage=dom.window.localStorage;globalThis.KeyboardEvent=dom.window.KeyboardEvent;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
const server=await createServer({server:{middlewareMode:true},appType:'custom',logLevel:'error',optimizeDeps:{noDiscovery:true,include:[]}});
const root=createRoot(document.getElementById('root'));
try{
 const {FighterShelf,SquadSlots,useSquadSlots}=await server.ssrLoadModule('/src/components/SquadPicker.tsx');
 const {unpackFighter}=await server.ssrLoadModule('/src/contracts/index.ts');
 const fighters=[1,2,3,4].map((id)=>({id,owner:'0x0',burned:false,handle:`0x${'1'.repeat(64)}`,decrypted:unpackFighter(BigInt(id-1)|(1n<<3n)|(40n<<8n)|(42n<<24n)|(44n<<40n))}));
 function Harness(){const [ids,setIds]=useState([]);const draft=useSquadSlots(ids,setIds);const eligible=f=>f.id!==4;return React.createElement(React.Fragment,null,React.createElement('output',{'data-testid':'ids'},ids.join(',')),React.createElement(SquadSlots,{fighters,eligible,draft}),React.createElement(FighterShelf,{fighters,eligible,draft}));}
 await act(async()=>root.render(React.createElement(Harness)));
 const click=async(el)=>{assert.ok(el);await act(async()=>el.dispatchEvent(new window.MouseEvent('click',{bubbles:true})));};
 const slot=n=>document.querySelector(`[aria-label^="Slot ${n}:"]`);
 const card=n=>[...document.querySelectorAll('button[draggable]')].find(el=>el.getAttribute('aria-label')?.includes(`fighter ${n}`)||el.textContent.includes(`WARRIOR #${n}`));
 const ids=()=>document.querySelector('[data-testid="ids"]').textContent;
 assert.equal(document.querySelectorAll('button button').length,0,'selection cards have no nested buttons');
 assert.equal(card(4).disabled,true,'reserved fighter cannot be selected');
 await click(slot(3));await click(card(1));assert.match(slot(3).getAttribute('aria-label'),/Slot 3: Ronin-9/);assert.equal(ids(),'1');
 await click(card(2));assert.match(slot(1).getAttribute('aria-label'),/Slot 1: Ember/);assert.equal(ids(),'2,1');
 let payload={};const dragstart=new window.Event('dragstart',{bubbles:true,cancelable:true});Object.defineProperty(dragstart,'dataTransfer',{value:{setData:(type,val)=>payload[type]=val,effectAllowed:''}});
 await act(async()=>card(3).dispatchEvent(dragstart));
 const drop=new window.Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(drop,'dataTransfer',{value:{getData:type=>payload[type]||''}});
 await act(async()=>slot(2).parentElement.dispatchEvent(drop));assert.match(slot(2).getAttribute('aria-label'),/Goliath/);assert.equal(ids(),'2,3,1');
 await click(document.querySelector('[aria-label="Remove fighter 3 from slot 2"]'));assert.equal(ids(),'2,1');
 // Quest keeps the picker collapsed until requested and preserves its draft when hidden.
 const {OnchainQuests}=await server.ssrLoadModule('/src/components/OnchainQuests.tsx');
 const {sepoliaPublicClient}=await server.ssrLoadModule('/src/lib/zama.ts');
 const oldRead=sepoliaPublicClient.readContract,oldBlock=sepoliaPublicClient.getBlock;
 sepoliaPublicClient.readContract=async({functionName})=>functionName==='nextQuestLevel'?0:[0,0,0,[0n,0n,0n],`0x${'0'.repeat(64)}`,false,false];
 sepoliaPublicClient.getBlock=async()=>({timestamp:BigInt(Math.floor(Date.now()/1000))});
 const storeStub={squads:[],loaded:true,busy:false,error:'',load(){},save(){},remote:false};
 await act(async()=>{root.render(React.createElement(OnchainQuests,{account:`0x${'1'.repeat(40)}`,arena:`0x${'2'.repeat(40)}`,wallet:null,sdk:{},fighters,reservedIds:[],squads:storeStub,onLockedChange(){},onRefresh(){}}));await new Promise(resolve=>setTimeout(resolve,0));});
 let toggle=[...document.querySelectorAll('button')].find(b=>b.textContent==='Choose squad');assert.ok(toggle);assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(document.querySelector('[aria-label="Available fighters"]'),null);
 await click(toggle);assert.equal(toggle.getAttribute('aria-expanded'),'true');assert.ok(document.querySelector('[aria-label="Available fighters"]'));
 await click(card(1));await click(card(2));await click(card(3));assert.match(document.body.textContent,/#1 · #2 · #3/);
 await click(toggle);assert.equal(toggle.getAttribute('aria-expanded'),'false');assert.equal(document.querySelector('[aria-label="Available fighters"]'),null);assert.match(document.body.textContent,/#1 · #2 · #3/);
 await act(async()=>root.render(React.createElement('div')));sepoliaPublicClient.readContract=oldRead;sepoliaPublicClient.getBlock=oldBlock;
 // Full lobby scene stays present and disables controls while the wallet/network is pending.
 const {VsShowdownModal}=await server.ssrLoadModule('/src/components/VsShowdownModal.tsx');
 const showdown={mode:'challenge-lobby',lobbyId:7,opponentName:'secret',opponentDivisionTitle:'',opponentDivisionColor:'',opponentXp:0,opponentWins:0,fighterIds:[1,2,3],fighterHandles:['x','x','x'],boutTierTitle:'',winnerTotalXp:120,loserEngageXp:50};
 const props={open:true,onClose(){},showdown,playerHandle:'You',playerDivisionTitle:'Initiate',playerDivisionColor:'',playerXp:0,allFighters:fighters,selectedSquadIds:[1,2,3],onChangeSquadIds(){},onConfirmFight(){},onUnlockVeilSight(){},onGoToSummon(){},squads:{squads:[],loaded:true,busy:false,error:'',load(){},save(){},remote:false},busy:true,status:'Confirm in wallet'};
 await act(async()=>root.render(React.createElement(VsShowdownModal,props)));
 assert.match(document.body.textContent,/THE CHALLENGE REALM/);assert.match(document.body.textContent,/Confirm in wallet/);assert.match(document.body.textContent,/SEALED CHALLENGER/);assert.equal(document.querySelector('[aria-label="Close fighting realm"]').disabled,true);assert.equal([...document.querySelectorAll('button')].find(b=>b.textContent.includes('CLASH IN PROGRESS')).disabled,true);
 assert.doesNotMatch(document.body.textContent,/secret/,'opponent name not exposed by scene');
 await act(async()=>root.render(React.createElement(VsShowdownModal,{...props,busy:false,status:null})));
 let fightToggle=[...document.querySelectorAll('button')].find(b=>b.textContent==='Edit squad');assert.ok(fightToggle);assert.equal(fightToggle.getAttribute('aria-expanded'),'false');assert.equal(document.querySelector('[aria-label="Available fighters"]'),null);
 await click(fightToggle);assert.equal(fightToggle.getAttribute('aria-expanded'),'true');assert.ok(document.querySelector('[aria-label="Available fighters"]'));

 // Saved squad presets can be applied without removing manual selection.
 const {SquadSelect}=await server.ssrLoadModule('/src/components/SavedSquads.tsx');
 let applied=[];const store={squads:[{id:'a',name:'Alpha',fighterIds:[1,2,3]},{id:'b',name:'Locked',fighterIds:[1,2,4]}],loaded:true,busy:false,error:'',remote:false,load(){},save(){}};
 await act(async()=>root.render(React.createElement(SquadSelect,{store,fighters,unavailable:[4],onSelect:ids=>applied=ids})));
 const sel=document.querySelector('select');assert.equal(sel.options[2].disabled,true);sel.value='a';await act(async()=>sel.dispatchEvent(new window.Event('change',{bubbles:true})));assert.deepEqual(applied,[1,2,3]);
 const {api}=await server.ssrLoadModule('/src/lib/api.ts');const address='0x0000000000000000000000000000000000000011',arena='0x0000000000000000000000000000000000000022';
 let list=await api.getSquads(address,arena);assert.equal(list.version,0);list=await api.saveSquads(address,arena,{version:0,squads:store.squads});assert.equal(list.version,1);assert.equal((await api.getSquads(address,arena)).squads.length,2);assert.equal((await api.getSquads(address,'0x0000000000000000000000000000000000000023')).squads.length,0);await assert.rejects(()=>api.saveSquads(address,arena,{version:0,squads:[]}));
 // Entrance offers a skip and a different background for each navigation target.
 const {RealmEntrance}=await server.ssrLoadModule('/src/components/RealmEntrance.tsx');let skipped=false;
 await act(async()=>root.render(React.createElement(RealmEntrance,{realm:'forge',onDone:()=>skipped=true})));assert.match(document.body.textContent,/TWIN FORGE/);assert.match(document.querySelector('.realm-entrance-art').style.backgroundImage,/quest-ember-wastes/);await click([...document.querySelectorAll('button')].find(b=>b.textContent==='Skip'));assert.equal(skipped,true);
 // Cinematics are muted, skippable, dismiss on playback failure, and respect reduced motion.
 const {CinematicScene}=await server.ssrLoadModule('/src/components/CinematicScene.tsx');
 const clips={'fight':'into-the-realm.mp4','victory':'fightvictory.mp4','defeat':'fightdefeat.mp4','summon-start':'summonstart.mp4','summon-end':'summonend.mp4'};
 for(const [kind,file] of Object.entries(clips)){let completed=0;await act(async()=>root.render(React.createElement(CinematicScene,{kind,onDone:()=>completed++,status:'Waiting for wallet'})));const video=document.querySelector('video');assert.ok(video);assert.match(video.getAttribute('src'),new RegExp(file.replaceAll('.','\\.')));assert.equal(video.muted,true);assert.equal(video.hasAttribute('playsinline'),true);assert.match(document.body.textContent,/Waiting for wallet/);if(kind==='victory'||kind==='defeat')assert.match(document.body.textContent,/submit the proof to verify on-chain/);await click([...document.querySelectorAll('button')].find(b=>b.textContent==='Skip scene'));assert.equal(completed,1);}
 let failed=0;await act(async()=>root.render(React.createElement(CinematicScene,{kind:'fight',onDone:()=>failed++})));await act(async()=>document.querySelector('video').dispatchEvent(new window.Event('error')));assert.equal(failed,1);
 await act(async()=>root.render(React.createElement('div')));window.matchMedia=()=>({matches:true,addEventListener(){},removeEventListener(){}});let reduced=0;await act(async()=>root.render(React.createElement(CinematicScene,{kind:'fight',onDone:()=>reduced++})));assert.equal(reduced,1);assert.equal(document.querySelector('video'),null);window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
 // Sound stays off until explicitly enabled; preference persists; mute suspends audio.
 let resumes=0,suspends=0;
 class FakeAudio {state='suspended';currentTime=0;destination={};createGain(){return {gain:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}}createOscillator(){return {frequency:{setValueAtTime(){}},connect(){},start(){},stop(){}}}resume(){this.state='running';resumes++;return Promise.resolve()}suspend(){this.state='suspended';suspends++;return Promise.resolve()}}
 globalThis.AudioContext=FakeAudio;
 let musicPlays=0,musicPauses=0,musicElement;
 globalThis.Audio=class {constructor(src){this.src=src;this.paused=true;this.loop=false;this.volume=1;musicElement=this;} play(){musicPlays++;this.paused=false;return Promise.resolve();} pause(){musicPauses++;this.paused=true;}};
 const {useGameSound}=await server.ssrLoadModule('/src/lib/sound.ts');
 function AudioHarness(){const sound=useGameSound();return React.createElement('button',{onClick:sound.toggle},sound.enabled?'ON':'OFF');}
 await act(async()=>root.render(React.createElement(AudioHarness)));assert.equal(document.querySelector('button').textContent,'OFF');assert.equal(resumes,0);
 await click(document.querySelector('button'));assert.equal(localStorage.getItem('veilborn-sound-enabled-v1'),'on');assert.ok(resumes>0);assert.equal(musicPlays,1);assert.equal(musicElement.src,'/audio/music.mp3');assert.equal(musicElement.loop,true);assert.equal(musicElement.volume,0.3);
 await click(document.querySelector('button'));assert.equal(localStorage.getItem('veilborn-sound-enabled-v1'),'off');assert.ok(suspends>0);assert.equal(musicElement.paused,true);assert.ok(musicPauses>0);
 console.log('Squad drag/drop, presets, local persistence, privacy, skippable entrance, wallet scene and audio tests passed.');
}finally{await act(async()=>root.unmount());await server.close();dom.window.close();}
