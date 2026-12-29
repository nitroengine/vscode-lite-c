// 1. every case that was put to the real compiler  2. every script that came with GameStudio must stay clean
const fs = require('fs'), path = require('path'), { Project, findGameStudio } = require('../src/project'), { check } = require('../src/check');
const base = new Project(); base.setGameStudio(findGameStudio());
const run = (text, file) => { const P = new Project(); P.gs = base.gs; P.files = new Map([...base.files].filter(([, f]) => f.engine)); const f = P.set(file || '/nowhere/t.c', text === undefined ? null : text); return { f, m: check(P, f) }; };
const main = (g, b) => '#include <acknex.h>\n' + g + '\nfunction main()\n{\n var a = 5; var b = 0; ENTITY* e = NULL; VECTOR v; VECTOR w;\n ' + b + '\n}\n';
const C = JSON.parse(fs.readFileSync(path.join(__dirname, 'compiler_answers.json'))); let bad = 0;
for (const [name, g, b, want] of C) { const r = run(main(g, b)).m.map(x => x.code).join(); if (r !== want) { bad++; console.log('WRONG', name, 'wanted', want || 'nothing', 'got', r || 'nothing'); } }
console.log(C.length, 'cases,', bad, 'wrong');
const L = []; const walk = d => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) walk(p); else if (/\.c$/i.test(x.name)) L.push(p); } }; walk(process.argv[2] || base.gs);
let marks = 0; for (const file of L) { const { f, m } = run(undefined, file); for (const x of m) { marks++; const ln = f.text.slice(0, x.s).split('\n').length; console.log(path.basename(file) + ':' + ln, x.warn ? 'warning' : 'ERROR', x.code, '|', f.text.split('\n')[ln - 1].trim().slice(0, 110)); } }
console.log(L.length, 'scripts,', marks, 'marks');
