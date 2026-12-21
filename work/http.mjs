import fs from 'node:fs';
const env = fs.readFileSync('/workspace/app/.env','utf8');
const url = env.match(/DATABASE_URL='?([^'\n]+)'?/)[1];
const u = new URL(url);
const endpoint = `https://${u.hostname}/sql`;
console.log('endpoint host', u.hostname);
try {
  const r = await fetch(endpoint, { method:'POST', headers:{'content-type':'application/json','neon-connection-string': url}, body: JSON.stringify({query:'select 1 as ok', params:[]}) });
  console.log('status', r.status, (await r.text()).slice(0,300));
} catch(e) { console.log('ERR', e.message, e.cause?.message||''); }
