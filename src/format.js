'use strict';
// Tidies a script by changing only the space between its words: never a word, a comment, a string or a line break.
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
function depths(C, lineOf) {
  let S = [], paren = 0, first = null, head = null, ctl = null; const saved = [];
  const top = () => S[S.length - 1], inside = b => b.k === 'body' ? b.ind + 1 : b.ind + 1 + (b.label ? 1 : 0);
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
      else if (b && b.sw && (t.t === 'case' || (t.t === 'default' && next && next.t === ':'))) ind = b.ind + 1;
      else if (b && b.k === 'block' && b.lab && same(b.lab, t)) ind = b.lab.ind;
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
      S.push({ k: 'block', ind: first.ind, init, sw: !!b && b.k === 'body' && b.w === 'switch', first, open: t }); first = null;
    } else if (t.t === '}') {
      while (S.length && top().k !== 'block') S.pop();
      const b = S.pop(); if (!b) continue; t.ind = b.ind; first = null;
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
    else if (t.t === ')') { const o = open.pop(); if (o === undefined) continue; const w = C[o - 1]; if (w && w.k === 'id' && HEADS.has(w.t)) t.head_end = true; const q = C.slice(o + 1, i); if (q.length && isType(q[0].t) && q.every(z => z.k === 'id' || z.t === '*') && !(w && w.k === 'id' && !WORDS.has(w.t))) t.cast = true; }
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

// src: the script. opt: { tab: how wide, spaces: true for spaces, isType: name => true when it's a type }
// Gives { edits: [{ s, e, text }] }, or { refused: words, at }
function format(src, opt) {
  const T = read(src), C = T.filter(t => t.k !== 'c'), tab = opt.tab || 4, isType = n => TYPE_WORDS.has(n) || (!!opt.isType && opt.isType(n));
  const bad = unclosed(C); if (bad) return { refused: 'the ' + bad.t + ' has no partner', at: bad.s };
  const starts = [0]; for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1);
  const lineOf = o => { let lo = 0, hi = starts.length; while (lo < hi) { const m = (lo + hi) >> 1; if (starts[m] <= o) lo = m + 1; else hi = m; } return lo - 1; };
  const wide = (s, at) => { let n = at || 0; for (const c of s) n = c === '\t' ? n + tab - n % tab : n + 1; return n; };
  const white = n => opt.spaces ? ' '.repeat(n) : '\t'.repeat(Math.floor(n / tab)) + ' '.repeat(n % tab);
  signs(C, isType); depths(C, lineOf);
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
