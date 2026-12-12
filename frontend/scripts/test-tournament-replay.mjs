import assert from 'node:assert/strict';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {createServer} from 'vite';
const server=await createServer({server:{middlewareMode:true},appType:'custom',logLevel:'error'});
try{
 const {FightReplay}=await server.ssrLoadModule('/src/components/FightReplay.tsx');
 const html=renderToStaticMarkup(React.createElement(FightReplay,{lanes:[true,false,true],battleId:42}));
 assert.match(html,/battle #42/);assert.equal((html.match(/VEILED/g)||[]).length,3);assert.doesNotMatch(html,/LANE WON|LANE LOST/);assert.match(html,/not a reconstruction of hidden stats or damage/);
 const {Tournament}=await server.ssrLoadModule('/src/components/Tournament.tsx');
 const view=renderToStaticMarkup(React.createElement(Tournament,{account:'0x0000000000000000000000000000000000000001',wallet:null,fighters:[],squad:[],unavailable:[],onChallengeLobby:()=>{}}));
 assert.match(view,/not deployed on the current arena/);assert.match(view,/addresses|Addresses/);assert.match(view,/forced timeouts/);
 const {PrizeTournaments}=await server.ssrLoadModule('/src/components/PrizeTournaments.tsx');
 const prizeView=renderToStaticMarkup(React.createElement(PrizeTournaments,{shard:'0x0000000000000000000000000000000000000002',account:'0x0000000000000000000000000000000000000001',wallet:null,sdk:{},fighters:[],squad:[],unavailable:[],onChallengeLobby:()=>{},onBarracks:()=>{}}));
 assert.match(prizeView,/VEIL TOURNAMENTS/);assert.match(prizeView,/not yet deployed/);assert.match(prizeView,/100 cSHARD stake/);assert.match(prizeView,/48 hours/);assert.match(prizeView,/Addresses, prize amounts and revealed fighter IDs are public/);
 console.log('Tournament availability and privacy, and sealed replay render tests passed.');
}finally{await server.close();}
