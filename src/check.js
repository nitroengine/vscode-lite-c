'use strict';
// Marks C that GameStudio's compiler refuses, and empty-pointer checks that crash. Every rule was tried on the real compiler (8.47.1).
// Anything uncertain is left alone: a wrong mark is worse than a missing one.
const { SKIP_WORDS, TYPE_WORDS } = require('./scan');

function check(project, f) {
  const out = [], T = [], tab = project.table(), n0 = f.tokens.length;
  const mark = (s, e, code, message, warn) => out.push({ s, e, code, message, warn: !!warn });
  const known = x => tab.byName.has(x);
  // Code inside #ifdef parts that GameStudio may never see isn't checked
  const stack = []; const on = () => stack.every(x => x === true);
  for (let i = 0; i < n0; i++) {
    const t = f.tokens[i];
    if (t.k !== 'pp') { if (on()) T.push(t); continue; }
    const m = /^#\s*(\w+)\s*(\w*)/.exec(t.t); if (!m) continue;
    if (m[1] === 'ifdef') stack.push(known(m[2]));
    else if (m[1] === 'ifndef') stack.push(true);
    else if (m[1] === 'if') { if (on()) mark(t.s, t.e, 'if', "Lite-C has no #if. Use #ifdef or #ifndef."); stack.push(false); }
    else if (m[1] === 'elif') { if (stack.slice(0, -1).every(x => x === true) && stack.length && f.tokens.slice(0, i).reverse().find(x => x.k === 'pp' && /^#\s*(ifdef|ifndef|if|elif)/.test(x.t)).t.match(/^#\s*if(n?def)/)) mark(t.s, t.e, 'elif', "Lite-C skips #elif without a word. Use #else with another #ifdef inside it."); stack[stack.length - 1] = false; }
    else if (m[1] === 'else' && stack.length) stack[stack.length - 1] = false;
    else if (m[1] === 'endif') stack.pop();
    if (/^#\s*(define|include|undef)/.test(t.t)) T.push({ k: 'pp', t: ';', s: t.s, e: t.e });
  }
  const n = T.length, is = (k, t) => k >= 0 && k < n && T[k].t === t && T[k].k !== 'str' && T[k].k !== 'pp';
  const id = k => k >= 0 && k < n && T[k].k === 'id';
  const starts = k => k === 0 || T[k - 1].k === 'pp' || is(k - 1, ';') || is(k - 1, '{') || is(k - 1, '}');
  const close = k => { let d = 0; for (let j = k; j < n; j++) { if (T[j].k !== 'p') continue; if ('({['.includes(T[j].t)) d++; else if (')}]'.includes(T[j].t) && --d === 0) return j; } return -1; };
  const isStruct = s => s && s.type && !s.stars && !s.dims && ['variable', 'local', 'parameter'].includes(s.kind) && !!project.membersOf(s.type);
  const inBody = off => { const s = project.scopeAt(f, off); return !!(s && s.bs !== undefined && off > s.bs); };
  const text = (a, b) => T.slice(a, b).map(t => t.t).join('').replace(/->/g, '.');

  for (let k = 0; k < n; k++) {
    const t = T[k];
    if (t.k === 'p' && t.t === '?') mark(t.s, t.e, 'ternary', "Lite-C has no  ? :  . Use ifelse(condition, a, b), or if and else. ifelse always works out both a and b.");
    else if (t.k === 'id') {
      if ((t.t === 'enum' || t.t === 'union') && (is(k + 1, '{') || (id(k + 1) && is(k + 2, '{'))) && !known(t.t)) mark(t.s, t.e, t.t, t.t === 'enum' ? "Lite-C has no enum. Use a #define for each value." : "Lite-C has no union. Give each value its own place in the struct.");
      else if (t.t === 'class' && starts(k) && id(k + 1) && !known('class')) mark(t.s, t.e, 'class', "Lite-C has no classes. Use a struct and functions.");
      else if (t.t === 'new' && is(k - 1, '=') && id(k + 1) && !known('new')) mark(t.s, t.e, 'new', "Lite-C has no new. Use sys_malloc and sys_free.");
      else if (t.t === 'bool' && id(k + 1) && !known('bool')) mark(t.s, t.e, 'bool', "Lite-C has no bool. Use BOOL or var.");
      else if (t.t === 'long' && is(k + 1, 'long')) mark(t.s, T[k + 1].e, 'longlong', "Lite-C has no long long. Use long or double.");
      else if (t.t === 'for' && is(k + 1, '(')) {
        let a = k + 2; while (id(a) && SKIP_WORDS.has(T[a].t)) a++;
        let b = a + 1; while (is(b, '*')) b++;
        if (id(a) && id(b) && (TYPE_WORDS.has(T[a].t) || project.membersOf(T[a].t) || tab.aliases.has(T[a].t))) mark(T[k + 2].s, T[b].e, 'forvar', "Lite-C can't make a variable inside for( ). Write  " + T.slice(k + 2, b).map(x => x.t).join(' ') + ' ' + T[b].t + ";  on the line before.");
      }
      else if (starts(k) && is(k + 1, '=') && id(k + 2) && is(k + 3, ';') && inBody(t.s)) {
        const L = project.lookup(f, t.s, t.t)[0], R = project.lookup(f, T[k + 2].s, T[k + 2].t)[0];
        if (isStruct(L) && isStruct(R)) { const v = ['VECTOR', 'ANGLE', 'COLOR'].includes(L.type); mark(t.s, T[k + 2].e, 'structcopy', "Lite-C can't copy a struct with =. Use  " + (v ? 'vec_set(' + t.t + ', ' + T[k + 2].t + ');' : 'memcpy(' + t.t + ', ' + T[k + 2].t + ', sizeof(' + L.type + '));')); }
      }
    }
    if (t.k === 'p' && ((t.t === '&' && is(k + 1, '&') && T[k + 1].s === t.e) || (t.t === '|' && is(k + 1, '|') && T[k + 1].s === t.e))) { nullCheck(k, t.t === '&'); k++; }
  }

  //  p != NULL && p.x     p && p.x     !p || p.x     p == NULL || p.x
  function nullCheck(k, and) {
    let a = k - 1, d = 0;
    for (; a >= 0; a--) { if (T[a].k === 'pp') break; if (T[a].k !== 'p') { if (T[a].t === 'return' && !d) break; continue; } const c = T[a].t; if (c === ')' || c === ']') d++; else if (c === '(' || c === '[') { if (!d) break; d--; } else if (!d && (c === ';' || c === '{' || c === '}' || c === ',' || (c === '=' && !'=!<>'.includes(T[a - 1].t) && !is(a + 1, '=')))) break; }
    a++;
    let b = k + 2; d = 0;
    for (; b < n; b++) { if (T[b].k !== 'p') continue; const c = T[b].t; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') { if (!d) break; d--; } else if (!d && (c === ';' || c === ',' || c === '{' || c === '}')) break; }
    // the pieces before this sign that are joined with the same sign
    const other = and ? '|' : '&', parts = []; let s = a; d = 0;
    for (let j = a; j <= k; j++) {
      if (T[j].k !== 'p') continue; const c = T[j].t; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') d--;
      if (d) continue;
      if (c === other && is(j + 1, other)) return;
      if (j === k || (c === (and ? '&' : '|') && is(j + 1, c) && T[j + 1].s === T[j].e)) { parts.push([s, j]); s = j + 2; j++; }
    }
    // only the piece right behind this sign, so one mistake gives one mark
    let e = k + 2; d = 0; for (; e < b; e++) { if (T[e].k !== 'p') continue; const c = T[e].t; if ('(['.includes(c)) d++; else if (')]'.includes(c)) d--; else if (!d && (c === '&' || c === '|') && is(e + 1, c)) break; }
    for (let [p, q] of parts) {
      while (is(p, '(') && close(p) === q - 1) { p++; q--; }
      let x = null; const w = T.slice(p, q).map(y => y.t);
      if (and) { if (w.length >= 3 && w[w.length - 3] === '!' && w[w.length - 2] === '=' && /^(NULL|0)$/.test(w[w.length - 1])) x = [p, q - 3]; else if (w[0] !== '!') x = [p, q]; }
      else { if (w[0] === '!') { x = [p + 1, q]; } else if (w.length >= 3 && w[w.length - 3] === '=' && w[w.length - 2] === '=' && /^(NULL|0)$/.test(w[w.length - 1])) x = [p, q - 3]; }
      if (!x) continue; while (is(x[0], '(') && close(x[0]) === x[1] - 1) { x = [x[0] + 1, x[1] - 1]; }
      const path = T.slice(x[0], x[1]); if (!path.length || path.some((y, i) => i % 2 ? !(y.t === '.' || y.t === '->') : y.k !== 'id')) continue;
      const sym = path.length === 1 ? project.lookup(f, path[0].s, path[0].t)[0] : (project.typeEnding(f, f.tokens.indexOf(path[path.length - 1])) || {}).sym;
      if (!sym || !sym.stars || !project.membersOf(sym.type)) continue;
      const want = text(x[0], x[1]), len = path.length;
      for (let j = k + 2; j + len < e; j++) {
        if (is(j - 1, '.') || is(j - 1, '->') || !(is(j + len, '.') || is(j + len, '->')) || text(j, j + len) !== want) continue;
        mark(T[j].s, T[j + len + 1] ? T[j + len + 1].e : T[j + len].e, 'nullcheck', "This crashes when " + want + " is empty: Lite-C always works out both sides of " + (and ? '&&' : '||') + ". " + (and ? "Use two ifs:  if (" + want + ") if (...)" : "Check " + want + " in an if of its own first."), true); return;
      }
    }
  }

  // things found by their place in a declaration
  for (const s of f.symbols) {
    if (!at(s.ds)) continue;
    if (s.params && s.kind !== 'macro') for (const p of s.params) {
      const i = T.findIndex(t => t.s === p.s); if (i < 0 || !p.name) continue;
      if (is(i - 1, '&') && id(i - 2)) mark(T[i - 1].s, p.e, 'refarg', "Lite-C has no & in a function's list. Use a pointer:  " + p.type + '* ' + p.name);
    }
    if (s.kind === 'variable' && !s.stars && !s.dims && s.is !== undefined && project.membersOf(s.type)) mark(s.s, s.e, 'structinit', "Lite-C can't fill a struct this way. Make it a pointer (" + s.type + '* ' + s.name + ' = { ... }), or set the values in a function.');
    for (const l of s.locals || []) { if (l.dims || !project.membersOf(l.type)) continue; const i = T.findIndex(t => t.s === l.s); if (i >= 0 && is(i + 1, '=') && is(i + 2, '{')) mark(l.s, l.e, 'structinit', "Lite-C can't fill a struct inside a function this way. Set its values one by one."); }
  }
  function at(s) { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m].s < s) lo = m + 1; else hi = m; } return lo < n && T[lo].s === s; }
  return out.sort((x, y) => x.s - y.s);
}
module.exports = { check };
