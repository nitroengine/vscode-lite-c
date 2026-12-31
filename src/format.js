'use strict';
// Tidies a script by changing only the space and the line breaks between its words: never a word, a comment or a string.
// Two steps: layout() puts the { and } on their lines and takes out extra empty lines, then spaces() does the rest.
// Gives a list of small changes, so the editor can keep the cursor where it is.
const { tokenize, TYPE_WORDS } = require('./scan');

const OPS = ['<<=', '>>=', '...', '==', '!=', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<', '>>', '++', '--', '->'];
const HEADS = new Set(['if', 'while', 'for', 'switch']), WORDS = new Set([...HEADS, 'else', 'do', 'return', 'case', 'goto', 'sizeof']);
const BINARY = new Set(['=', '==', '!=', '<', '>', '<=', '>=', '&&', '||', '+=', '-=', '*=', '/=', '%=', '|=', '&=', '^=', '<<', '>>', '<<=', '>>=', '/', '%', '|', '^', '?']);

// Words, with == and && as one, and the comments in between
function read(src) {
  const { tokens, comments } = tokenize(src), T = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]; if (t.k !== 'p') { T.push({ k: t.k, t: t.t, s: t.s, e: t.e }); continue; }
    let n = 1; for (const o of OPS) if (src.startsWith(o, t.s)) { n = o.length; break; }
    if (t.t.length > n) n = t.t.length;
    T.push({ k: 'p', t: src.substr(t.s, n), s: t.s, e: t.s + n }); while (i + 1 < tokens.length && tokens[i + 1].s < t.s + n) i++;
  }
  for (const c of comments) T.push({ k: 'c', line: c.line, t: src.slice(c.s, c.e), s: c.s, e: c.e });
  // spaces at the end of a line don't belong to the word, unless a \ in front of them would then join two lines
  for (const x of T) if (x.k === 'pp' || x.line) { const s = x.t.trimEnd(); if (s.length < x.t.length && !s.endsWith('\\')) { x.t = s; x.e = x.s + s.length; } }
  return T.sort((a, b) => a.s - b.s);
}
const operand = t => !!t && (t.k === 'num' || t.k === 'str' || (t.k === 'id' && !WORDS.has(t.t)) || t.t === ')' || t.t === ']');

// Which { ( [ has no partner, or null
function unclosed(T) {
  const L = [], saved = [];
  for (const t of T) {
    if (t.k === 'pp') { if (/^#\s*if/.test(t.t)) saved.push(L.slice()); else if (/^#\s*el/.test(t.t) && saved.length) L.splice(0, L.length, ...saved[saved.length - 1]); else if (/^#\s*endif/.test(t.t)) saved.pop(); continue; }
    if (t.k !== 'p') continue;
    if ('{(['.includes(t.t)) L.push(t); else if ('})]'.includes(t.t)) { const o = L.pop(); if (!o || '{(['.indexOf(o.t) !== '})]'.indexOf(t.t)) return o || t; }
  }
  return L[0] || null;
}

// How deep each line goes. Sets t.ind on words that begin a statement, t.head on the rest (the word their statement began with)
// inCase: case goes one step in from its switch. Otherwise right under it, like the C/C++ extension does
function depths(C, lineOf, inCase) {
  let S = [], paren = 0, first = null, head = null, ctl = null; const saved = [];
  const top = () => S[S.length - 1], inside = b => b.k === 'body' ? b.ind + 1 : b.ind + 1 + (b.label && inCase ? 1 : 0);
  const done = next => { first = null; head = null; ctl = null; while (S.length && top().k === 'body') { const b = S.pop(); if ((b.w === 'if' && next && next.t === 'else') || (b.w === 'do' && next && next.t === 'while')) { S.push({ ...b, k: 'again' }); return; } } };
  for (let i = 0; i < C.length; i++) {
    const t = C[i], next = C.slice(i + 1, i + 40).find(x => x.k !== 'pp'), same = (a, b) => lineOf(a.s) === lineOf(b.s);
    if (t.k === 'pp') {
      const keep = () => ({ S: S.map(x => ({ ...x })), paren, first, head, ctl });
      if (/^#\s*if/.test(t.t)) saved.push(keep()); else if (/^#\s*el/.test(t.t) && saved.length) { const z = saved[saved.length - 1]; S = z.S.map(x => ({ ...x })); ({ paren, first, head, ctl } = z); } else if (/^#\s*endif/.test(t.t)) saved.pop();
      continue;
    }
    if (!first && t.t !== '}') {
      const b = top(); let ind = b ? inside(b) : 0;
      if (b && b.k === 'again') { ind = b.ind; S.pop(); if (b.w === 'do') t.tail = true; }
      else if (b && b.k === 'body' && (t.t === '{' || (b.from && same(b.from, t)))) ind = b.ind;
      else if (b && b.sw && (t.t === 'case' || (t.t === 'default' && next && next.t === ':'))) ind = b.ind + (inCase ? 1 : 0);
      else if (b && b.k === 'block' && b.lab && (same(b.lab, t) || (t.t === '{' && C[i - 1] === b.lab))) ind = b.lab.ind;
      else if (b && b.sw && t.t === 'break' && C[i - 1].t === '}' && C[i - 1].open && C[i - 1].open.cased) ind = b.lab.ind; // case 1: { ... } break;
      first = t; t.ind = ind; head = null;
      if (t.k === 'id' && (HEADS.has(t.t) || t.t === 'else' || t.t === 'do') && !t.tail) ctl = t.t;
      if (ctl === 'else' || ctl === 'do') { S.push({ k: 'body', w: ctl, ind, from: t }); first = null; ctl = null; continue; }
    } else if (first && first !== t) { t.head = first; t.deep = paren; }
    if (t.k !== 'p') continue;
    if (t.t === '(' || t.t === '[') paren++;
    else if (t.t === ')' || t.t === ']') {
      paren = Math.max(0, paren - 1);
      if (!paren && ctl && t.t === ')') { const w = ctl, ind = first.ind, f = first; first = null; ctl = null; if (next && next.t === ';') { first = f; continue; } S.push({ k: 'body', w, ind, from: t }); }
    } else if (paren) continue;
    else if (t.t === '{') {
      const p = C.slice(0, i).reverse().find(x => x.k !== 'pp'), b = top(), init = !!p && (p.t === '=' || (!!b && b.init && (p.t === '{' || p.t === ',')));
      t.cased = !!b && !!b.sw && C[i - 1] === b.lab; t.init = !!init; t.body = b && b.k === 'body' ? b.w : ''; t.data = ['struct', 'typedef', 'union'].includes(first.t); S.push({ k: 'block', ind: first.ind, init, sw: !!b && b.k === 'body' && b.w === 'switch', first, open: t }); first = null;
    } else if (t.t === '}') {
      while (S.length && top().k !== 'block') S.pop();
      const b = S.pop(); if (!b) continue; t.open = b.open; b.open.close = t; t.ind = b.ind; first = null;
      const data = b.init || (next && ['struct', 'typedef', 'union'].includes(b.first.t));
      if (data && next && (next.t === ';' || next.t === ')' || next.k === 'id' && !b.init && same(t, next) || (next.t === ',' && !(top() && top().init)))) { first = b.first; continue; }
      if (next && next.t === ',' && top() && top().init) { first = b.first; continue; }
      if (next && next.t === ';' && same(t, next)) { first = b.first; continue; }
      done(next);
    } else if (t.t === ';') done(next);
    else if (t.t === ',' && top() && top().init) done(next);
    else if (t.t === ':' && first && (first.t === 'case' || first.t === 'default' || C[i - 1] === first)) { const b = top(); if (b && b.k === 'block') { if (b.sw && first.t !== t.t) b.label = b.label || first.t === 'case' || first.t === 'default'; b.lab = Object.assign(t, { ind: first.ind }); } first = null; }
  }
}

// The space between two words on one line. was = the space that is there now
function gap(a, b, was, ctx) {
  const one = was ? ' ' : '';
  if (a.k === 'c' || b.k === 'c') return b.k === 'c' && b.line && !was ? ' ' : was;
  if (a.k === 'pp' || b.k === 'pp') return was;
  const x = a.t, y = b.t;
  if (y === ';' || y === ',') return x === ';' && y === ';' ? one : '';
  if (x === ',') return ' ';
  if (x === ';') return y === ')' ? '' : ' ';
  if (x === '.' || x === '->' || y === '.' && b.k === 'p' || y === '->') return '';
  if (x === '{' || y === '}') return x === '{' && y === '}' ? one : was || !ctx.data ? ' ' : '';
  if (y === '{') return x === '(' ? '' : ' ';
  if (x === '}') return y === ')' ? '' : ' ';
  if (x === '(' || x === '[' || y === ')' || y === ']') return '';
  if (a.k === 'id' && WORDS.has(x)) return x === 'sizeof' && y === '(' ? '' : ' ';
  if (y === '[') return '';
  if (y === '(') return a.k === 'id' ? (ctx.isType(x) || x === 'return' ? one : '') : a.unary ? '' : a.op ? ' ' : one;
  if (y === ':') return ctx.label ? '' : ' ';
  if (x === ':') return ' ';
  if (b.post) return '';
  if (a.unary) return '';
  if (a.star || b.star) return one; // ENTITY* ent and ENTITY *ent are both fine
  if (a.op || b.op) return ' ';
  if (a.k !== 'p' && b.k !== 'p') return a.k === 'str' || b.k === 'str' ? one : ' ';
  return a.head_end ? ' ' : one;
}

// Says what each sign is: between two values, in front of one, behind one, or the star of a pointer
function signs(C, isType) {
  const open = [];
  for (let i = 0; i < C.length; i++) {
    const t = C[i], a = C[i - 1], b = C[i + 1]; if (t.k !== 'p') continue;
    if (t.t === '(') open.push(i);
    else if (t.t === ')') { const o = open.pop(); if (o === undefined) continue; const w = C[o - 1]; if (w && w.k === 'id' && HEADS.has(w.t)) t.head_end = true; const q = C.slice(o + 1, i); if (q.length && isType(q[0].t) && q.every(z => z.k === 'id' || z.t === '*') && !(w && w.k === 'id' && !WORDS.has(w.t))) t.cast = true;
      if (b && b.t === '{' && w && w.k === 'id' && !WORDS.has(w.t)) for (let j = o + 2; j < i - 1; j++) if (C[j].t === '*' && C[j - 1].k === 'id' && C[j + 1].k === 'id' && ['(', ','].includes(C[j - 2].t)) { C[j].op = false; C[j].star = true; } // function f(THING *t) {  isn't a sum
    }
    else if (BINARY.has(t.t)) t.op = true;
    else if (t.t === '!' || t.t === '~') t.unary = true;
    else if (t.t === '++' || t.t === '--') { if (operand(a) && !a.head_end && !a.cast) t.post = true; else t.unary = true; }
    else if (t.t === '+' || t.t === '-') { if (operand(a) && !a.cast && !a.head_end) t.op = true; else t.unary = true; }
    else if (t.t === '*' || t.t === '&') {
      if (!a || !operand(a) || a.cast || a.head_end) { if (a && a.star) t.star = true; else t.unary = true; }
      else if (t.t === '*' && a.k === 'id' && (isType(a.t) || !b || b.t === ')' || b.t === ',' || b.t === '*')) t.star = true;
      else if (t.t === '*' && a.k === 'id' && b.k === 'id' && (!C[i - 2] || [';', '{', '}'].includes(C[i - 2].t) || C[i - 2].k === 'pp' || C[i - 2].t === 'static')) t.star = true; // a type we haven't seen:  THING* x
      else t.op = true;
    }
  }
}

const linesOf = src => { const starts = [0]; for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1); return o => { let lo = 0, hi = starts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (starts[m] <= o) lo = m + 1; else hi = m; } return lo - 1; }; };

// Where the lines break. braces: 'newLine', 'sameLine' or 'keep'. A block that is all on one line stays on it, and so do lists of values
function layout(src, braces, inCase) {
  const T = read(src), C = T.filter(t => t.k !== 'c'), lineOf = linesOf(src), eol = /\r\n/.test(src) ? '\r\n' : '\n', want = new Map(); depths(C, lineOf, inCase);
  T.forEach((t, i) => { t.i = i; }); const line = t => lineOf(t.s), lineEnd = t => lineOf(t.e), next = t => T[t.i + 1], before = t => T[t.i - 1];
  if (braces !== 'keep') C.forEach((o, j) => {
    if (o.k !== 'p' || o.t !== '{' || o.init === undefined || (o.close && line(o.close) === line(o))) return;
    // PANEL* p = { pos_x = 1; }  goes like a block, a list of values with commas stays as it is
    const a = before(o), p = C[j - 1], panel = o.init && p.t === '=' && !!o.close && C.slice(j, C.indexOf(o.close, j)).some(x => x.t === ';'); if (o.init && !panel) return;
    const n = next(o), c = o.close, owned = p && (p.t === ')' || panel || (p.k === 'id' && p.t !== ':'));
    if (braces === 'newLine') { if (a && lineEnd(a) === line(o)) { want.set(o.i, 1); if (n && n.k === 'c' && line(n) === line(o)) want.set(n.i, 0); } }
    else if (owned && a === p && lineEnd(a) !== line(o)) want.set(o.i, 0);
    if (n && n.k !== 'c' && line(n) === line(o)) want.set(n.i, 1);
    if (!c) return;
    const z = before(c), y = next(c), then = C[C.indexOf(c, j) + 1]; if (z && lineEnd(z) === line(c)) want.set(c.i, 1);
    if (!y || y.k === 'c' || y.k === 'pp') return;
    const joined = y.t === 'else' || (y.t === 'while' && o.body === 'do');
    if (joined && braces === 'sameLine') { if (line(y) !== line(c)) want.set(y.i, 0); }
    else if (line(y) === line(c) && !(y.t === 'while' && o.body === 'do') && !o.data && ![';', ',', ')'].includes(y.t) && then) want.set(y.i, 1);
  });
  const edits = [];
  for (let i = 0; i <= T.length; i++) {
    const a = T[i - 1], b = T[i], s = a ? a.e : 0, e = b ? b.s : src.length, was = src.slice(s, e), n = was.split('\n').length - 1; if (a && a.t.endsWith('\\')) continue; // a \ holds on to the line after it
    let to = Math.min(n, !a ? 0 : !b || (a.t === '{' && a.k === 'p') || (b.t === '}' && b.k === 'p') ? 1 : 2);
    if (want.has(i)) to = want.get(i) ? Math.max(1, to) : 0; else if (to === n) continue;
    const text = to ? eol.repeat(to) + (n ? was.slice(was.lastIndexOf('\n') + 1) : '') : a && b ? ' ' : n ? was.slice(was.lastIndexOf('\n') + 1) : was; if (text !== was) edits.push({ s, e, text });
  }
  return apply(src, edits);
}

// src: the script. opt: { tab: how wide, spaces: true for spaces, braces: see layout, indentCase: see depths, isType: name => true when it's a type }
// Gives { edits: [{ s, e, text }] }, or { refused: words, at }
function format(src, opt) {
  const T = read(src), bad = unclosed(T.filter(t => t.k !== 'c')); if (bad) return { refused: 'the ' + bad.t + ' has no partner', at: bad.s };
  const mid = layout(src, opt.braces || 'newLine', opt.indentCase), r = spaces(mid, opt), no = { refused: 'tidying would have changed the code', at: 0 }; if (!r.edits) return no;
  // the promise: the same words and comments as before
  const out = apply(mid, r.edits), A = read(out); if (A.length !== T.length || !A.every((x, i) => x.k === T[i].k && (x.k === 'c' ? squeeze(x.t) === squeeze(T[i].t) : x.t === T[i].t))) return no;
  return { edits: changes(src, T, out, A) };
}
// The smallest changes from one text to the other, both with the same words
function changes(src, T, out, A) {
  const edits = [], small = (s, a, b) => {
    if (a === b) return; const x = a.split('\n'), y = b.split('\n');
    if (x.length === y.length && x.length > 1) { let at = s; x.forEach((l, i) => { small(at, l, y[i]); at += l.length + 1; }); return; }
    let p = 0, q = 0; while (p < a.length && p < b.length && a[p] === b[p]) p++; if (a[p - 1] === '\r') p--;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++; if (a[a.length - q] === '\n' && a[a.length - q - 1] === '\r') q--;
    edits.push({ s: s + p, e: s + a.length - q, text: b.slice(p, b.length - q) });
  };
  for (let i = 0; i <= T.length; i++) { const p = T[i - 1], n = T[i], v = A[i - 1], w = A[i]; small(p ? p.e : 0, src.slice(p ? p.e : 0, n ? n.s : src.length), out.slice(v ? v.e : 0, w ? w.s : out.length)); if (n) small(n.s, src.slice(n.s, n.e), out.slice(w.s, w.e)); }
  return edits;
}

// The space in front of each line and between the words of a line
function spaces(src, opt) {
  const T = read(src), C = T.filter(t => t.k !== 'c'), tab = opt.tab || 4, isType = n => TYPE_WORDS.has(n) || (!!opt.isType && opt.isType(n));
  const starts = [0]; for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineOf = o => { let lo = 0, hi = starts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (starts[m] <= o) lo = m + 1; else hi = m; } return lo - 1; };
  const wide = (s, at) => { let n = at || 0; for (const c of s) n = c === '\t' ? n + tab - n % tab : n + 1; return n; };
  const white = n => opt.spaces ? ' '.repeat(n) : '\t'.repeat(Math.floor(n / tab)) + ' '.repeat(n % tab);
  signs(C, isType); depths(C, lineOf, opt.indentCase);
  const edits = [], put = (s, e, text) => { if (src.slice(s, e) !== text) edits.push({ s, e, text }); };
  const now = new Map(); // line -> how far in it was, and is now
  const data = [], label = { on: false };
  let prev = null, changed = false, k = 0;
  for (let i = 0; i < T.length; i++) {
    const t = T[i], from = prev ? prev.e : 0, between = src.slice(from, t.s), nl = between.lastIndexOf('\n'), fresh = !prev || nl >= 0;
    if (t.k !== 'c') k++; // C[k] = the next word that isn't a comment
    if (fresh) {
      // spaces at the ends of the lines in between
      for (const m of between.matchAll(/[ \t\f]+(?=\r?\n)/g)) put(from + m.index, from + m.index + m[0].length, '');
      const ls = from + nl + 1, old = wide(src.slice(ls, t.s)); let to = old; changed = false;
      if (t.k !== 'pp') {
        let w = t; if (t.k === 'c') { let j = k; while (C[j] && C[j].k === 'pp') j++; w = C[j]; }
        if (!w) to = 0;
        else if (w.ind !== undefined) to = (w.ind + (t.k === 'c' && w.t === '}' ? 1 : 0)) * tab;
        else if (w.head) {
          const h = now.get(lineOf(w.head.s)) || { old: 0, to: 0 }; let more = Math.max(0, old - h.old);
          if (w.t === '{' || ((w.t === ')' || w.t === ']') && w.deep === 1)) more = 0; else if (!more && w.deep) more = tab;
          to = h.to + more;
        }
        put(ls, t.s, white(to));
      }
      now.set(lineOf(t.s), { old, to });
      if (t.k === 'c' && !t.line && to !== old) for (let q = src.indexOf('\n', t.s); q >= 0 && q < t.e; q = src.indexOf('\n', q + 1)) { const m = /^[ \t]*/.exec(src.slice(q + 1, t.e))[0]; if (/^\r?\n/.test(src.slice(q + 1 + m.length, t.e)) || q + 1 + m.length >= t.e) continue; put(q + 1, q + 1 + m.length, white(Math.max(0, wide(m) + to - old))); }
    } else {
      let g; const inner = data[data.length - 1];
      if (t.k === 'c' && t.line && between && changed) {
        // a remark behind the code stays in its column if there's room
        const L = lineOf(t.s), p = now.get(L), at = wide(src.slice(starts[L], t.s)), end = newEnd(L); g = between === ' ' || !p ? ' ' : ' '.repeat(Math.max(1, at + p.to - p.old - end));
      } else { g = gap(prev, t, between, { isType, label: label.on, data: !!inner }); if (!g && between && glues(prev, t)) g = ' '; }
      if (g !== between) { put(from, t.s, g); changed = true; }
    }
    if (t.k !== 'c' && t.k !== 'pp') {
      if (t.ind !== undefined) { const n = C[k]; label.on = t.t === 'case' || t.t === 'default' || (t.k === 'id' && !!n && n.t === ':'); }
      if (t.t === ':') label.on = false;
      if (t.t === '{') { const p = C[k - 2]; data.push(!!p && (p.t === '=' || p.t === ',' || p.t === '{' && data[data.length - 1])); } else if (t.t === '}') data.pop();
    }
    prev = t;
  }
  const tail = prev ? prev.e : 0; for (const m of src.slice(tail).matchAll(/[ \t\f]+(?=\r?\n|$)/g)) put(tail + m.index, tail + m.index + m[0].length, '');
  function newEnd(L) { const a = starts[L]; let out = '', at = a; for (const x of edits) if (x.s >= a) { out += src.slice(at, x.s) + x.text; at = x.e; } return wide(out + src.slice(at, prev.e)); }
  // the promise: the same words, comments and lines as before
  const after = apply(src, edits), A = read(after), same = A.length === T.length && A.every((x, i) => x.k === T[i].k && (x.k === 'c' ? squeeze(x.t) === squeeze(T[i].t) : x.t === T[i].t)) && lines(after) === lines(src);
  return same ? { edits } : { refused: 'tidying would have changed the code', at: 0 };
}
const squeeze = s => s.replace(/\s+/g, ' ').trim(), lines = s => s.split('\n').length;
// Two words that would become another one without the space:  a - -b
const glues = (a, b) => { const T = read(a.t + b.t); return T.length !== 2 || T[0].t !== a.t; };
function apply(src, edits) { let out = '', at = 0; for (const x of edits) { out += src.slice(at, x.s) + x.text; at = x.e; } return out + src.slice(at); }
module.exports = { format, apply };
