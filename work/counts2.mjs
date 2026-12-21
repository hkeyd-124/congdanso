import fs from 'node:fs';
import { neon } from '@neondatabase/serverless';
const env = fs.readFileSync('/workspace/app/.env','utf8');
const url = env.match(/DATABASE_URL='?([^'\n]+)'?/)[1];
// neon http driver posts to the host's /sql endpoint over HTTPS
const sql = neon(url);
try {
  const r = await sql.query('select 1 as ok');
  console.log('OK', JSON.stringify(r));
} catch (e) { console.log('ERR', e.message, e.cause?.message || ''); }
