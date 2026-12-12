#!/usr/bin/env node
// Explicit, scoped test-data wipe. Never prints the MongoDB URI or credentials.
'use strict';
require('dotenv').config({path: require('node:path').join(__dirname, '..', '.env')});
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
  let parsed; try { parsed = new URL(uri); } catch { throw Error('URI must have a single host and be a valid MongoDB URL'); }
  if (!['mongodb:', 'mongodb+srv:'].includes(parsed.protocol) || !parsed.hostname || parsed.hostname.includes(',')) throw Error('Only single-host MongoDB URIs are supported');
  if (!opts.db || !/^[A-Za-z0-9_-]{1,63}$/.test(opts.db) || ['admin','local','config'].includes(opts.db.toLowerCase())) throw Error('Specify a non-system database with --db');
  if (opts.execute && (opts.confirmDb !== opts.db || opts.confirmHost !== parsed.hostname || opts.confirmWipe !== 'DELETE_ALL_DOCUMENTS')) throw Error('Execution requires exact --confirm-db, --confirm-host and --confirm-wipe DELETE_ALL_DOCUMENTS');
  return { ...opts, host: parsed.hostname };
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
module.exports = { parseArgs };
if (require.main === module) main().catch(err => { console.error(`Database reset stopped: ${err.message.replace(/mongodb(?:\+srv)?:\/\/\S+/g, '[redacted MongoDB URI]')}`); process.exitCode = 1; });
