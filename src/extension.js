'use strict';
const vscode = require('vscode'), path = require('path'), fs = require('fs');
const { check } = require('./check');
const runner = require('./run');
const { format } = require('./format');
const { Project, findGameStudio, isGameStudio, PARTS, KEYWORDS } = require('./project');

const LANG = 'lite-c', SCRIPTS = '**/*.{c,h,wdl,C,H,WDL}', SKIP = '**/{node_modules,.git,acknex_cache}/**';
const K = vscode.CompletionItemKind, S = vscode.SymbolKind;
const ITEM = { macro: K.Constant, struct: K.Struct, type: K.Struct, function: K.Function, action: K.Event, variable: K.Variable, local: K.Variable, parameter: K.Variable, member: K.Field, method: K.Method };
const SYM = { macro: S.Constant, struct: S.Struct, type: S.Struct, function: S.Function, action: S.Event, variable: S.Variable };
const LEGEND = new vscode.SemanticTokensLegend(['type', 'function', 'variable', 'parameter', 'property', 'macro', 'enumMember', 'member'], ['defaultLibrary', 'readonly']);
const usesAcknex = t => /^[ \t]*#include[ \t]*[<"](acknex|litec|default|strio|ackphysx|acknet)\.[hc][>"]/im.test(t);

const project = new Project(), switched = new Set();
let status, ready = Promise.resolve(), isLiteC = false;

const cfg = () => vscode.workspace.getConfiguration('lite-c');
const scriptDoc = d => d.uri.scheme === 'file' && /\.(c|h|wdl)$/i.test(d.fileName);
const fileOf = doc => project.set(doc.uri.fsPath || doc.fileName, doc.getText());
const range = (f, s, e) => { const p = o => { const a = f.text.lastIndexOf('\n', o - 1); let line = 0; for (let i = f.text.indexOf('\n'); i >= 0 && i < o; i = f.text.indexOf('\n', i + 1)) line++; return new vscode.Position(line, o - a - 1); }; return new vscode.Range(p(s), p(e)); };
const place = (f, s) => new vscode.Location(vscode.Uri.file(f.path), range(f, s.s, s.e));

function docText(s, name, short) {
  const md = new vscode.MarkdownString();
  if (s) md.appendCodeblock(s.sig + (s.owner ? '   // in ' + s.owner : ''), LANG);
  const own = s && s.file && !s.file.engine, h = !short && (!s || (s.file && s.file.engine)) ? project.helpFor(name) : null;
  if (s && s.alias) md.appendMarkdown('`' + name + '` stands for `' + s.alias.body + '`\n\n');
  if (s && s.doc && (!h || s.owner)) md.appendMarkdown(s.doc.replace(/([\\`*_{}\[\]<>#|~])/g, '\\$1').replace(/\r?\n/g, '  \n') + '\n\n');
  if (own && s.kind !== 'local' && s.kind !== 'parameter') md.appendMarkdown('*' + path.basename(s.file.path).replace(/([_*])/g, '\\$1') + '*\n\n');
  // the manual page only for the engine's own words, not for one of yours with the same name
  if (h) md.appendMarkdown((s ? '---\n' : '') + h.md);
  return md;
}

// Marks for what GameStudio's compiler refuses. Not for old .wdl scripts, and not for GameStudio's own files.
const timers = new Map(); let marks;
function mark(doc) {
  const k = doc.uri.toString(); clearTimeout(timers.get(k)); timers.delete(k);
  if (doc.isClosed || doc.languageId !== LANG || /\.wdl$/i.test(doc.fileName) || !project.gs || !cfg().get('warnings')) { marks.delete(doc.uri); return; }
  const f = fileOf(doc); if (f.engine) { marks.delete(doc.uri); return; }
  marks.set(doc.uri, check(project, f).map(m => { const d = new vscode.Diagnostic(new vscode.Range(doc.positionAt(m.s), doc.positionAt(m.e)), m.message, m.warn ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Error); d.source = 'Lite-C'; return d; }));
}
const markSoon = doc => { if (doc.languageId !== LANG) return; const k = doc.uri.toString(); clearTimeout(timers.get(k)); timers.set(k, setTimeout(() => mark(doc), 500)); };
const markAll = () => vscode.workspace.textDocuments.forEach(markSoon);

async function loadFolder() {
  const L = await vscode.workspace.findFiles(SCRIPTS, SKIP, 3000);
  for (const u of L) { if (project.get(u.fsPath)) continue; let st; try { st = fs.statSync(u.fsPath); } catch (e) { continue; } if (st.size < 3e6) project.set(u.fsPath, null); }
  isLiteC = [...project.files.values()].some(f => !f.engine && usesAcknex(f.text));
}
async function start(ask) {
  const set = cfg().get('gameStudioFolder'), dir = isGameStudio(set) ? set : findGameStudio();
  project.setGameStudio(dir); await loadFolder();
  status.text = dir ? 'GameStudio' : '$(warning) GameStudio?'; status.tooltip = dir ? 'GameStudio: ' + dir : "GameStudio wasn't found. Click to choose its folder."; status.command = 'lite-c.chooseGameStudio';
  if (!dir && ask && isLiteC) vscode.window.showWarningMessage("Lite-C couldn't find GameStudio. Choose its folder to get the engine's functions and help.", 'Choose folder').then(x => x && chooseGameStudio());
}
async function chooseGameStudio() {
  const r = await vscode.window.showOpenDialog({ canSelectFolders: true, canSelectFiles: false, openLabel: 'Use this folder', title: 'Choose your GameStudio folder (the one with "include" in it)' });
  if (!r) return;
  if (!isGameStudio(r[0].fsPath)) { vscode.window.showErrorMessage("That folder has no include\\acknex.h in it, so it isn't GameStudio's main folder."); return; }
  await cfg().update('gameStudioFolder', r[0].fsPath, vscode.ConfigurationTarget.Global);
}
// .c files belong to the C language in VS Code. In a GameStudio project they are Lite-C.
async function claim(doc, sure) {
  if (!scriptDoc(doc) || doc.languageId === LANG || !['c', 'cpp', 'plaintext'].includes(doc.languageId) || switched.has(doc.uri.toString()) || !cfg().get('autoDetect')) return;
  await ready;
  if (doc.isClosed || doc.languageId === LANG) return;
  const inGs = project.gs && doc.fileName.toLowerCase().startsWith(project.gs.toLowerCase());
  const me = project.get(doc.fileName), included = () => !!me && [...project.files.values()].some(f => !f.engine && f.includes.some(i => i.path && project.get(i.path) === me) && usesAcknex(f.text));
  if (!sure && !usesAcknex(doc.getText()) && !inGs && !included() && !(isLiteC && vscode.workspace.getWorkspaceFolder(doc.uri))) return;
  switched.add(doc.uri.toString()); // only once while it's open: whoever picks C by hand afterwards keeps it
  await vscode.languages.setTextDocumentLanguage(doc, LANG);
}

const completion = {
  provideCompletionItems(doc, pos) {
    const f = fileOf(doc), off = doc.offsetAt(pos), out = [];
    if (project.inCommentOrString(f, off)) return out;
    let s = off; while (s > 0 && /\w/.test(f.text[s - 1])) s--;
    if (/^\d/.test(f.text.slice(s, off))) return out;
    const add = (x, sort) => { const it = new vscode.CompletionItem(x.name, ITEM[x.kind]); it.detail = x.sig; it.sortText = sort + x.name; it.sym = x; if ((x.kind === 'function' || x.kind === 'method' || (x.kind === 'macro' && x.params))) it.commitCharacters = ['(']; out.push(it); };
    const line = f.text.slice(f.text.lastIndexOf('\n', s - 1) + 1, s);
    if (/^\s*#\w*$/.test(line) || /^\s*#$/.test(line)) return ['include', 'define', 'ifdef', 'ifndef', 'else', 'endif', 'undef'].map(w => new vscode.CompletionItem(w, K.Keyword));
    const k = project.tokenBefore(f, s), dot = f.tokens[k];
    const memberList = type => {
      const M = project.membersOf(type); if (!M) return false;
      const seen = new Set(), has = new Set(M.map(m => m.name));
      for (const m of M) if (!seen.has(m.name)) { seen.add(m.name); add(m, '1'); }
      for (const [n, a] of project.table().skills) { if (seen.has(n) || !has.has(a.to) || /^[A-Z_]+$/.test(n)) continue; if (a.sym.file.engine && !/^(skill|flag|string)\d+$/.test(n) && !a.index) continue; const m = project.member(type, n); if (m) add(m, a.sym.file.engine ? '3' : '0'); }
      return true;
    };
    if (dot && (dot.t === '.' || dot.t === '->') && !/\n/.test(f.text.slice(dot.e, s))) {
      const o = project.typeEnding(f, k - 1); if (o) memberList(o.type); return out;
    }
    const init = project.initAt(f, off);
    if (init && dot && ['{', ';', ')'].includes(dot.t)) {
      if (memberList(init.type)) { for (const p in PARTS[init.type] || {}) { const it = new vscode.CompletionItem(p, K.Method); it.detail = PARTS[init.type][p]; it.sortText = '0' + p; it.part = p; out.push(it); } return out; }
    }
    const seen = new Set();
    for (const l of project.localsAt(f, off).reverse()) if (!seen.has(l.name) && l.s !== s) { seen.add(l.name); add(l, '0'); }
    for (const [n, L] of project.table().byName) { if (seen.has(n) || (L.length === 1 && L[0].s === s && L[0].file === f)) continue; const x = L[0]; add(x, x.file.engine ? (n[0] === '_' ? '4' : '2') : '1'); }
    for (const w of KEYWORDS) { const it = new vscode.CompletionItem(w, K.Keyword); it.sortText = '1' + w; out.push(it); }
    return out;
  },
  resolveCompletionItem(it) { if (it.sym) { const n = it.sym.name; it.documentation = docText({ ...it.sym, sig: it.sym.sig }, n); } else if (it.part) { const h = project.helpFor(it.part); if (h) it.documentation = new vscode.MarkdownString(h.md); } return it; }
};
const hover = {
  provideHover(doc, pos) {
    const f = fileOf(doc), off = doc.offsetAt(pos); if (project.inCommentOrString(f, off)) return null;
    const r = project.resolveAt(f, off); if (!r) return null;
    const rg = new vscode.Range(doc.positionAt(r.s), doc.positionAt(r.e));
    if (r.include) return r.include.path ? new vscode.Hover(new vscode.MarkdownString().appendText(r.include.path), rg) : null;
    if (r.part) { const h = project.helpFor(r.name), md = new vscode.MarkdownString().appendCodeblock(r.part, LANG); if (h) md.appendMarkdown(h.md); return new vscode.Hover(md, rg); }
    if (!r.syms.length && (r.isMember || !project.help.has(r.name))) return null;
    const md = docText(r.syms[0], r.name); return md.value ? new vscode.Hover(md, rg) : null;
  }
};
const definition = {
  provideDefinition(doc, pos) {
    const f = fileOf(doc), r = project.resolveAt(f, doc.offsetAt(pos)); if (!r) return null;
    if (r.include) return r.include.path ? new vscode.Location(vscode.Uri.file(r.include.path), new vscode.Position(0, 0)) : null;
    let L = (r.syms || []).map(s => s.alias || s).filter(s => s.file && s.s !== undefined); const real = L.filter(s => !s.proto); if (real.length) L = real;
    return L.map(s => place(s.file, s));
  }
};
const signature = {
  provideSignatureHelp(doc, pos) {
    const f = fileOf(doc), off = doc.offsetAt(pos), c = project.callAt(f, off); if (!c) return null;
    const r = project.resolveAt(f, c.tok.s); let label = r && r.part && r.part.replace(/;$/, ''), P = null, s = null;
    if (!label && r) { s = r.syms.find(x => x.params) || r.syms[0]; const h = s && s.file && s.file.engine ? project.help.get(c.name) : null;
      if (h && /^\(.*\)$/.test(h.args) && h.args.length > 2) label = c.name + h.args; // the manual names its parameters, the header mostly doesn't
      else if (s && (s.params || s.kind === 'method')) label = s.kind === 'macro' ? c.name + '(' + s.params.map(p => p.name).join(', ') + ')' : s.sig; }
    if (!label) return null;
    P = []; const open = label.indexOf('('); let at = open + 1, d = 0; for (let i = open + 1; i < label.length; i++) { const ch = label[i]; if (ch === '(') d++; if ((ch === ',' && !d) || (ch === ')' && !d)) { if (label.slice(at, i).trim()) P.push([at + (label.slice(at, i).length - label.slice(at, i).trimStart().length), i]); at = i + 1; if (ch === ')') break; } else if (ch === ')') d--; }
    const si = new vscode.SignatureInformation(label, s && !(s.file && s.file.engine) && s.doc ? s.doc : undefined); si.parameters = P.map(p => new vscode.ParameterInformation(p));
    const h = new vscode.SignatureHelp(); h.signatures = [si]; h.activeSignature = 0; h.activeParameter = c.arg; return h;
  }
};
const outline = {
  provideDocumentSymbols(doc) {
    const f = fileOf(doc), out = [];
    for (const s of f.symbols) { if (s.proto) continue; const r = new vscode.Range(doc.positionAt(Math.min(s.ds, s.s)), doc.positionAt(Math.max(s.de, s.e))); out.push(new vscode.DocumentSymbol(s.name, s.kind === 'macro' ? '' : s.type || '', SYM[s.kind] || S.Variable, r, new vscode.Range(doc.positionAt(s.s), doc.positionAt(s.e)))); }
    return out;
  }
};
const search = {
  provideWorkspaceSymbols(q) {
    const out = []; q = q.toLowerCase();
    for (const f of project.files.values()) if (!f.engine) for (const s of f.symbols) if (!s.proto && s.name.toLowerCase().includes(q)) out.push(new vscode.SymbolInformation(s.name, SYM[s.kind] || S.Variable, path.basename(f.path), place(f, s)));
    return out;
  }
};
const colors = {
  provideDocumentSemanticTokens(doc) {
    const f = fileOf(doc), b = new vscode.SemanticTokensBuilder(LEGEND), T = f.tokens, tab = project.table(); let fn = null, names = null;
    const own = new Set(), inits = f.symbols.filter(s => s.is !== undefined); for (const s of f.symbols) for (const m of s.members || []) own.add(m.s); // names in a struct, and in  PANEL* p = { ... }
    for (let i = 0; i < T.length; i++) {
      const t = T[i]; if (t.k !== 'id') continue; const p = T[i - 1];
      if (p && (p.t === '.' || p.t === '->')) { b.push(new vscode.Range(doc.positionAt(t.s), doc.positionAt(t.e)), 'member'); continue; }
      const init = p && ['{', ';', ')'].includes(p.t) && inits.find(s => t.s > s.is && t.s < s.ie), part = init && PARTS[init.type] && PARTS[init.type][t.t];
      if (own.has(t.s) || part || (init && project.member(init.type, t.t))) { b.push(new vscode.Range(doc.positionAt(t.s), doc.positionAt(t.e)), part ? 'function' : 'member'); continue; }
      if (!fn || t.s > fn.de || t.s < fn.ds) { fn = f.symbols.find(s => s.bs !== undefined && t.s >= s.ds && t.s <= s.de) || null; names = fn ? new Set([...fn.params.map(x => x.name), ...fn.locals.map(x => x.name)]) : null; }
      let ty = null, mod = [];
      if (names && names.has(t.t)) ty = fn.params.some(x => x.name === t.t) ? 'parameter' : 'variable';
      else {
        const s = (tab.byName.get(t.t) || [])[0]; if (!s || KEYWORDS.includes(t.t)) continue;
        if (s.kind === 'struct' || s.kind === 'type') ty = 'type'; else if (s.kind === 'function' || s.kind === 'action') ty = 'function'; else if (s.kind === 'macro') { ty = s.params ? 'function' : /^[A-Z]/.test(t.t) ? 'enumMember' : 'variable'; } else ty = 'variable';
        if (['var', 'function', 'action', 'void'].includes(t.t)) continue;
        if (s.file.engine) mod.push('defaultLibrary');
      }
      b.push(new vscode.Range(doc.positionAt(t.s), doc.positionAt(t.e)), ty, mod);
    }
    return b.build();
  }
};

// Format Document and Format Selection. Only the spaces and line breaks that change are given, so the cursor stays on its word
function tidy(doc, opt, r) {
  if (/\.wdl$/i.test(doc.fileName)) { vscode.window.setStatusBarMessage('Lite-C tidies .c and .h scripts, not old .wdl ones.', 6000); return []; }
  const t = project.table(), f = format(doc.getText(), { tab: opt.tabSize, spaces: opt.insertSpaces, braces: cfg().get('braces'), indentCase: cfg().get('indentCase'), isType: n => t.structs.has(n) || t.aliases.has(n) });
  if (!f.edits) { vscode.window.setStatusBarMessage('$(warning) Not tidied: ' + f.refused + (f.at ? ', line ' + (doc.positionAt(f.at).line + 1) : ''), 8000); return []; }
  const a = r ? doc.offsetAt(new vscode.Position(r.start.line, 0)) : 0, b = r ? doc.offsetAt(doc.lineAt(r.end.character || r.end.line === r.start.line ? r.end.line : r.end.line - 1).range.end) : Infinity;
  return f.edits.filter(x => x.s >= a && x.e <= b).map(x => new vscode.TextEdit(new vscode.Range(doc.positionAt(x.s), doc.positionAt(x.e)), x.text));
}
const formatter = { provideDocumentFormattingEdits: async (d, o) => { await ready; return tidy(d, o); }, provideDocumentRangeFormattingEdits: async (d, r, o) => { await ready; return tidy(d, o, r); } };

function activate(ctx) {
  const sel = { language: LANG }, L = vscode.languages, on = (...x) => ctx.subscriptions.push(...x);
  status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90); const show = () => { const e = vscode.window.activeTextEditor; if (e && e.document.languageId === LANG) status.show(); else status.hide(); };
  on(status, L.registerCompletionItemProvider(sel, completion, '.', '>', '#'), L.registerHoverProvider(sel, hover), L.registerDefinitionProvider(sel, definition), L.registerSignatureHelpProvider(sel, signature, '(', ','),
    L.registerDocumentSymbolProvider(sel, outline), L.registerWorkspaceSymbolProvider(search), L.registerDocumentFormattingEditProvider(sel, formatter), L.registerDocumentRangeFormattingEditProvider(sel, formatter), L.registerDocumentSemanticTokensProvider(sel, colors, LEGEND),
    vscode.commands.registerCommand('lite-c.chooseGameStudio', chooseGameStudio),
    ...runner(project, () => ready, chooseGameStudio, d => claim(d, true)),
    // changing the language closes and opens a script too, so look a moment later whether it's really gone
    vscode.workspace.onDidCloseTextDocument(d => { const k = d.uri.toString(); setTimeout(() => { if (!vscode.workspace.textDocuments.some(x => x.uri.toString() === k)) switched.delete(k); }, 0); }),
    vscode.workspace.onDidOpenTextDocument(claim), vscode.window.onDidChangeActiveTextEditor(e => { show(); if (e) claim(e.document); }),
    vscode.workspace.onDidOpenTextDocument(show), vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('lite-c.gameStudioFolder')) ready = start(false); }));
  const w = vscode.workspace.createFileSystemWatcher(SCRIPTS), open = u => vscode.workspace.textDocuments.some(d => d.uri.fsPath === u.fsPath);
  on(w, w.onDidChange(u => { if (!open(u)) project.set(u.fsPath, null); }), w.onDidCreate(u => { if (!open(u)) project.set(u.fsPath, null); }), w.onDidDelete(u => project.remove(u.fsPath)));
  marks = L.createDiagnosticCollection('lite-c');
  on(marks, vscode.workspace.onDidChangeTextDocument(e => { if (e.contentChanges.length) markSoon(e.document); }), vscode.workspace.onDidOpenTextDocument(d => ready.then(() => markSoon(d))), vscode.workspace.onDidCloseTextDocument(d => { const k = d.uri.toString(); clearTimeout(timers.get(k)); timers.delete(k); marks.delete(d.uri); }), vscode.workspace.onDidSaveTextDocument(markAll), vscode.workspace.onDidChangeConfiguration(e => { if (e.affectsConfiguration('lite-c')) ready.then(markAll); }));
  ready = start(true).catch(e => console.error('Lite-C', e));
  ready.then(() => { show(); vscode.workspace.textDocuments.forEach(claim); markAll(); });
  return { ready, project };
}
module.exports = { activate, deactivate() {} };
