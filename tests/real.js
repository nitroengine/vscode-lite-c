// Runs the reader over real Lite-C scripts and reports every name it can't explain
const fs = require('fs'), path = require('path'), { Project, findGameStudio, KEYWORDS, TYPE_WORDS } = require('../src/project');
const gs = findGameStudio(); const t0 = Date.now(); const base = new Project(); base.setGameStudio(gs);
console.log('GameStudio', gs, '| headers', base.files.size, '| names', base.table().byName.size, '| help topics', base.help.size, '|', Date.now() - t0, 'ms');
const L = []; const walk = d => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) walk(p); else if (/\.c$/i.test(x.name)) L.push(p); } };
walk(process.argv[2] || gs); let ids = 0, bad = 0, mem = 0, mbad = 0; const miss = {}, mmiss = {}; let worst = 0;
for (const file of L) {
  const P = new Project(); P.gs = base.gs; P.help = base.help; P.files = new Map([...base.files].filter(([, f]) => f.engine)); const a = Date.now(); const f = P.set(file, null); worst = Math.max(worst, Date.now() - a); const T = f.tokens;
  for (let k = 0; k < T.length; k++) {
    if (T[k].k !== 'id' || KEYWORDS.includes(T[k].t) || TYPE_WORDS.has(T[k].t)) continue;
    const r = P.resolveAt(f, T[k].s); const ok = r && (r.syms && r.syms.length || r.part);
    if (r && r.isMember) { mem++; if (!ok) { mbad++; const q = r.owner + '.' + T[k].t; (mmiss[q] = mmiss[q] || new Set()).add(path.basename(file) + ':' + f.text.slice(0, T[k].s).split('\n').length); } }
    else { ids++; if (!ok) { bad++; (miss[T[k].t] = miss[T[k].t] || new Set()).add(path.basename(file) + ':' + f.text.slice(0, T[k].s).split('\n').length); } }
  }
}
const top = m => Object.entries(m).sort((a, b) => b[1].size - a[1].size).slice(0, 45).map(([k, v]) => k + ' (' + v.size + ' ' + [...v][0] + ')').join(', ');
console.log(L.length, 'scripts, slowest', worst, 'ms\nnames', ids, 'unknown', bad, '\n ', top(miss), '\nmembers', mem, 'unknown', mbad, '\n ', top(mmiss));
