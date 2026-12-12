const { spawn } = require('node:child_process');
const { Wallet } = require('ethers');
const assert = require('node:assert/strict');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'veil-auth-'));
  fs.mkdirSync(path.join(dir,'src')); for (const name of ['server.js','auth.js']) fs.copyFileSync(path.join(__dirname,'src',name),path.join(dir,'src',name));
  fs.symlinkSync(path.join(__dirname,'node_modules'),path.join(dir,'node_modules'));
  const port=19985, origin='http://localhost:5173';
  const server=spawn(process.execPath,[path.join(dir,'src/server.js')],{env:{...process.env,PORT:String(port),CORS_ORIGINS:origin,MONGODB_URI:'',NODE_ENV:'test'}});
  const post=(path, body, token) => fetch(`http://localhost:${port}${path}`,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body)});
  try {
    for(let i=0;i<50;i++){try{await fetch(`http://localhost:${port}/api/health`);break}catch{await new Promise(r=>setTimeout(r,100))}}
    const wallet=Wallet.createRandom(), attacker=Wallet.createRandom();
    let r=await post('/api/users',{address:wallet.address,username:'SecurePlayer'});assert.equal(r.status,401);
    r=await post('/api/auth/challenge',{address:wallet.address}); assert.equal(r.status,200);const c=await r.json();
    r=await post('/api/auth/verify',{nonce:c.nonce,signature:await attacker.signMessage(c.message)});assert.equal(r.status,401);
    r=await post('/api/auth/verify',{nonce:c.nonce,signature:await wallet.signMessage(c.message)});assert.equal(r.status,200);const session=await r.json();
    r=await post('/api/auth/verify',{nonce:c.nonce,signature:await wallet.signMessage(c.message)});assert.equal(r.status,401);
    r=await post('/api/users',{address:attacker.address,username:'SecurePlayer'},session.token);assert.equal(r.status,403);
    r=await post('/api/users',{address:wallet.address,username:'SecurePlayer'},session.token);assert.equal(r.status,200);
    r=await post('/api/fights',{playerA:wallet.address,playerB:attacker.address},session.token);assert.equal(r.status,410);
    const arena='0x0000000000000000000000000000000000001234',arena2='0x0000000000000000000000000000000000001235';
    const request=(url,method,token,body)=>fetch(`http://localhost:${port}${url}`,{method,headers:{'Content-Type':'application/json',Origin:origin,...(token?{Authorization:`Bearer ${token}`}:{})},...(body?{body:JSON.stringify(body)}:{})});
    r=await request(`/api/squads/${arena}`,'GET');assert.equal(r.status,401);
    r=await request(`/api/squads/${arena}`,'GET',session.token);assert.deepEqual(await r.json(),{version:0,squads:[]});
    let squads=[{id:'a',name:'Strike',fighterIds:[1,2,3]},{id:'b',name:'Quest',fighterIds:[1,4,5]}];
    r=await request(`/api/squads/${arena}`,'PUT',session.token,{version:0,squads});assert.equal(r.status,200);assert.equal((await r.json()).version,1);
    r=await request(`/api/squads/${arena}`,'PUT',session.token,{version:0,squads});assert.equal(r.status,409);
    r=await request(`/api/squads/${arena}`,'PUT',session.token,{version:1,squads:[{id:'x',name:'Bad',fighterIds:[1,1,2]}]});assert.equal(r.status,400);
    r=await request(`/api/squads/${arena2}`,'GET',session.token);assert.equal((await r.json()).squads.length,0);
    const ch=await (await post('/api/auth/challenge',{address:attacker.address})).json();const other=await (await post('/api/auth/verify',{nonce:ch.nonce,signature:await attacker.signMessage(ch.message)})).json();
    r=await request(`/api/squads/${arena}`,'GET',other.token);assert.equal((await r.json()).squads.length,0);
    r=await request(`/api/squads/${arena}`,'GET',session.token);assert.deepEqual((await r.json()).squads,squads);
    console.log('Wallet auth and saved squads: privacy, shared fighters, arena scope, validation and conflict checks passed.');
  } finally { server.kill(); fs.rmSync(dir,{recursive:true,force:true}); }
})().catch(e=>{console.error(e);process.exitCode=1});
