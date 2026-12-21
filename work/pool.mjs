import fs from 'node:fs';
import pg from 'pg';
const env = fs.readFileSync('/workspace/app/.env','utf8');
const url = env.match(/DATABASE_URL='?([^'\n]+)'?/)[1];
const u = new URL(url);
const ref = 'ngkfzqlvhwsbnsdfhqib';
const user = decodeURIComponent(u.username);
const pass = decodeURIComponent(u.password);
const db = u.pathname.slice(1);
const cands = [
  { host: `aws-0-ap-southeast-1.pooler.supabase.com`, port: 5432, user: `${user}.${ref}` },
  { host: `aws-0-ap-southeast-1.pooler.supabase.com`, port: 6543, user: `${user}.${ref}` },
  { host: `aws-0-us-east-1.pooler.supabase.com`, port: 5432, user: `${user}.${ref}` },
];
for (const c of cands) {
  const cl = new pg.Client({ host: c.host, port: c.port, user: c.user, password: pass, database: db, ssl: { rejectUnauthorized: false }, connectionTimeoutMillis: 12000 });
  try { await cl.connect(); const r = await cl.query('select current_database() d, current_user u'); console.log('OK', c.host, c.port, JSON.stringify(r.rows[0])); await cl.end(); break; }
  catch (e) { console.log('FAIL', c.host, c.port, e.message); try{await cl.end()}catch{} }
}
