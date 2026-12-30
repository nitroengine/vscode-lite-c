// node tests/format.js [folder]   every script of a folder: same words after, and tidying twice changes nothing more
const fs = require('fs'), path = require('path'), { format, apply } = require('../src/format'), { Project, findGameStudio, readText } = require('../src/project');
let wrong = 0; const T = { ENTITY: 1, PANEL: 1, VECTOR: 1, STRING: 1, BMAP: 1 }, o = { tab: 4, isType: n => n in T };
const cases = fs.readFileSync(path.join(__dirname, 'format_cases.txt'), 'utf8').split(/^=== .*\n/m).slice(1), names = [...fs.readFileSync(path.join(__dirname, 'format_cases.txt'), 'utf8').matchAll(/^=== (.*)$/gm)].map(m => m[1]);
cases.forEach((c, i) => { const [a, b] = c.split(/^---\n/m), r = format(a, o), got = r.edits ? apply(a, r.edits) : 'REFUSED ' + r.refused + '\n'; if (got !== b) { wrong++; console.log('WRONG ' + names[i] + '\n' + got.replace(/\t/g, '→   ')); } });
console.log(cases.length + ' cases, ' + wrong + ' wrong');
const dir = process.argv[2] || findGameStudio(), p = new Project(); p.setGameStudio(findGameStudio());
const all = []; (function walk(d) { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, x.name); if (x.isDirectory()) walk(f); else if (/\.[ch]$/i.test(x.name)) all.push(f); } })(dir);
const t = p.table(), isType = n => t.structs.has(n) || t.aliases.has(n); let twice = 0, refused = [], slow = 0, touched = 0;
for (const f of all) for (const spaces of [false, true]) {
  const a = readText(f), t0 = Date.now(), r = format(a, { tab: 4, spaces, isType }); slow = Math.max(slow, Date.now() - t0); if (!r.edits) { refused.push(path.basename(f) + ': ' + r.refused); continue; }
  const b = apply(a, r.edits), r2 = format(b, { tab: 4, spaces, isType }); if (r.edits.length) touched++;
  if (!r2.edits || r2.edits.length) { twice++; if (twice < 6) { const e = r2.edits && r2.edits[0]; console.log('twice differs', path.basename(f), e ? JSON.stringify(b.slice(Math.max(0, e.s - 60), e.e + 30)) + ' => ' + JSON.stringify(e.text) : r2.refused); } }
  if (process.env.OUT && !spaces) { const q = path.join(process.env.OUT, path.relative(dir, f)); fs.mkdirSync(path.dirname(q), { recursive: true }); fs.writeFileSync(q, b, 'utf8'); }
}
console.log(all.length + ' scripts, changed ' + touched / 2 + ', different the second time ' + twice + ', slowest ' + slow + ' ms, refused ' + [...new Set(refused)].join('; '));
