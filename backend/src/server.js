/**
 * VEILBORN Confidential Arena — Backend API
 * Express + MongoDB (Atlas free tier) with a JSON-file fallback for local dev.
 *
 * Stores: usernames (keyed by wallet address), XP/win/loss stats,
 * leaderboard, and fight history. All fight settlement stays onchain
 * (Sepolia FHE contracts) — this backend is for identity & social data only.
 */

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
// Load backend/.env regardless of the directory from which Node is launched.
// Existing process environment variables take precedence (important for hosting).
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const { createWalletAuth } = require("./auth");

const PORT = process.env.PORT || 10000;
const MONGODB_URI = process.env.MONGODB_URI || "";
const CORS_ORIGINS = (process.env.CORS_ORIGINS || "http://localhost:5173")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const auth = createWalletAuth({ origins: CORS_ORIGINS, secret: process.env.AUTH_SECRET, production: process.env.NODE_ENV === "production" });
const app = express();
app.use(cors({ origin: CORS_ORIGINS.length ? CORS_ORIGINS : true }));
app.use(express.json());

// ---------------------------------------------------------------------------
// Storage layer: MongoDB when MONGODB_URI is set, else JSON file fallback
// ---------------------------------------------------------------------------
const DATA_DIR = path.join(__dirname, "..", "data");
const DB_FILE = path.join(DATA_DIR, "veilborn-db.json");

let db = { users: {}, fights: [] };
let useMongo = false;
let UserModel = null;
let FightModel = null;
let SquadModel = null;

function loadJsonDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      db = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    }
  } catch (err) {
    console.error("[veilborn] JSON DB load failed:", err.message);
  }
}

function saveJsonDb() {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  } catch (err) {
    console.error("[veilborn] JSON DB save failed:", err.message);
    throw err;
  }
}

async function initMongo() {
  if (!MONGODB_URI) {
    console.log("[veilborn] No MONGODB_URI set — using local JSON file store (dev mode).");
    loadJsonDb();
    return;
  }
  try {
    const mongoose = require("mongoose");
    await mongoose.connect(MONGODB_URI);
    const userSchema = new mongoose.Schema(
      {
        address: { type: String, required: true, unique: true, lowercase: true, index: true },
        username: { type: String, required: true, unique: true, index: true },
        xp: { type: Number, default: 0 },
        wins: { type: Number, default: 0 },
        losses: { type: Number, default: 0 },
      },
      { timestamps: true },
    );
    const fightSchema = new mongoose.Schema(
      {
        playerA: { type: String, required: true, lowercase: true, index: true },
        playerB: { type: String, required: true, lowercase: true },
        mode: { type: String, enum: ["lobby", "raid"], default: "lobby" },
        winner: { type: String, default: null },
        laneResults: { type: [Boolean], default: [] },
        battleId: { type: Number, default: 0 },
      },
      { timestamps: true },
    );
    const challengeSchema = new mongoose.Schema({ nonce: { type: String, unique: true, index: true }, address: String, origin: String, message: String, expires: Number, expiresAt: { type: Date, index: { expires: 0 } } });
    auth.setModel(mongoose.model("AuthChallenge", challengeSchema));
    UserModel = mongoose.model("User", userSchema);
    FightModel = mongoose.model("Fight", fightSchema);
    const squadSchema = new mongoose.Schema({
      key: {type:String, required:true, unique:true, index:true}, address:{type:String,required:true}, arena:{type:String,required:true},
      version:{type:Number,default:0}, squads:{type:[{id:String,name:String,fighterIds:[Number],_id:false}],default:[]},
    }, {timestamps:true});
    SquadModel = mongoose.model("SavedSquads", squadSchema);
    useMongo = true;
    console.log("[veilborn] Connected to MongoDB Atlas.");
  } catch (err) {
    console.error("[veilborn] MongoDB connection failed; refusing to start rather than silently losing data:", err.message);
    throw err;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const isValidUsername = (name) => /^[a-zA-Z0-9_]{3,24}$/.test(String(name || "").trim());
const isValidAddress = (addr) => /^0x[a-fA-F0-9]{40}$/.test(String(addr || "").trim());

function publicUser(u) {
  if (!u) return null;
  return {
    address: u.address,
    username: u.username,
    xp: u.xp || 0,
    wins: u.wins || 0,
    losses: u.losses || 0,
    createdAt: u.createdAt || null,
    updatedAt: u.updatedAt || null,
  };
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------
app.get("/api/health", (req, res) => {
  res.json({ ok: true, storage: useMongo ? "mongodb" : "json", ts: new Date().toISOString() });
});

// Per-process rate limit (use a shared proxy/Redis limiter for multiple instances).
const authAttempts = new Map();
function limitAuth(req, res, next) {
  const now = Date.now();
  for (const [key, value] of authAttempts) if (value.until <= now) authAttempts.delete(key);
  const ip = req.ip;
  const state = authAttempts.get(ip) || {count: 0, until: now + 60_000};
  if (++state.count > 30) return res.status(429).json({error: "Too many authentication attempts; retry later"});
  authAttempts.set(ip, state); next();
}
// Wallet signatures bind sessions to a specific frontend origin; never sign a transaction.
app.post("/api/auth/challenge", limitAuth, auth.challenge);
app.post("/api/auth/verify", limitAuth, auth.verify);

// Saved squads are private to the wallet session, scoped to this arena deployment.
// They contain only names and IDs, not decrypted fighter stats. Ownership is
// checked by the client and enforced by the arena when a fight/quest starts.
app.get("/api/squads/:arena", auth.authenticate, async (req,res) => {
  const arena=String(req.params.arena).toLowerCase();
  if (!isValidAddress(arena)) return res.status(400).json({error:"Invalid arena"});
  try {
    const key=`${req.walletAddress}:${arena}`;
    const record=useMongo?await SquadModel.findOne({key}).lean():db.squads?.[key];
    res.set('Cache-Control','no-store');return res.json({version:record?.version||0,squads:record?.squads||[]});
  } catch { return res.status(500).json({error:"Could not load squads"}); }
});
app.put("/api/squads/:arena", auth.authenticate, async (req,res) => {
  const arena=String(req.params.arena).toLowerCase();const {version,squads}=req.body||{};
  if (!isValidAddress(arena)||!Number.isSafeInteger(version)||version<0||!Array.isArray(squads)||squads.length>20) return res.status(400).json({error:"Invalid squad request"});
  const ids=new Set();const clean=[];
  for (const squad of squads) {
    if (!squad||typeof squad.id!=='string'||!/^[a-zA-Z0-9_-]{1,64}$/.test(squad.id)||ids.has(squad.id)||typeof squad.name!=='string'||squad.name.trim().length<1||squad.name.trim().length>32||!Array.isArray(squad.fighterIds)||squad.fighterIds.length!==3||squad.fighterIds.some(id=>!Number.isSafeInteger(id)||id<=0)||new Set(squad.fighterIds).size!==3) return res.status(400).json({error:"Each squad needs a name and three distinct fighter IDs"});
    ids.add(squad.id);clean.push({id:squad.id,name:squad.name.trim(),fighterIds:squad.fighterIds});
  }
  const key=`${req.walletAddress}:${arena}`;
  try {
    if(useMongo){
      if(version===0){try{await SquadModel.create({key,address:req.walletAddress,arena,version:1,squads:clean});}catch(e){if(e.code===11000)return res.status(409).json({error:"Squads changed elsewhere. Refresh before saving."});throw e;}}
      else {const updated=await SquadModel.findOneAndUpdate({key,version},{$set:{squads:clean},$inc:{version:1}},{new:true}).lean();if(!updated)return res.status(409).json({error:"Squads changed elsewhere. Refresh before saving."});}
    }else{db.squads ||= {};const record=db.squads[key];if((record?.version||0)!==version)return res.status(409).json({error:"Squads changed elsewhere. Refresh before saving."});db.squads[key]={version:version+1,squads:clean};try{saveJsonDb();}catch(e){if(record)db.squads[key]=record;else delete db.squads[key];throw e;}}
    res.set('Cache-Control','no-store');return res.json({version:version+1,squads:clean});
  } catch { return res.status(500).json({error:"Could not save squads"}); }
});

// Public tournament discovery is an on-chain read-through, not an authority over escrow.
// Allow-list the V2 contract to avoid turning the backend into an arbitrary RPC proxy.
app.get('/api/tournaments/:contract', async (req,res) => {
  const contract=String(req.params.contract||'').toLowerCase();
  const configured=String(process.env.TOURNAMENT_V2_ADDRESS||'').toLowerCase();
  if(!isValidAddress(contract)||!isValidAddress(configured)||contract!==configured)return res.status(404).json({error:'Tournament index not configured for this contract'});
  const before=String(req.query.before||'');
  if(before&&!/^[1-9][0-9]{0,30}$/.test(before))return res.status(400).json({error:'Invalid cursor'});
  try {
    const {JsonRpcProvider,Contract}=require('ethers');
    const provider=new JsonRpcProvider(process.env.SEPOLIA_RPC_URL||'https://ethereum-sepolia-rpc.publicnode.com');
    if((await provider.getNetwork()).chainId!==11155111n)throw Error('RPC is not Sepolia');
    const t=new Contract(contract,['function nextTournamentId() view returns(uint256)','function getTournament(uint256) view returns(address host,uint64 prize,uint40 deadline,uint8 count,uint8 capacity,uint8 status,string name,address[8] entrants,address[7] winners,uint256[7] battleIds,address recipient,bytes32 proofHandle)'],provider);
    const next=await t.nextTournamentId();let end=before?BigInt(before):next;if(end>next)end=next;
    const ids=[];for(let i=end-1n;i>0n&&ids.length<20;i--)ids.push(i);
    const rows=await Promise.all(ids.map(async id=>{const b=await t.getTournament(id);return {id:id.toString(),host:b.host,prize:b.prize.toString(),deadline:Number(b.deadline),count:Number(b.count),capacity:Number(b.capacity),status:Number(b.status),name:b.name,recipient:b.recipient};}));
    res.set('Cache-Control','no-store');return res.json({events:rows,nextBefore:ids.length&&ids[ids.length-1]>1n?ids[ids.length-1].toString():null});
  }catch(err){console.error('[veilborn] tournament index:',err.message);return res.status(503).json({error:'Tournament index unavailable'});}
});

// GET /api/users — all users (for lobby username display)
app.get("/api/users", async (req, res) => {
  try {
    if (useMongo) {
      const users = await UserModel.find().lean();
      return res.json(users.map(publicUser));
    }
    return res.json(Object.values(db.users).map(publicUser));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/users/username/:username — availability check
app.get("/api/users/username/:username", async (req, res) => {
  const name = req.params.username.trim().toLowerCase();
  if (!isValidUsername(name)) return res.status(400).json({ error: "Invalid username" });
  try {
    if (useMongo) {
      const found = await UserModel.findOne({ username: { $regex: new RegExp(`^${name}$`, "i") } }).lean();
      if (found) return res.status(409).json({ error: "Username taken", user: publicUser(found) });
      return res.status(404).json({ error: "Username available" });
    }
    const found = Object.values(db.users).find(
      (u) => u.username.toLowerCase() === name,
    );
    if (found) return res.status(409).json({ error: "Username taken", user: publicUser(found) });
    return res.status(404).json({ error: "Username available" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/users/:address — single user
app.get("/api/users/:address", async (req, res) => {
  const addr = req.params.address.toLowerCase();
  try {
    if (useMongo) {
      const user = await UserModel.findOne({ address: addr }).lean();
      if (!user) return res.status(404).json({ error: "User not found" });
      return res.json(publicUser(user));
    }
    const user = db.users[addr];
    if (!user) return res.status(404).json({ error: "User not found" });
    return res.json(publicUser(user));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/users — create or update username
app.post("/api/users", auth.authenticate, async (req, res) => {
  const { address, username } = req.body || {};
  if (!isValidAddress(address)) return res.status(400).json({ error: "Invalid wallet address" });
  if (!isValidUsername(username)) {
    return res.status(400).json({ error: "Username must be 3-24 chars: letters, numbers, underscore" });
  }
  const addr = address.toLowerCase();
  if (addr !== req.walletAddress) return res.status(403).json({ error: "Wallet does not match signed-in user" });
  const clean = username.trim();
  try {
    if (useMongo) {
      const clash = await UserModel.findOne({
        username: { $regex: new RegExp(`^${clean}$`, "i") },
        address: { $ne: addr },
      }).lean();
      if (clash) return res.status(409).json({ error: "Username already taken" });
      const user = await UserModel.findOneAndUpdate(
        { address: addr },
        { $set: { username: clean } },
        { upsert: true, new: true, setDefaultsOnInsert: true },
      ).lean();
      return res.json(publicUser(user));
    }
    const clash = Object.values(db.users).find(
      (u) => u.address !== addr && u.username.toLowerCase() === clean.toLowerCase(),
    );
    if (clash) return res.status(409).json({ error: "Username already taken" });
    const now = new Date().toISOString();
    const existing = db.users[addr];
    db.users[addr] = {
      address: addr,
      username: clean,
      xp: existing?.xp || 0,
      wins: existing?.wins || 0,
      losses: existing?.losses || 0,
      createdAt: existing?.createdAt || now,
      updatedAt: now,
    };
    saveJsonDb();
    return res.json(publicUser(db.users[addr]));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/leaderboard — XP-ranked
app.get("/api/leaderboard", async (req, res) => {
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  try {
    if (useMongo) {
      const users = await UserModel.find().sort({ xp: -1, wins: -1 }).limit(limit).lean();
      return res.json(users.map(publicUser));
    }
    const users = Object.values(db.users)
      .sort((a, b) => b.xp - a.xp || b.wins - a.wins)
      .slice(0, limit)
      .map(publicUser);
    return res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/fights — record a settled fight + update stats
// Client-submitted results cannot establish a trustworthy on-chain fight.
app.post("/api/fights", auth.authenticate, async (req, res) => {
  return res.status(410).json({ error: "Unverified fight submissions disabled; on-chain indexing required" });
});
// GET /api/users/:address/fights — fight history
app.get("/api/users/:address/fights", async (req, res) => {
  const addr = req.params.address.toLowerCase();
  try {
    if (useMongo) {
      const fights = await FightModel.find({
        $or: [{ playerA: addr }, { playerB: addr }],
      })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean();
      return res.json(fights);
    }
    const fights = db.fights
      .filter((f) => f.playerA === addr || f.playerB === addr)
      .slice(-100)
      .reverse();
    return res.json(fights);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
initMongo().then(() => {
  if (process.env.TELEGRAM_BOT_TOKEN) {
    if (!useMongo) throw new Error("Telegram notifications require MongoDB persistent storage");
    require("./telegram").createTelegram({ app, auth, mongoose: require("mongoose"), token: process.env.TELEGRAM_BOT_TOKEN, username: process.env.TELEGRAM_BOT_USERNAME, webhookSecret: process.env.TELEGRAM_WEBHOOK_SECRET, rpcUrl: process.env.SEPOLIA_RPC_URL, arena: process.env.ARENA_ADDRESS, startBlock: process.env.TELEGRAM_START_BLOCK });
  }
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[veilborn] API listening on :${PORT} (storage: ${useMongo ? "mongodb" : "json"})`);
  });
}).catch(err => { console.error("[veilborn] startup failed:", err.message); process.exitCode = 1; });
