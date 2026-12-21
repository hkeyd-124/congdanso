import pg from 'pg';
import fs from 'fs';
const env = fs.readFileSync('.env','utf8');
const url = env.match(/DATABASE_URL='([^']+)'/)[1];
const c = new pg.Client({connectionString:url, connectionTimeoutMillis:15000});
try { await c.connect(); const r = await c.query('select 1 as ok'); console.log('CONNECTED', r.rows); await c.end(); }
catch(e){ console.log('FAIL', e.code, e.message); }
