import pg from 'pg';
import fs from 'fs';
const env = fs.readFileSync('.env','utf8');
const url = env.match(/DATABASE_URL='([^']+)'/)[1];
const u = new URL(url);
const pw = decodeURIComponent(u.password);
const user = u.username;
const db = u.pathname.slice(1);
const hosts = ['aws-0-us-west-1.pooler.supabase.com','aws-0-us-east-1.pooler.supabase.com','aws-0-ap-southeast-1.pooler.supabase.com'];
for (const h of hosts) {
  for (const port of [6543,5432]) {
    const c = new pg.Client({host:h, port, user:`${user}.${"ngkfzqlvhwsbnsdfhqib"}`, password:pw, database:db, ssl:{rejectUnauthorized:false}, connectionTimeoutMillis:12000});
    try { await c.connect(); const r=await c.query('select 1'); console.log('OK',h,port,r.rows); await c.end(); process.exit(0);}
    catch(e){ console.log('FAIL',h,port,e.code,e.message.slice(0,120)); }
  }
}
