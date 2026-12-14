'use strict';
const crypto = require('node:crypto');
const { JsonRpcProvider, Contract, Interface } = require('ethers');

const lobbyMessage = (lobbyId,battleId) => `Your VEILBORN lobby #${lobbyId} was challenged. Fight #${battleId} was created. Its funding and outcome remain unverified until the result proof is confirmed.`;

const lobbyOpenedMessage = (lobbyId, host) => `A player opened VEILBORN lobby #${lobbyId} on Sepolia (${host.slice(0,6)}…${host.slice(-4)}). Open the Veil Lobby to check whether it is still available. Fighter details remain sealed in the interface.`;

// Broadcasts start at a separate activation cursor, not the older challenge cursor.
// Upserts are per event and linked address so an interrupted scan can retry safely.
async function enqueueLobbyOpened(log, parsed, Link, Job) {
  if (parsed.name !== 'LobbyEntered' || parsed.args.isChampionBot) return 0;
  const host = parsed.args.host.toLowerCase();
  const text = lobbyOpenedMessage(parsed.args.lobbyId, host);
  let batch = [], count = 0;
  const flush = async () => { if (!batch.length) return; await Job.bulkWrite(batch, {ordered:false}); batch = []; };
  const links = Link.find({}, {address:1}).lean().cursor();
  for await (const link of links) {
    const address = typeof link.address === 'string' ? link.address.toLowerCase() : '';
    if (!/^0x[a-f0-9]{40}$/.test(address)) continue;
    const key = `opened:${log.transactionHash.toLowerCase()}:${log.index}:${address}`;
    batch.push({updateOne:{filter:{key},update:{$setOnInsert:{key,address,text}},upsert:true}});
    count++;
    if (batch.length >= 100) await flush();
  }
  await flush();
  return count;
}

async function ensureOpenedCursor(Cursor, arena, safe) {
  const key = `${arena.toLowerCase()}:11155111:lobby-opened-v1`;
  let cursor = await Cursor.findOne({key}).lean();
  if (!cursor) {
    // Only newly confirmed events after first activation are broadcast.
    await Cursor.updateOne({key}, {$setOnInsert:{key, block:safe}}, {upsert:true});
    cursor = await Cursor.findOne({key}).lean();
  }
  return {key, block:cursor.block};
}
async function scanOpenedLobbies({provider, iface, arena, safe, cursor, Cursor, Link, Job}) {
  let block = cursor.block;
  while (block < safe) {
    const to = Math.min(block + 1000, safe);
    const logs = await provider.getLogs({address:arena,fromBlock:block+1,toBlock:to,topics:[iface.getEvent('LobbyEntered').topicHash]});
    for (const log of logs) await enqueueLobbyOpened(log, iface.parseLog(log), Link, Job);
    // Advance only after all corresponding jobs were persisted.
    await Cursor.updateOne({key:cursor.key}, {$set:{block:to}});
    block = to;
  }
}

// One worker only. Requires MongoDB for persistent linking, cursor and queued notifications.
function createTelegram({ app, auth, mongoose, token, username, webhookSecret, rpcUrl, arena, startBlock }) {
  if (!token || !/^[A-Za-z0-9_]{5,32}$/.test(username || '') || !webhookSecret || !rpcUrl || !/^0x[a-fA-F0-9]{40}$/.test(arena || '')) throw new Error('Incomplete Telegram configuration');
  const pendingSchema = new mongoose.Schema({ code: {type:String,unique:true}, address:String, expiresAt:{type:Date,index:{expires:0}} });
  const linkSchema = new mongoose.Schema({ address:{type:String,unique:true}, chatId:String, telegramUsername:String });
  const cursorSchema = new mongoose.Schema({ key:{type:String,unique:true}, block:Number });
  const jobSchema = new mongoose.Schema({ key:{type:String,unique:true}, address:String, text:String, state:{type:String,default:'pending'}, attempts:{type:Number,default:0}, nextAt:{type:Date,default:Date.now} });
  const Pending = mongoose.model('TelegramPending',pendingSchema), Link = mongoose.model('TelegramLink',linkSchema), Cursor = mongoose.model('TelegramCursor',cursorSchema), Job = mongoose.model('TelegramJob',jobSchema);
  const provider = new JsonRpcProvider(rpcUrl, 11155111, { staticNetwork:true });
  const abi = ['event LobbyEntered(uint256 indexed lobbyId,address indexed host,bool isChampionBot)','event LobbyFightResolved(uint256 indexed lobbyId,uint256 indexed battleId,address indexed challenger,address host,uint8 fightTier,uint32 engagementXpAwarded,bytes32 resultHandle)','event BattleVerified(uint256 indexed battleId,address indexed winner,uint8 resultMask,uint32 victoryBonusXp)','function battles(uint256) view returns (address attacker,address defender,uint40 timestamp,uint8 fightTier,bool isLobbyFight,bool settledOnLeaderboard,uint8 revealedMask,bytes32 encryptedMask)'];
  const iface=new Interface(abi), contract=new Contract(arena,abi,provider);
  app.post('/api/telegram/link',auth.authenticate,async(req,res)=>{
    try { const code=crypto.randomBytes(24).toString('base64url'); await Pending.deleteMany({address:req.walletAddress}); await Pending.create({code,address:req.walletAddress,expiresAt:new Date(Date.now()+10*60*1000)}); res.set('Cache-Control','no-store'); res.json({url:`https://t.me/${username}?start=${code}`,expiresIn:600,statusToken:auth.issueTelegramStatusToken(req.walletAddress)}); }
    catch { res.status(500).json({error:'Unable to create Telegram link'}); }
  });
  async function readTelegramStatus(req,res,issueToken) {
    try {
      const link = await Link.findOne({address:req.walletAddress}, {telegramUsername:1}).lean();
      res.set('Cache-Control','no-store');
      const result = {linked:!!link, username:link?.telegramUsername || null};
      if (issueToken) result.statusToken=auth.issueTelegramStatusToken(req.walletAddress);
      res.json(result);
    } catch {res.status(500).json({error:'Unable to check Telegram status'});}
  }
  app.get('/api/telegram/status',auth.authenticate,(req,res)=>readTelegramStatus(req,res,true));
  app.get('/api/telegram/status-read',auth.authenticateTelegramStatus,(req,res)=>readTelegramStatus(req,res,false));
  app.post('/api/telegram/unlink',auth.authenticate,async(req,res)=>{ try { await Link.deleteOne({address:req.walletAddress}); await Pending.deleteMany({address:req.walletAddress}); res.json({ok:true}); } catch {res.status(500).json({error:'Unable to unlink Telegram'});} });
  app.post('/api/telegram/webhook',async(req,res)=>{
    const supplied=Buffer.from(req.get('x-telegram-bot-api-secret-token')||''), expected=Buffer.from(webhookSecret);
    if (supplied.length!==expected.length || !crypto.timingSafeEqual(supplied,expected)) return res.sendStatus(403);
    try {
      const msg=req.body?.message;
      // Never respond with account-link details in a group chat.
      if (msg?.chat?.type !== 'private' || !Number.isSafeInteger(msg.chat.id) || typeof msg.text !== 'string') return res.sendStatus(200);
      const start = /^\/start(?:@[A-Za-z0-9_]+)?(?:\s+(.+))?$/.exec(msg.text.trim());
      if (!start) return res.sendStatus(200);
      const code = start[1] && /^[A-Za-z0-9_-]{32}$/.test(start[1]) ? start[1] : null;
      if (!code) return res.json({method:'sendMessage',chat_id:msg.chat.id,text:'To link your wallet, return to VEILBORN, select Connect Telegram and open the new private link. If you already linked, return to the game to see your status.'});
      const pending=await Pending.findOneAndDelete({code,expiresAt:{$gt:new Date()}}).lean();
      if (!pending) return res.json({method:'sendMessage',chat_id:msg.chat.id,text:'This link may have expired or already been used. Return to VEILBORN; if it is not connected, request a new Connect Telegram link.'});
      const telegramUsername = typeof msg.from?.username === 'string' && /^[A-Za-z0-9_]{5,32}$/.test(msg.from.username) ? msg.from.username : null;
      const update = telegramUsername ? {$set:{chatId:String(msg.chat.id),telegramUsername}} : {$set:{chatId:String(msg.chat.id)},$unset:{telegramUsername:1}};
      await Link.findOneAndUpdate({address:pending.address},update,{upsert:true});
      // Telegram executes this Bot API method from the webhook response. The
      // private code and wallet address are never echoed into the message.
      return res.json({method:'sendMessage',chat_id:msg.chat.id,text:'Your wallet is connected to VEILBORN Telegram alerts. Return to the game; your connection status will update automatically.'});
    } catch {res.sendStatus(500);}
  });
  async function enqueue(log) {
    const parsed=iface.parseLog(log); let host, text;
    if(parsed.name==='LobbyFightResolved') {host=parsed.args.host.toLowerCase(); text=lobbyMessage(parsed.args.lobbyId,parsed.args.battleId);}
    else if(parsed.name==='BattleVerified') {const b=await contract.battles(parsed.args.battleId);if(!b.isLobbyFight)return;host=b.defender.toLowerCase();const won=parsed.args.winner.toLowerCase()===host;text=`Your VEILBORN lobby battle #${parsed.args.battleId} has a verified result: ${won?'VICTORY':'DEFEAT'}.`;}
    else return;
    if(!(await Link.exists({address:host})))return;
    const key=`${log.transactionHash}:${log.index}`;
    await Job.updateOne({key},{$setOnInsert:{key,address:host,text}},{upsert:true});
  }
  async function tick() {
    const chainId=await provider.send('eth_chainId', []); if(BigInt(chainId)!==11155111n)throw Error('Wrong RPC network');
    const safe=await provider.getBlockNumber()-6; if(safe<0)return;
    const cursorKey=`${arena.toLowerCase()}:11155111`;
    let cursor=await Cursor.findOne({key:cursorKey}).lean();
    if(!cursor){const initial=startBlock ? Math.max(0,Number(startBlock)-1) : safe; await Cursor.updateOne({key:cursorKey},{$setOnInsert:{key:cursorKey,block:initial}},{upsert:true});cursor=await Cursor.findOne({key:cursorKey}).lean();}
    // The new-lobby feed begins at activation (including later confirmations),
    // independently of historical challenge backfill; never blast old lobbies.
    const openedCursor=await ensureOpenedCursor(Cursor,arena,safe);
    let block=cursor.block;
    while(block<safe){const to=Math.min(block+1000,safe);const logs=await provider.getLogs({address:arena,fromBlock:block+1,toBlock:to,topics:[[iface.getEvent('LobbyFightResolved').topicHash,iface.getEvent('BattleVerified').topicHash]]});for(const log of logs)await enqueue(log);await Cursor.updateOne({key:cursorKey},{$set:{block:to}});block=to;}
    await scanOpenedLobbies({provider,iface,arena,safe,cursor:openedCursor,Cursor,Link,Job});
    const jobs=await Job.find({state:'pending',nextAt:{$lte:new Date()}}).sort({nextAt:1}).limit(20).lean();
    for(const job of jobs){const link=await Link.findOne({address:job.address}).lean();if(!link){await Job.updateOne({_id:job._id},{$set:{state:'cancelled'}});continue;}
      try {const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({chat_id:link.chatId,text:job.text})});if(!r.ok)throw Error(`Telegram HTTP ${r.status}`);await Job.updateOne({_id:job._id},{$set:{state:'sent'}});}
      catch {await Job.updateOne({_id:job._id},{$inc:{attempts:1},$set:{nextAt:new Date(Date.now()+60000)}});}
    }
  }
  let running=false;
  const timer=setInterval(async()=>{if(running)return;running=true;try{await tick();}catch(err){console.error('[telegram watcher]',err.message);}finally{running=false;}},15000);timer.unref();
}
module.exports={createTelegram,lobbyMessage,lobbyOpenedMessage,enqueueLobbyOpened,ensureOpenedCursor,scanOpenedLobbies};
