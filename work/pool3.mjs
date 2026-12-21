import fs from 'node:fs';
import pg from 'pg';
const env = fs.readFileSync('/workspace/app/.env','utf8');
const url = env.match(/DATABASE_URL='?([^'\n]+)'?/)[1];
const u = new URL(url);
const ref = u.hostname.split('.')[0];
const user = decodeURIComponent(u.username);
const pass = decodeURIComponent(u.password);
const db = u.pathname.slice(1);
const host = 'aws-0-ap-southeast-1.pooler.supabase.com';
for (const port of [5432, 6543]) {
  const cl = new pg.Client({ host, port, user: `${user}.${ref}`, password: pass, database: db, ssl:{rejectUnauthorized:false}, connectionTimeoutMillis: 10000 });
  try { await cl.connect(); const q = await cl.query('select current_database() d'); console.log('OK', port, JSON.stringify(q.rows[0])); await cl.end(); process.exit(0); }
  catch(e){ console.log('FAIL', port, e.message.slice(0,140)); try{await cl.end()}catch{} }
}
