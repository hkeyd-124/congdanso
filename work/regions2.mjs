import fs from 'node:fs';
import pg from 'pg';
const env = fs.readFileSync('/workspace/app/.env','utf8');
const url = env.match(/DATABASE_URL='?([^'\n]+)'?/)[1];
const u = new URL(url);
const ref = u.hostname.split('.')[0];
const user = decodeURIComponent(u.username);
const pass = decodeURIComponent(u.password);
const db = u.pathname.slice(1);
const regions = ['ap-southeast-1','ap-southeast-2','ap-southeast-3','ap-northeast-1','ap-northeast-2','ap-northeast-3','ap-south-1','ap-south-2','ap-east-1','us-east-1','us-east-2','us-west-1','us-west-2','ca-central-1','ca-west-1','sa-east-1','eu-west-1','eu-west-2','eu-west-3','eu-central-1','eu-central-2','eu-north-1','eu-south-1','eu-south-2','me-central-1','me-south-1','af-south-1','il-central-1'];
const prefixes = ['aws-0','aws-1','aws-2'];
const found = [];
for (const r of regions) for (const p of prefixes) {
  const host = `${p}-${r}.pooler.supabase.com`;
  const cl = new pg.Client({ host, port: 5432, user: `${user}.${ref}`, password: pass, database: db, ssl:{rejectUnauthorized:false}, connectionTimeoutMillis: 4000 });
  try { await cl.connect(); const q = await cl.query('select current_database() d'); console.log('OK', host, JSON.stringify(q.rows[0])); found.push(host); await cl.end(); }
  catch(e){ const m=e.message; if(!/not found|ENOTFOUND|timeout|ETIMEDOUT|ECONNREFUSED|getaddrinfo/i.test(m)) console.log('?', host, m.slice(0,90)); try{await cl.end()}catch{} }
}
console.log('found:', found.length ? found.join(',') : 'none');
