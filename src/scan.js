'use strict';
// Reads a Lite-C file and lists what it declares. It never throws on half-written code.

const TYPE_WORDS = new Set(['var', 'function', 'action', 'void', 'int', 'long', 'short', 'char', 'float', 'double', 'fixed', 'byte', 'BOOL', 'EVENT']);
const SKIP_WORDS = new Set(['static', 'extern', 'const', 'volatile', 'unsigned', 'signed', 'register', 'inline', '__cdecl', '__stdcall', 'WINAPI', 'APIENTRY', 'STDMETHODCALLTYPE', 'EXT', 'ENGINE_']);
const NOT_TYPES = new Set(['return', 'if', 'else', 'while', 'do', 'for', 'switch', 'case', 'default', 'break', 'continue', 'goto', 'sizeof', 'typedef', 'struct', 'breakpoint']);

// Tokens: { k: 'id' | 'num' | 'str' | 'p' | 'pp', t: text, s: start, e: end }
function tokenize(src) {
  const T = [], C = [], n = src.length;
  let i = 0, lineStart = true;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { lineStart = true; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r' || c === '\f') { i++; continue; }
    if (c === '/' && src[i + 1] === '/') {
      let e = src.indexOf('\n', i); if (e < 0) e = n;
      C.push({ s: i, e, line: true, own: lineStart }); i = e; continue;
    }
    if (c === '/' && src[i + 1] === '*') {
      let e = src.indexOf('*/', i + 2); e = e < 0 ? n : e + 2;
      C.push({ s: i, e, line: false, own: lineStart }); i = e; continue;
    }
    if (c === '#' && lineStart) {
      let e = i;
      while (e < n && src[e] !== '\n') {
        if (src[e] === '\\' && /^\\\r?\n/.test(src.substr(e, 3))) { e = src.indexOf('\n', e) + 1; continue; }
        if (src[e] === '/' && (src[e + 1] === '/' || src[e + 1] === '*') && src[e - 1] !== ':') break;
        if (src[e] === '"') { const q = src.slice(e + 1).search(/["\n]/); if (q >= 0 && src[e + 1 + q] === '"') { e += q + 2; continue; } }
        e++;
      }
      T.push({ k: 'pp', t: src.slice(i, e), s: i, e }); i = e; lineStart = false; continue;
    }
    const col0 = lineStart && (i === 0 || src[i - 1] === '\n'); lineStart = false;
    if (/[A-Za-z_]/.test(c)) {
      let e = i + 1; while (e < n && /\w/.test(src[e])) e++;
      T.push({ k: 'id', t: src.slice(i, e), s: i, e, col0 }); i = e; continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(src[i + 1] || ''))) {
      let e = i + 1; while (e < n && /[\w.]/.test(src[e])) e++;
      T.push({ k: 'num', t: src.slice(i, e), s: i, e }); i = e; continue;
    }
    if (c === '"' || c === "'") {
      // Lite-C strings may run over several lines, so only a closing quote ends one
      let e = i + 1;
      while (e < n && src[e] !== c) { if (src[e] === '\\') e++; if (c === "'" && src[e] === '\n') break; e++; }
      e = Math.min(n, e + 1);
      T.push({ k: 'str', t: src.slice(i, e), s: i, e }); i = e; continue;
    }
    if (c === '-' && src[i + 1] === '>') { T.push({ k: 'p', t: '->', s: i, e: i + 2 }); i += 2; continue; }
    T.push({ k: 'p', t: c, s: i, e: i + 1, col0 }); i++;
  }
  return { tokens: T, comments: C };
}

function commentText(src, c) {
  const t = src.slice(c.s, c.e);
  return (c.line ? t.replace(/^\/\/+/, '') : t.replace(/^\/\*+|\*+\/$/g, '').replace(/^[ \t]*\*(?!\/)[ \t]?/gm, '')).trim();
}

function scan(src) {
  const { tokens: T, comments } = tokenize(src);
  const out = { symbols: [], includes: [], paths: [], structs: Object.create(null), aliases: Object.create(null), tokens: T, comments };
  const n = T.length;
  let i = 0;

  function docFor(s, e) {
    // the comment behind it on the same line, or the ones directly above it
    let lo = 0, hi = comments.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (comments[m].s < e) lo = m + 1; else hi = m; }
    const after = comments[lo];
    if (after && !src.slice(e, after.s).includes('\n')) { const t = commentText(src, after); if (/\w/.test(t)) return t; }
    let k = lo; while (k > 0 && comments[k - 1].s >= s) k--;
    const lines = []; let at = src.lastIndexOf('\n', s - 1) + 1;
    for (k--; k >= 0; k--) {
      const c = comments[k];
      if (!c.own || !/^[ \t\r]*\n?[ \t\r]*$/.test(src.slice(c.e, at))) break;
      const t = commentText(src, c); if (/\w/.test(t)) lines.unshift(t);
      at = src.lastIndexOf('\n', c.s - 1) + 1; if (at > c.s) break;
      if (!c.line) break;
    }
    return lines.join('\n');
  }
  const is = (k, t) => k < n && T[k].t === t && T[k].k !== 'str';
  const fresh = k => k < n && T[k].col0 && T[k].k === 'id' && (T[k].t === 'function' || T[k].t === 'action') && k + 2 < n && T[k + 1].k === 'id' && T[k + 2].t === '(';

  // Index of the matching closing bracket. A new function at the left margin also ends it (unfinished code).
  function close(k) {
    let d = 0;
    for (let j = k; j < n; j++) {
      const t = T[j]; if (t.k === 'str') continue;
      if (j > k && fresh(j)) return j - 1;
      if (t.t === '{' || t.t === '(' || t.t === '[') d++;
      else if (t.t === '}' || t.t === ')' || t.t === ']') { if (--d <= 0) return j; }
    }
    return n - 1;
  }
  // Type and names from tokens a..b (not including b)
  function declarators(a, b) {
    let k = a, type = null; const names = [];
    while (k < b && T[k].k === 'id' && SKIP_WORDS.has(T[k].t)) k++;
    if (k < b && T[k].t === 'struct') k++;
    if (k >= b || T[k].k !== 'id' || NOT_TYPES.has(T[k].t)) return null;
    type = T[k].t; k++;
    while (k < b) {
      let stars = 0;
      while (k < b && (T[k].t === '*' || (T[k].k === 'id' && SKIP_WORDS.has(T[k].t)))) { if (T[k].t === '*') stars++; k++; }
      if (k >= b || T[k].k !== 'id') return names.length ? { type, names } : null;
      const nm = { name: T[k].t, type, stars, s: T[k].s, e: T[k].e, dims: '' }; k++;
      while (k < b && T[k].t === '[') { const q = close(k); nm.dims += src.slice(T[k].s, T[Math.min(q, b - 1)].e); k = q + 1; }
      names.push(nm);
      if (k < b && T[k].t === '=') {
        k++; nm.init = k;
        while (k < b && T[k].t !== ',') { if ('{(['.includes(T[k].t) && T[k].k !== 'str') k = close(k); k++; }
      }
      if (k < b && T[k].t === ',') { k++; continue; }
      if (k < b) { nm.rest = k; }
      break;
    }
    return { type, names };
  }
  function params(a, b) {
    const P = []; let k = a;
    while (k < b) {
      let q = k; while (q < b && T[q].t !== ',') { if (T[q].t === '(') q = close(q); q++; }
      const part = T.slice(k, Math.min(q, b)).filter(t => t.k !== 'id' || !SKIP_WORDS.has(t.t));
      const ids = part.filter(t => t.k === 'id' && t.t !== 'struct'), stars = part.filter(t => t.t === '*').length;
      if (ids.length >= 2) { const z = ids[ids.length - 1]; P.push({ name: z.t, type: ids[0].t, stars, s: z.s, e: z.e }); }
      else if (ids.length === 1 && !(ids[0].t === 'void' && !stars)) {
        if (!stars && !TYPE_WORDS.has(ids[0].t) && !/^[A-Z][A-Z0-9_]+$/.test(ids[0].t)) P.push({ name: ids[0].t, type: 'var', stars: 0, s: ids[0].s, e: ids[0].e });
        else P.push({ name: '', type: ids[0].t, stars, s: ids[0].s, e: ids[0].e });
      }
      k = q + 1;
    }
    return P;
  }
  const label = p => (p.type + '*'.repeat(p.stars || 0) + (p.name ? ' ' + p.name : '') + (p.dims || '')).trim();

  function members(a, b, owner) {
    const M = []; let k = a;
    while (k < b) {
      if (T[k].k === 'pp') { directive(T[k]); k++; continue; }
      if (/^STDMETHOD_?$/.test(T[k].t) && is(k + 1, '(')) {
        const q = close(k + 1), nm = T[q - 1], ty = is(k + 3, ',') ? T[k + 2].t : 'HRESULT', a = is(q + 1, '(') ? close(q + 1) : q;
        const P = a > q ? params(q + 2, a).filter(x => x.type !== 'THIS') : []; for (const x of P) if (x.type === 'THIS_') x.type = 'void';
        M.push({ name: nm.t, kind: 'method', type: ty, stars: 0, params: P, dims: '', s: nm.s, e: nm.e, owner, doc: '', sig: ty + ' ' + nm.t + src.slice(T[Math.min(q + 1, n - 1)].s, T[a].e).replace(/\bTHIS_?\b\s*/g, '').replace(/\s+/g, ' ') });
        k = a + 1; while (k < b && T[k].t !== ';') k++; k++; continue;
      }
      if (T[k].t === 'union' || (T[k].t === 'struct' && is(k + 1, '{'))) { while (k < b && T[k].t !== '{') k++; const q = close(k), inner = members(k + 1, q, owner); let z = q + 1; const names = [];
        while (z < b && T[z].t !== ';') { if (T[z].k === 'id') names.push(T[z]); z++; }
        if (names.length) for (const x of names) { const ty = owner + '.' + x.t; out.structs[ty] = inner; M.push({ name: x.t, kind: 'member', type: ty, stars: 0, dims: '', s: x.s, e: x.e, owner, doc: docFor(T[k].s, T[Math.min(z, n - 1)].e), sig: 'struct ' + x.t }); }
        else M.push(...inner);
        k = z + 1; continue; }
      let q = k; while (q < b && T[q].t !== ';') { if ('({['.includes(T[q].t) && T[q].k === 'p') q = close(q); q++; }
      const d = declarators(k, Math.min(q, b));
      if (d) for (const m of d.names) {
      if (TYPE_WORDS.has(m.name)) continue; // void (*SendPacket)(...) in the engine's headers
        const call = m.rest !== undefined && T[m.rest].t === '(';
        M.push({ name: m.name, kind: call ? 'method' : 'member', type: m.type, stars: m.stars, dims: m.dims, s: m.s, e: m.e, owner, doc: docFor(T[k].s, q < b ? T[q].e : m.e), sig: call ? label(m) + '(' + params(m.rest + 1, close(m.rest)).map(label).join(', ') + ')' : label(m) });
      }
      k = q + 1;
    }
    return M;
  }

  function directive(t) {
    const m = /^#\s*(\w+)\s*([\s\S]*)$/.exec(t.t); if (!m) return;
    if (m[1] === 'include') { const q = /["<]([^">]+)[">]/.exec(m[2]); if (q) out.includes.push({ name: q[1], s: t.s + t.t.indexOf(q[1]), e: t.s + t.t.indexOf(q[1]) + q[1].length }); return; }
    if (m[1] !== 'define') return;
    const d = /^(\w+)(\(([^)]*)\))?([\s\S]*)$/.exec(m[2]); if (!d) return;
    if (d[1] === 'PRAGMA_PATH') { const q = /"([^"]*)"/.exec(d[4]); if (q) out.paths.push(q[1]); return; }
    if (/^PRAGMA_/.test(d[1])) return;
    const body = d[4].trim(), s = t.s + t.t.indexOf(d[1], t.t.indexOf('define') + 6);
    if (/^extern\b/.test(body)) return;
    out.symbols.push({ name: d[1], kind: 'macro', s, e: s + d[1].length, ds: t.s, de: t.e, body, params: d[2] ? d[3].split(',').map(x => x.trim()).filter(Boolean).map(x => ({ name: x, type: '', stars: 0 })) : null, sig: '#define ' + d[1] + (d[2] || '') + (body ? ' ' + body.replace(/\s+/g, ' ') : ''), doc: docFor(t.s, t.e) });
  }

  while (i < n) {
    const t = T[i];
    if (t.k === 'pp') { directive(t); i++; continue; }
    if (t.k !== 'id') { i++; continue; }
    const start = i;
    let k = i, isTypedef = false;
    if (t.t === 'typedef') { isTypedef = true; k++; }
    while (k < n && T[k].k === 'id' && SKIP_WORDS.has(T[k].t)) k++;
    if (is(k, 'struct') || is(k, 'union') || is(k, 'enum')) {
      const what = T[k].t; let b = k + 1, tag = null;
      if (b < n && T[b].k === 'id') { tag = T[b]; b++; }
      if (is(b, '{')) {
        const q = close(b); let z = q + 1; const names = [];
        while (z < n && T[z].t !== ';' && T[z].k !== 'pp') { if (T[z].k === 'id') names.push(T[z]); z++; }
        const nm = isTypedef && names.length ? names[0] : tag;
        if (nm && what !== 'enum') {
          const M = members(b + 1, q, nm.t);
          for (const x of new Set([tag && tag.t, ...(isTypedef ? names.map(y => y.t) : [])])) if (x) out.structs[x] = M;
          out.symbols.push({ name: nm.t, kind: 'struct', s: nm.s, e: nm.e, ds: T[start].s, de: T[Math.min(z, n - 1)].e, sig: 'struct ' + nm.t, doc: docFor(T[start].s, T[b].e), members: M });
        }
        if (!isTypedef) for (const x of names) out.symbols.push({ name: x.t, kind: 'variable', type: nm ? nm.t : '', stars: 0, s: x.s, e: x.e, ds: T[start].s, de: x.e, sig: (nm ? nm.t + ' ' : '') + x.t, doc: '' });
        i = z + 1; continue;
      }
    }
    if (/^DECLARE_INTERFACE_?$/.test(t.t) && is(i + 1, '(') && T[i + 2].k === 'id') {
      const q = close(i + 1);
      if (is(q + 1, '{')) { const z = close(q + 1), nm = T[i + 2], M = members(q + 2, z, nm.t); out.structs[nm.t] = M; out.symbols.push({ name: nm.t, kind: 'struct', s: nm.s, e: nm.e, ds: t.s, de: T[z].e, sig: 'interface ' + nm.t, doc: '', members: M }); i = z + 1; continue; }
    }
    if (isTypedef) {
      let z = k; while (z < n && T[z].t !== ';' && T[z].k !== 'pp') z++;
      const d = declarators(k, z);
      if (d) for (const m of d.names) { out.aliases[m.name] = { type: m.type, stars: m.stars }; out.symbols.push({ name: m.name, kind: 'type', s: m.s, e: m.e, ds: T[start].s, de: T[Math.min(z, n - 1)].e, sig: 'typedef ' + label({ ...m, name: '' }) + ' ' + m.name, doc: docFor(T[start].s, T[Math.min(z, n - 1)].e) }); }
      i = z + 1; continue;
    }
    // GameStudio's own header writes functions as  EXT_var F(name)(args);
    if (k + 5 < n && is(k + 1, 'F') || is(k + 2, 'F') || is(k + 3, 'F')) {
      let f = k + 1; while (T[f].t !== 'F') f++;
      if (is(f + 1, '(') && T[f + 2].k === 'id' && is(f + 3, ')') && is(f + 4, '(')) {
        const q = close(f + 4), ty = T[k].t === 'EXT_var' ? 'var' : T[k].t, st = T.slice(k, f).filter(x => x.t === '*').length;
        const P = params(f + 5, q), nm = T[f + 2], z = is(q + 1, ';') ? q + 1 : q;
        out.symbols.push({ name: nm.t, kind: 'function', type: ty, stars: st, params: P, proto: true, s: nm.s, e: nm.e, ds: T[start].s, de: T[z].e, sig: ty + '*'.repeat(st) + ' ' + nm.t + '(' + P.map(label).join(', ') + ')', doc: docFor(T[start].s, T[z].e) });
        i = z + 1; continue;
      }
    }
    // function:  type* name ( ... )   { or ;
    let p = k, words = 0; while (p < n && (T[p].k === 'id' || T[p].t === '*')) { if (T[p].k === 'id' && !SKIP_WORDS.has(T[p].t)) words++; p++; }
    if (p > k && is(p, '(') && T[p - 1].k === 'id' && words >= 2 && !SKIP_WORDS.has(T[p - 1].t)) {
      const nm = T[p - 1], q = close(p), body = is(q + 1, '{') ? q + 1 : -1, end = body >= 0 ? close(body) : is(q + 1, ';') ? q + 1 : q;
      const P = params(p + 1, q), ty = T[k].t, st = T.slice(k, p).filter(x => x.t === '*').length;
      const sym = { name: nm.t, kind: ty === 'action' ? 'action' : 'function', type: ty, stars: st, params: P, proto: body < 0, s: nm.s, e: nm.e, ds: T[start].s, de: T[end].e, sig: ty + '*'.repeat(st) + ' ' + nm.t + '(' + P.map(label).join(', ') + ')', doc: docFor(T[start].s, body >= 0 ? T[q].e : T[end].e) };
      if (body >= 0) { sym.bs = T[body].s; sym.be = T[end].e; sym.locals = locals(body + 1, end); }
      out.symbols.push(sym); i = end + 1; continue;
    }
    // variables
    let z = k, brace = false;
    while (z < n && T[z].t !== ';' && T[z].k !== 'pp') {
      if (z > k && fresh(z)) break;
      if (T[z].k === 'p' && '{(['.includes(T[z].t)) { const b = T[z].t === '{'; z = close(z); if (b && !is(z + 1, ',') && !is(z + 1, ';')) { z++; brace = true; break; } }
      z++;
    }
    const d = declarators(k, z);
    if (d) for (const m of d.names) {
      if (TYPE_WORDS.has(m.name)) continue; // void (*SendPacket)(...) in the engine's headers
      const typ = T[k].t.startsWith('ENGINE_') ? engineType(T[k].t) : null;
      const y = typ ? { ...m, type: typ[0], stars: typ[1] } : m;
      const sym = { name: m.name, kind: 'variable', type: y.type, stars: y.stars, dims: m.dims, s: m.s, e: m.e, ds: T[start].s, de: T[Math.min(z, n - 1)].e, sig: label(y), doc: docFor(T[start].s, m.init !== undefined && is(m.init, '{') ? m.e : T[Math.min(z, n - 1)].e) };
      if (m.init !== undefined && is(m.init, '{')) { sym.is = T[m.init].s; sym.ie = T[close(m.init)].e; }
      out.symbols.push(sym);
    }
    // a macro alone on its line, or stray code: move on by one word
    i = d ? (brace ? z : z + 1) : start + 1;
  }

  function engineType(w) {
    const x = w.slice(7);
    return x === 'VAR' ? ['var', 0] : ['VECTOR', 'COLOR', 'ANGLE', 'EVENT'].includes(x) ? [x, 0] : x === '' ? null : [x, 1];
  }
  function locals(a, b) {
    const L = [], scope = [b];
    for (let k = a; k < b; k++) {
      const t = T[k];
      if (t.k === 'pp') { directive(t); continue; }
      if (t.t === '{' && t.k === 'p') { scope.push(close(k)); continue; }
      while (scope.length > 1 && k >= scope[scope.length - 1]) scope.pop();
      if (t.k !== 'id' || NOT_TYPES.has(t.t) && t.t !== 'struct') continue;
      const pv = k === a ? null : T[k - 1];
      const begins = !pv || pv.k === 'pp' || pv.t === ';' || pv.t === '{' || pv.t === '}' || pv.t === ')' || pv.t === ':' || (pv.t === '(' && k >= 2 && T[k - 2].t === 'for');
      if (!begins) continue;
      const mk = /^(SND|BMAP|MTL)_CREATE_STATIC$/.exec(t.t);
      if (mk && is(k + 1, '(') && T[k + 2].k === 'id') { const x = T[k + 2], ty = { SND: 'SOUND', BMAP: 'BMAP', MTL: 'MATERIAL' }[mk[1]]; L.push({ name: x.t, kind: 'local', type: ty, stars: 1, dims: '', s: x.s, e: x.e, ds: t.s, de: x.e, to: T[Math.min(scope[scope.length - 1], n - 1)].e, sig: ty + '* ' + x.t, doc: '' }); k = close(k + 1); continue; }
      let q = k; while (q < b && T[q].k === 'id' && (SKIP_WORDS.has(T[q].t) || T[q].t === 'struct')) q++;
      if (q >= b || T[q].k !== 'id') continue;
      let v = q + 1, st = 0; while (v < b && T[v].t === '*') { v++; st++; }
      if (v >= b || T[v].k !== 'id' || NOT_TYPES.has(T[v].t)) continue;
      const nx = T[v + 1]; if (!nx || !(';,=['.includes(nx.t)) || nx.k !== 'p') continue;
      if (st && !(TYPE_WORDS.has(T[q].t) || /^[A-Z]/.test(T[q].t) || nx.t !== '=' )) continue;
      let z = v; while (z < b && T[z].t !== ';' && T[z].k !== 'pp') { if (T[z].k === 'p' && '{(['.includes(T[z].t)) z = close(z); z++; }
      const d = declarators(k, Math.min(z, b));
      if (d) for (const m of d.names) L.push({ name: m.name, kind: 'local', type: m.type, stars: m.stars, dims: m.dims, s: m.s, e: m.e, ds: t.s, de: m.e, to: T[Math.min(scope[scope.length - 1], n - 1)].e, sig: label(m), doc: docFor(t.s, T[Math.min(z, n - 1)].e) });
      k = z;
    }
    return L;
  }
  return out;
}

module.exports = { scan, tokenize, TYPE_WORDS, SKIP_WORDS, NOT_TYPES };
