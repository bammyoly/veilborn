#!/usr/bin/env node
// Explicit, scoped test-data wipe. Never prints the MongoDB URI or credentials.
'use strict';
require('dotenv').config({path: require('node:path').join(__dirname, '.env')});
const { MongoClient } = require('mongodb');
function parseArgs(args, uri) {
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--execute') { if (opts.execute) throw Error('Duplicate --execute'); opts.execute = true; continue; }
    const key = {'--db':'db','--confirm-db':'confirmDb','--confirm-host':'confirmHost','--confirm-wipe':'confirmWipe'}[flag];
    if (!key || opts[key] !== undefined || !args[i + 1] || args[i + 1].startsWith('--')) throw Error('Invalid or duplicate argument');
    opts[key] = args[++i];
  }
  if (!uri) throw Error('MONGODB_URI is required');
  // Let the MongoDB driver parse replica-set seed lists, SRV and IPv6 safely.
  // Never print the URI or credentials, including in invalid-URI errors.
  let client; try { client = new MongoClient(uri); } catch { throw Error('Invalid MongoDB URI'); }
  const seeds = client.options.hosts.map(host => host.toString());
  const host = client.options.srvHost || (seeds.length === 1 ? client.options.hosts[0].host : seeds.join(','));
  if (!host) throw Error('MongoDB URI must specify at least one host');
  if (!opts.db || !/^[A-Za-z0-9_-]{1,63}$/.test(opts.db) || ['admin','local','config'].includes(opts.db.toLowerCase())) throw Error('Specify a non-system database with --db');
  if (opts.execute && (opts.confirmDb !== opts.db || opts.confirmHost !== host || opts.confirmWipe !== 'DELETE_ALL_DOCUMENTS')) throw Error('Execution requires exact --confirm-db, --confirm-host and --confirm-wipe DELETE_ALL_DOCUMENTS');
  return { ...opts, host };
}
async function main() {
  const opts = parseArgs(process.argv.slice(2), process.env.MONGODB_URI);
  const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  try {
    await client.connect();
    const db = client.db(opts.db);
    const collections = (await db.listCollections({}, { nameOnly: false }).toArray()).filter(c => c.type === 'collection' && !c.name.startsWith('system.'));
    console.log(`Target host: ${opts.host}\nTarget database: ${opts.db}\nMode: ${opts.execute ? 'DELETE DOCUMENTS' : 'DRY RUN (no changes)'}`);
    if (!collections.length) console.log('No eligible collections.');
    for (const c of collections) {
      const collection = db.collection(c.name);
      const count = await collection.countDocuments({});
      console.log(`${c.name}: ${count} documents${opts.execute ? ' (deleting)' : ''}`);
      if (opts.execute) { const result = await collection.deleteMany({}); console.log(`  Deleted ${result.deletedCount}.`); }
    }
    console.log(opts.execute ? 'Done. Indexes and collection definitions were retained.' : 'Dry run complete; no documents deleted.');
  } finally { await client.close(); }
}
function runCli() {
  if (process.argv.length === 3 && process.argv[2] === '--help') {
    console.log(`MongoDB document reset (destructive only with --execute)

Dry run:  node clear-db.js --db veilborn
Execute:  node clear-db.js --db veilborn --execute --confirm-db veilborn --confirm-host YOUR-CLUSTER-HOST --confirm-wipe DELETE_ALL_DOCUMENTS

Reads MONGODB_URI from backend/.env or the environment. Replace the database and host with the exact values shown by the dry run. Backs up nothing. All non-system collection documents are deleted; indexes and collection definitions remain. On-chain and browser data are unaffected.`);
    return;
  }
  main().catch(err => {
    // Driver/server errors can contain connection details. Only show known
    // argument errors; never echo arbitrary driver messages or credentials.
    const safe = /^(Invalid or duplicate argument|MONGODB_URI is required|Invalid MongoDB URI|MongoDB URI must specify at least one host|Specify a non-system database with --db|Execution requires exact --confirm-db, --confirm-host and --confirm-wipe DELETE_ALL_DOCUMENTS)$/;
    if (safe.test(err.message)) console.error(`Database reset stopped: ${err.message}`);
    else console.error('Database reset stopped: connection or database operation failed. Check access and the target; an interrupted execution may have deleted some documents.');
    process.exitCode = 1;
  });
}
module.exports = { parseArgs, main, runCli };
if (require.main === module) runCli();
