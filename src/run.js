'use strict';
// F5: starts the game in GameStudio's engine. A script the engine refuses brings you to the line instead.
const vscode = require('vscode'), path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const { findFile } = require('./project');

// A script and everything it includes, the engine's own files left out
const reach = (project, m) => { const seen = new Set([m]), L = [m]; while (L.length) for (const i of L.pop().includes) { const g = i.path && project.get(i.path); if (g && !g.engine && !seen.has(g)) { seen.add(g); L.push(g); } } return seen; };
// The scripts with a main() that this script belongs to
function mainsFor(project, f) {
  const all = [...project.files.values()].filter(x => !x.engine), has = x => x.symbols.some(s => s.name === 'main' && !s.proto && (s.kind === 'function' || s.kind === 'action'));
  if (f && has(f)) return [f];
  const M = all.filter(has), near = f ? M.filter(m => reach(project, m).has(f)) : [];
  return near.length ? near : M;
}
// What the engine wrote in acklog.txt when it refused a script
function compileError(log) {
  const m = /Error in '[ \t]*(?:'([^'\r\n]+)')?[ \t]*line (\d+):[ \t]*\r?\n([^\r\n]*)\r?\n(?:<[ \t]*([^\r\n]*))?/.exec(log);
  return m && { file: m[1] || '', line: +m[2], message: m[3].trim(), code: (m[4] || '').replace(/>\s*$/, '').trim() };
}
// A picture, sound, model or level the engine couldn't find: it gives the file's name, but not the line
function missingFile(log) {
  const m = /^[^\r\n]*\(\): (?:Can't open ([^\r\n]+?)|Sound\/Music\s+([^\r\n]+?) not found)[ \t]*\r?$/m.exec(log); if (m) return { name: m[1] || m[2], message: m[1] ? "Can't open " + m[1] : m[2] + ' not found' };
  const r = /Malfunction W1301: ([^\r\n]+?): Can't open file/.exec(log); return r && { name: r[1], message: "Can't open " + r[1] };
}
// The first place in the scripts of this game that names the file
function whereNamed(project, main, name) {
  const base = name.trim().split(/[\\/]/).pop().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (!base) return null;
  for (const f of reach(project, main)) for (const m of f.text.matchAll(new RegExp('(["<\\\\/])' + base + '(?=[">])', 'gi'))) { const s = m.index + 1; if (!f.comments.some(c => s > c.s && s < c.e)) return { file: f, s, e: s + m[0].length - 1 }; }
  return null;
}
// Which program to start, and with what around it
function command(gs, env) {
  const exe = findFile(gs, 'acknex.exe'); if (!exe) return null;
  const e = { ...env }; delete e.ELECTRON_RUN_AS_NODE;
  // VS Code from the Snap store changes these for itself: the game gets the real ones back
  for (const k of Object.keys(e)) if (k.endsWith('_VSCODE_SNAP_ORIG')) { const n = k.slice(0, -17); if (e[k]) e[n] = e[k]; else delete e[n]; delete e[k]; }
  if (process.platform === 'win32') return { exe, args: [], env: e };
  const i = exe.indexOf('/drive_c/'); if (i > 0) e.WINEPREFIX = exe.slice(0, i);
  if (!e.WINEDEBUG) e.WINEDEBUG = '-all';
  return { exe: 'wine', args: [exe], env: e };
}

module.exports = (project, ready, chooseGameStudio, asLiteC) => {
  const marks = vscode.languages.createDiagnosticCollection('lite-c-engine'); let game = null, last = '';
  const running = g => { game = g; vscode.commands.executeCommand('setContext', 'lite-c.running', !!g); };
  const stop = () => new Promise(done => { const g = game; if (!g) return done(); g.stopped = true; clearInterval(g.timer); const t = setTimeout(done, 3000); g.child.once('exit', () => { clearTimeout(t); done(); }); g.child.kill(process.platform === 'win32' ? undefined : 'SIGKILL'); });

  async function toMistake(main, m) {
    let f = main; if (m.file) { const p = findFile(path.dirname(main.path), m.file); f = (p && project.get(p)) || [...project.files.values()].find(x => !x.engine && path.basename(x.path).toLowerCase() === path.basename(m.file.replace(/\\/g, '/')).toLowerCase()) || null; }
    const say = 'GameStudio: ' + (m.message || 'error') + ' (' + (m.file || path.basename(main.path)) + ', line ' + m.line + ')';
    if (!f) { vscode.window.showErrorMessage(say); return; }
    const doc = await vscode.workspace.openTextDocument(f.path), squeeze = s => s.replace(/\s+/g, '');
    let n = Math.min(Math.max(m.line - 1, 0), doc.lineCount - 1); const want = squeeze(m.code);
    // the engine sometimes counts a line or two off: its copy of the line tells which one it means
    if (want) for (const d of [0, -1, 1, -2, 2, -3, 3]) if (n + d >= 0 && n + d < doc.lineCount) { const have = squeeze(doc.lineAt(n + d).text); if (have && (have.includes(want) || want.includes(have) && have.length > 3)) { n += d; break; } }
    const L = doc.lineAt(n); await bringTo(doc, new vscode.Range(n, L.firstNonWhitespaceCharacterIndex, n, L.range.end.character), "GameStudio's compiler stopped here: " + (m.message || 'error'), say);
  }
  async function toMissing(main, m) {
    const say = 'GameStudio: ' + m.message, w = whereNamed(project, main, m.name); if (!w) { vscode.window.showErrorMessage(say); return; }
    const doc = await vscode.workspace.openTextDocument(w.file.path);
    await bringTo(doc, new vscode.Range(doc.positionAt(w.s), doc.positionAt(w.e)), "GameStudio couldn't find this file: " + m.message, say + ' (' + path.basename(w.file.path) + ', line ' + (doc.positionAt(w.s).line + 1) + ')');
  }
  async function bringTo(doc, r, what, say) {
    const d = new vscode.Diagnostic(r, what, vscode.DiagnosticSeverity.Error); d.source = 'GameStudio';
    // a tab of its own: VS Code would otherwise put it in place of a tab that was only being looked at
    const ed = await vscode.window.showTextDocument(doc, { preview: false }); await asLiteC(doc); marks.set(doc.uri, [d]); ed.selection = new vscode.Selection(r.start, r.start); ed.revealRange(r, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    vscode.window.showErrorMessage(say);
  }

  async function run() {
    await ready();
    // a folder you haven't said you trust: VS Code's rule is that nothing in it gets started
    if (!vscode.workspace.isTrusted) { vscode.window.showWarningMessage('This folder is in Restricted Mode, so the game can\'t be started from here. Trust the folder first.', 'Trust this folder').then(x => x && vscode.commands.executeCommand('workbench.trust.manage')); return; }
    if (!project.gs) { vscode.window.showWarningMessage("Lite-C couldn't find GameStudio. Choose its folder to run the game.", 'Choose folder').then(x => x && chooseGameStudio()); return; }
    const c = command(project.gs, process.env); if (!c) { vscode.window.showErrorMessage('There is no acknex.exe in ' + project.gs); return; }
    const ed = vscode.window.activeTextEditor, doc = ed && ed.document, f = doc && doc.languageId === 'lite-c' ? project.set(doc.uri.fsPath, doc.getText()) : null;
    if (doc && f && doc.isUntitled) { vscode.window.showWarningMessage('Save the script first, then run it.'); return; }
    let M = mainsFor(project, f), main = M.length > 1 ? M.find(x => x.path === last) : M[0];
    if (!M.length) { vscode.window.showWarningMessage('No script here has a main function, so there is nothing to run.'); return; }
    if (!main) { const x = await vscode.window.showQuickPick(M.map(m => ({ label: path.basename(m.path), description: vscode.workspace.asRelativePath(path.dirname(m.path)), m })), { title: 'Which script starts the game?' }); if (!x) return; main = x.m; }
    for (const d of vscode.workspace.textDocuments) if (d.isDirty && d.languageId === 'lite-c' && !d.isUntitled && !(await d.save())) { vscode.window.showErrorMessage(path.basename(d.fileName) + " couldn't be saved, so the game wasn't started."); return; }
    await stop(); last = main.path; marks.clear();
    const dir = path.dirname(main.path), log = path.join(dir, 'acklog.txt'), old = (() => { try { return fs.statSync(log).mtimeMs; } catch (e) { return 0; } })();
    // -diag makes the engine keep acklog.txt, where it says what went wrong and on which line
    const g = { child: spawn(c.exe, [...c.args, path.basename(main.path), '-diag'], { cwd: dir, env: c.env, stdio: 'ignore' }), stopped: false }; running(g);
    const look = () => { if (g.done || g.stopped) return; let t; try { if (fs.statSync(log).mtimeMs === old) return; t = fs.readFileSync(log, 'latin1'); } catch (e) { return; }
      if (t.length === g.read || !/^Running |Error compiling|Startup failure/m.test(t)) return; g.read = t.length; // nothing new, or still compiling
      const m = compileError(t), f = !m && missingFile(t); if (!m && !f) return; // while the game runs it can still miss a file
      g.done = true; clearInterval(g.timer);
      // the engine's own window stays open, unless the setting says to close it
      (vscode.workspace.getConfiguration('lite-c').get('closeErrorWindow') ? stop() : Promise.resolve()).then(() => m ? toMistake(main, m) : toMissing(main, f)); };
    g.timer = setInterval(look, 200);
    g.child.on('error', e => { clearInterval(g.timer); if (game === g) running(null); vscode.window.showErrorMessage(e.code === 'ENOENT' && c.exe === 'wine' ? 'Wine isn\'t installed. It is needed to run GameStudio games on this system.' : "The game couldn't be started: " + e.message); });
    g.child.on('exit', () => { look(); clearInterval(g.timer); if (game === g) running(null); });
  }
  return [marks, vscode.commands.registerCommand('lite-c.run', run), vscode.commands.registerCommand('lite-c.stop', stop),
    vscode.workspace.onDidChangeTextDocument(e => { if (e.contentChanges.length) marks.delete(e.document.uri); })];
};
Object.assign(module.exports, { mainsFor, compileError, missingFile, whereNamed, command });
