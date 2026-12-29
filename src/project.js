'use strict';
// Knows every script of a project plus GameStudio's headers, and answers the questions the editor asks.
const fs = require('fs'), path = require('path');
const { scan, TYPE_WORDS } = require('./scan');
const { readHelp, toMarkdown } = require('./helpdb');

const PARTS = { PANEL: { digits: 'digits(x, y, len*format, font, factor, var);', window: 'window(x, y, dx, dy, bmap, var_x, var_y);', button: 'button(x, y, bmapOn, bmapOff, bmapOver, functionOn, functionOff, functionOver);', button_toggle: 'button_toggle(x, y, bmapOn, bmapOff, bmapOver, bmapOverOn, functionOn, functionOff, functionOver);', button_radio: 'button_radio(x, y, bmapOn, bmapOff, bmapOver, bmapOverOn, functionOn, functionOff, functionOver);', hslider: 'hslider(x, y, len, bmap, min, max, var);', vslider: 'vslider(x, y, len, bmap, min, max, var);', hbar: 'hbar(x, y, len, bmap, factor, var);', vbar: 'vbar(x, y, len, bmap, factor, var);' }, TEXT: { string: 'string("...");' } };
const KEYWORDS = ['if', 'else', 'while', 'do', 'for', 'switch', 'case', 'default', 'break', 'continue', 'return', 'goto', 'sizeof', 'typedef', 'struct', 'static', 'extern', 'const', 'breakpoint'];

const readText = f => { const b = fs.readFileSync(f), t = b.toString('utf8'); return t.includes('\ufffd') ? b.toString('latin1') : t.replace(/^\ufeff/, ''); };
const key = f => process.platform === 'win32' ? f.toLowerCase() : f;

// Finds a file without minding capitals, as Windows does
function findFile(dir, rel) {
  const p = path.join(dir, rel.replace(/[\\/]+/g, path.sep));
  if (fs.existsSync(p)) return p;
  let at = dir;
  for (const part of rel.split(/[\\/]+/)) {
    if (part === '.' || part === '') continue;
    if (part === '..') { at = path.dirname(at); continue; }
    let L; try { L = fs.readdirSync(at); } catch (e) { return null; }
    const hit = L.find(x => x.toLowerCase() === part.toLowerCase()); if (!hit) return null;
    at = path.join(at, hit);
  }
  try { return fs.statSync(at).isFile() ? at : null; } catch (e) { return null; }
}

function findGameStudio() {
  const roots = [], home = require('os').homedir();
  for (const v of ['ProgramFiles(x86)', 'ProgramFiles', 'ProgramW6432']) if (process.env[v]) roots.push(process.env[v]);
  if (process.platform === 'win32') for (const d of 'CDEFG') roots.push(d + ':\\', d + ':\\Program Files (x86)', d + ':\\Program Files');
  else { let L = []; try { L = fs.readdirSync(home); } catch (e) { /* none */ } for (const x of L) if (/^\.wine/.test(x)) roots.push(path.join(home, x, 'drive_c'), path.join(home, x, 'drive_c/Program Files (x86)'), path.join(home, x, 'drive_c/Program Files')); }
  for (const name of ['GStudio8', 'GStudio7']) for (const r of roots) if (isGameStudio(path.join(r, name))) return path.join(r, name);
  return null;
}
const isGameStudio = d => !!d && fs.existsSync(path.join(d, 'include', 'acknex.h'));

class Project {
  constructor() { this.files = new Map(); this.gs = null; this.help = new Map(); this.stamp = 0; this.tables = null; }

  setGameStudio(dir) {
    for (const [k, f] of this.files) if (f.engine) this.files.delete(k);
    this.help = new Map(); this.gs = isGameStudio(dir) ? dir : null; this.touch();
    if (!this.gs) return false;
    this.header('acknex.h');
    try { this.help = readHelp(fs.readFileSync(path.join(this.gs, '3DGSCommands.db'))); } catch (e) { /* no help file: signatures still work */ }
    for (const f of [...this.files.values()]) if (!f.engine) this.follow(f);
    return true;
  }
  touch() { this.stamp++; this.tables = null; }
  header(name, from) {
    if (!this.gs) return null;
    const p = (from && findFile(path.dirname(from), name)) || findFile(path.join(this.gs, 'include'), name) || findFile(path.join(this.gs, 'code'), name);
    if (!p) return null;
    if (!this.files.has(key(p)) && /\.(h|c)$/i.test(p)) this.set(p, null, true);
    return p;
  }
  set(file, text, engine) {
    if (text === null || text === undefined) { try { text = readText(file); } catch (e) { return null; } }
    const old = this.files.get(key(file)); if (old && old.text === text) return old;
    const f = { path: file, text, engine: engine || (old && old.engine) || !!(this.gs && key(file).startsWith(key(path.join(this.gs, 'include')))), ...scan(text) };
    this.files.set(key(file), f); this.touch(); this.follow(f); return f;
  }
  follow(f) { for (const x of f.includes) { x.path = this.resolve(f, x.name); } }
  resolve(f, name) {
    const near = findFile(path.dirname(f.path), name);
    if (near) { if (!this.files.has(key(near)) && /\.(h|c|wdl)$/i.test(near)) this.set(near, null, f.engine); return near; }
    for (const g of [f, ...this.files.values()]) for (const p of g.paths) { if (g.engine || p.includes('%')) continue; const q = findFile(path.resolve(path.dirname(g.path), p.replace(/\\/g, '/')), name); if (q) { if (!this.files.has(key(q))) this.set(q, null); return q; } }
    const h = this.header(name); if (h) return h;
    for (const g of this.files.values()) if (!g.engine && path.basename(g.path).toLowerCase() === path.basename(name.replace(/\\/g, '/')).toLowerCase()) return g.path;
    return null;
  }
  remove(file) { if (this.files.delete(key(file))) this.touch(); }
  get(file) { return this.files.get(key(file)); }

  table() {
    if (this.tables) return this.tables;
    const byName = new Map(), structs = new Map(), aliases = new Map(), skills = new Map();
    for (const f of this.files.values()) {
      for (const s of f.symbols) {
        s.file = f; const L = byName.get(s.name); if (L) L.push(s); else byName.set(s.name, [s]);
        // #define health skill[5]   makes "health" a member of whatever has skill[]
        if (s.kind === 'macro' && !s.params) { const m = /^(\w+)\s*(\[[^\]]*\])?$/.exec(s.body); if (m && !/^\d/.test(m[1])) skills.set(s.name, { to: m[1], sym: s, index: !!m[2] }); }
      }
      for (const k in f.structs) if (!structs.has(k) || f.structs[k].length) { structs.set(k, f.structs[k]); for (const m of f.structs[k]) m.file = f; }
      for (const k in f.aliases) aliases.set(k, f.aliases[k]);
    }
    const rank = s => (s.kind === 'macro' && !s.params && s.body === s.name ? 9 : 0) + (s.proto ? 2 : 0);
    for (const L of byName.values()) if (L.length > 1) L.sort((a, b) => rank(a) - rank(b));
    return this.tables = { byName, structs, aliases, skills };
  }
  scopeAt(f, off) { return f.symbols.find(s => s.bs !== undefined && off > s.bs && off < s.be) || f.symbols.find(s => s.params && s.kind !== 'macro' && off >= s.ds && off <= s.de); }
  localsAt(f, off) {
    const fn = this.scopeAt(f, off); if (!fn) return [];
    return [...(fn.locals || []).filter(l => off >= l.s && off <= l.to), ...fn.params.filter(p => p.name).map(p => ({ ...p, kind: 'parameter', sig: (p.type + '*'.repeat(p.stars) + ' ' + p.name).trim(), doc: '', file: f }))].map(l => { l.file = f; return l; });
  }
  lookup(f, off, name) {
    const L = this.localsAt(f, off).filter(x => x.name === name); if (L.length) return [L[L.length - 1]];
    return this.table().byName.get(name) || [];
  }
  membersOf(type) {
    const t = this.table(); let n = 0;
    while (type && !t.structs.has(type) && n++ < 9) { const a = t.aliases.get(type), k = t.skills.get(type); if (a) type = a.type; else if (k && !k.index) type = k.to; else break; }
    return t.structs.get(type) || null;
  }
  member(type, name) {
    const M = this.membersOf(type); if (!M) return null;
    let m = M.find(x => x.name === name), n = 0, nm = name; if (m) return m;
    const sk = this.table().skills; let first = null;
    while (sk.has(nm) && n++ < 5) { const a = sk.get(nm); first = first || a.sym; nm = a.to; m = M.find(x => x.name === nm); if (m) return { ...m, name, alias: first, dims: a.index ? '' : m.dims }; }
    return null;
  }
  // Index of the last token that starts before off
  tokenBefore(f, off) { const T = f.tokens; let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m].s < off) lo = m + 1; else hi = m; } return lo - 1; }
  // Type of the expression that ends at token k, for  a.b->c[2].|   and   func(x).|   and  ((ENTITY*)p).|
  typeEnding(f, k) {
    const T = f.tokens; let t = T[k]; if (!t) return null;
    let index = 0;
    while (t && t.t === ']') { let d = 0; while (k >= 0) { if (T[k].t === ']') d++; else if (T[k].t === '[' && --d === 0) break; k--; } k--; index++; t = T[k]; }
    if (!t) return null;
    if (t.t === ')') {
      const end = k; let d = 0; while (k >= 0) { if (T[k].t === ')') d++; else if (T[k].t === '(' && --d === 0) break; k--; }
      if (k > 0 && T[k - 1].k === 'id' && !['if', 'while', 'return', 'for', 'switch'].includes(T[k - 1].t)) {
        const s = this.lookup(f, T[k - 1].s, T[k - 1].t)[0]; return s && s.type ? { type: s.type } : null;
      }
      // a cast inside brackets, or plain brackets
      if (T[k + 1] && T[k + 1].t === '(' && T[k + 2] && T[k + 2].k === 'id' && T[k + 3] && T[k + 3].t === '*') return { type: T[k + 2].t };
      return end - 1 > k ? this.typeEnding(f, end - 1) : null;
    }
    if (t.k !== 'id') return null;
    const p = T[k - 1];
    if (p && (p.t === '.' || p.t === '->')) { const o = this.typeEnding(f, k - 2); const m = o && this.member(o.type, t.t); return m ? { type: m.type, sym: m } : null; }
    const s = this.lookup(f, t.s, t.t)[0]; if (!s) return null;
    if (s.kind === 'macro') { const q = /^\(*\s*(?:\(\s*(\w+)\s*\*\s*\))?\s*(\w+)\s*\)*$/.exec(s.body || ''); if (!q) return null; if (q[1]) return { type: q[1] }; const z = this.lookup(f, t.s, q[2])[0]; return z && z !== s && z.type ? { type: z.type } : null; }
    return s.type ? { type: s.type, sym: s } : null;
  }
  initAt(f, off) { return f.symbols.find(s => s.is !== undefined && off > s.is && off < s.ie); }

  // What the word at this place is
  resolveAt(f, off) {
    const k = this.tokenBefore(f, off + 1), t = f.tokens[k]; if (!t || off > t.e) return null;
    if (t.k === 'pp') { const inc = f.includes.find(x => off >= x.s && off <= x.e); if (inc) return { include: inc, s: inc.s, e: inc.e }; const w = this.wordAt(f.text, off); return w ? { ...w, syms: this.lookup(f, off, w.name) } : null; }
    if (t.k !== 'id') { const c = f.tokens[k - 1]; return c && c.k === 'id' && c.e === off ? this.resolveAt(f, off - 1) : null; }
    const p = f.tokens[k - 1];
    if (p && (p.t === '.' || p.t === '->')) { const o = this.typeEnding(f, k - 2), m = o && this.member(o.type, t.t); return { name: t.t, s: t.s, e: t.e, syms: m ? [m] : [], owner: o ? o.type : '', isMember: true }; }
    const st = f.symbols.find(s => s.members && off >= s.ds && off <= s.de), own = st && st.members.find(m => m.s === t.s); if (own) return { name: t.t, s: t.s, e: t.e, syms: [Object.assign(own, { file: f })], owner: st.name, isMember: true };
    const init = this.initAt(f, off);
    if (init && p && (p.t === '{' || p.t === ';' || p.t === ')')) { const m = this.member(init.type, t.t); if (m) return { name: t.t, s: t.s, e: t.e, syms: [m], owner: init.type, isMember: true }; if (PARTS[init.type] && PARTS[init.type][t.t]) return { name: t.t, s: t.s, e: t.e, syms: [], part: PARTS[init.type][t.t] }; }
    return { name: t.t, s: t.s, e: t.e, syms: this.lookup(f, off, t.t) };
  }
  wordAt(text, off) { let s = off, e = off; while (s > 0 && /\w/.test(text[s - 1])) s--; while (e < text.length && /\w/.test(text[e])) e++; return e > s && !/\d/.test(text[s]) ? { name: text.slice(s, e), s, e } : null; }
  helpFor(name) { const h = this.help.get(name); if (!h) return null; if (h.md === undefined) h.md = toMarkdown(h.html); return h; }
  inCommentOrString(f, off) {
    if (f.comments.some(c => off > c.s && (off < c.e || (c.line && off === c.e)))) return true;
    const t = f.tokens[this.tokenBefore(f, off)]; return !!t && t.k === 'str' && off < t.e;
  }
  // The call whose brackets the cursor is in
  callAt(f, off) {
    const T = f.tokens; let k = this.tokenBefore(f, off), d = 0, arg = 0;
    for (let n = 0; k >= 0 && n < 4000; k--, n++) {
      const t = T[k].t; if (T[k].k === 'str' || T[k].k === 'pp') continue;
      if (t === ')' || t === ']') d++;
      else if (t === '[') { if (d) d--; }
      else if (t === '(') { if (d) { d--; continue; } const q = T[k - 1]; if (q && q.k === 'id' && !KEYWORDS.includes(q.t)) return { name: q.t, tok: q, k: k - 1, arg }; arg = 0; }
      else if (t === ',' && !d) arg++;
      else if (t === ';' || t === '{' || t === '}') return null;
    }
    return null;
  }
}
module.exports = { Project, findGameStudio, isGameStudio, findFile, readText, PARTS, KEYWORDS, TYPE_WORDS };
