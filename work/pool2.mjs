import fs from 'node:fs';
import pg from 'pg';
const env = fs.readFileSync('/workspace/app/.env','utf8');
const url = env.match(/DATABASE_URL='?([^'\n]+)'?/)[1];
const u = new URL(url);
const ref = u.hostname.split('.')[0];
const pass = decodeURIComponent(u.password);
const db = u.pathname.slice(1);
const tries = [
  ['aws-0-ap-southeast-1.pooler.supabase.com', 5432, `postgres.${ref}`],
  ['aws-0-ap-southeast-1.pooler.supabase.com', 6543, `postgres.${ref}`],
  ['aws-1-ap-southeast-1.pooler.supabase.com', 5432, `postgres.${ref}`],
  ['aws-0-ap-southeast-1.pooler.supabase.com', 5432, `postgres`],
];
for (const [host, port, user] of tries) {
  const cl = new pg.Client({ host, port, user, password: pass, database: db, ssl:{rejectUnauthorized:false}, connectionTimeoutMillis: 8000 });
  try { await cl.connect(); const q = await cl.query('select current_database() d, current_user u'); console.log('OK', host, port, user, JSON.stringify(q.rows[0])); await cl.end(); process.exit(0); }
  catch(e){ console.log('FAIL', host, port, user, '->', e.message.slice(0,110)); try{await cl.end()}catch{} }
}
