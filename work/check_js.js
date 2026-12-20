const fs = require('fs');
const s = fs.readFileSync(process.argv[2], 'utf8');
let i = 0, inS = null, esc = false, line = 1;
let d = 0, p = 0, b = 0;
const stack = [];
while (i < s.length) {
  const c = s[i];
  if (c === '\n') line++;
  if (inS) {
    if (esc) { esc = false; i++; continue; }
    if (c === '\\') { esc = true; i++; continue; }
    if (c === inS) { inS = null; i++; continue; }
    i++; continue;
  }
  if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
  if (c === '/' && s[i + 1] === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i += 2; continue; }
  if (c === '/' && s[i + 1] !== '/' && s[i + 1] !== '*') {
    let j = i + 1, cls = false, ok = false;
    while (j < s.length) {
      if (s[j] === '\\') { j += 2; continue; }
      if (s[j] === '[') cls = true;
      if (s[j] === ']') cls = false;
      if (s[j] === '/' && !cls) { ok = true; break; }
      if (s[j] === '\n') break;
      j++;
    }
    if (ok) { i = j + 1; continue; }
  }
  if (c === '"' || c === "'" || c === '`') { inS = c; i++; continue; }
  if (c === '{') { d++; stack.push(['{', line]); }
  if (c === '}') { d--; stack.pop(); }
  if (c === '(') p++;
  if (c === ')') p--;
  if (c === '[') b++;
  if (c === ']') b--;
  i++;
}
console.log('end braces', d, 'parens', p, 'brackets', b, 'unterminated', inS);
console.log('open stack tail', JSON.stringify(stack.slice(-5)));
