// Runs inside a real VS Code: opens the small game and asks for everything a person would
const vscode = require('vscode'), path = require('path'), assert = require('assert'), fs = require('fs');
exports.run = async () => {
  const log = []; const ok = (n, c, x) => { log.push((c ? 'ok    ' : 'WRONG ') + n + (x !== undefined ? '  -> ' + String(x).replace(/\s+/g, ' ').slice(0, 170) : '')); };
  log.push('      folder trusted: ' + vscode.workspace.isTrusted);
  try {
    const dir = path.join(__dirname, 'game'), sleep = t => new Promise(r => setTimeout(r, t)), go = (c, ...a) => vscode.commands.executeCommand(c, ...a);
    const doc = await vscode.workspace.openTextDocument(path.join(dir, 'main.c')); const ed = await vscode.window.showTextDocument(doc); await sleep(3500);
    ok('main.c opens as Lite-C', doc.languageId === 'lite-c', doc.languageId);
    const g = await vscode.workspace.openTextDocument(path.join(dir, 'guard.c')); const t0 = Date.now(); while (g.languageId !== 'lite-c' && Date.now() - t0 < 6000) await sleep(50); log.push('      guard.c switched after ' + (Date.now() - t0) + ' ms'); ok('guard.c (no acknex line in it) too', g.languageId === 'lite-c', g.languageId);
    ok('no error marks', vscode.languages.getDiagnostics(doc.uri).length + vscode.languages.getDiagnostics(g.uri).length === 0, vscode.languages.getDiagnostics().map(d => d[1].map(x => x.message)).flat());
    const at = (d, s, k = 0) => d.positionAt(d.getText().indexOf(s) + k), hov = async (d, p) => (await go('vscode.executeHoverProvider', d.uri, p)).map(h => h.contents.map(c => c.value || c).join('\n')).join('\n');
    let h = await hov(doc, at(doc, 'ent_create', 2)); ok('help on ent_create', /VECTOR/.test(h) && h.length > 400, h);
    h = await hov(doc, at(doc, 'add_score', 2)); ok('help on my own function', /Gives points/.test(h), h);
    h = await hov(doc, at(doc, 'enemy.health', 8)); ok('health = my own skill name', /skill/.test(h), h);
    h = await hov(doc, at(doc, 'camera.arc', 8)); ok('camera.arc', /VIEW/.test(h), h);
    h = await hov(doc, at(doc, 'digits', 2)); ok('digits in a panel', /digits/.test(h), h);
    const def = async (d, p) => (await go('vscode.executeDefinitionProvider', d.uri, p)).map(l => path.basename((l.uri || l.targetUri).fsPath) + ':' + ((l.range || l.targetRange).start.line + 1)).join(' ');
    ok('jump to guard_walk', await def(doc, at(doc, 'guard_walk', 2)) === 'guard.c:10', await def(doc, at(doc, 'guard_walk', 2)));
    ok('jump to guard.c from the include', await def(doc, at(doc, 'guard.c', 2)) === 'guard.c:1', await def(doc, at(doc, 'guard.c', 2)));
    ok('jump to health', await def(doc, at(doc, 'enemy.health', 8)) === 'guard.c:1', await def(doc, at(doc, 'enemy.health', 8)));
    const type = async (d, after, text) => { const e = await vscode.window.showTextDocument(d), p = at(d, after, after.length); await e.edit(b => b.insert(p, text)); const c = await go('vscode.executeCompletionItemProvider', d.uri, d.positionAt(d.offsetAt(p) + text.length)), sig = await go('vscode.executeSignatureHelpProvider', d.uri, d.positionAt(d.offsetAt(p) + text.length)); await go('undo'); return { names: c.items.map(i => i.label.label || i.label), sig }; };
    let c = await type(doc, 'camera.arc = 70;', '\n\tenemy.'); ok('enemy. lists what an ENTITY has', ['health', 'pan', 'scale_x', 'skill1', 'material'].every(x => c.names.includes(x)) && !c.names.includes('wait'), c.names.length + ' ' + c.names.slice(0, 8));
    c = await type(doc, 'camera.arc = 70;', '\n\tent_cr'); ok('ent_cr offers ent_create', c.names.includes('ent_create'), c.names.length);
    c = await type(doc, 'pos_x = 20;', '\n\t'); ok('inside a PANEL: its own settings', ['button', 'pos_y', 'bmap', 'layer'].every(x => c.names.includes(x)) && !c.names.includes('ent_create'), c.names.slice(0, 12));
    c = await type(g, 'my.health = 100;', '\n\tyou.'); ok('you.', c.names.includes('tilt'), c.names.length);
    c = await type(doc, 'camera.arc = 70;', '\n\tent_create("x.mdl", '); const s = c.sig && c.sig.signatures[0]; ok('ent_create( shows what goes in, on the 2nd', s && c.sig.activeParameter === 1 && s.parameters.length === 3, s && s.label);
    const m = await vscode.workspace.openTextDocument(path.join(dir, 'mistakes.c')); await vscode.window.showTextDocument(m); for (let i = 0; i < 100 && !vscode.languages.getDiagnostics(m.uri).length; i++) await sleep(100);
    const ds = () => vscode.languages.getDiagnostics(m.uri).map(x => (x.range.start.line + 1) + (x.severity ? 'w' : 'e')).join(' '), wantLines = m.getText().split('\n').map((x, i) => /\/\/ (error|warning)/.test(x) ? (i + 1) + (/\/\/ warning/.test(x) ? 'w' : 'e') : '').filter(Boolean).join(' '); ok('mistakes.c: marks exactly on the marked lines', ds() === wantLines, ds());
    const e3 = await vscode.window.showTextDocument(m), q = at(m, '? 1 : 2'); await e3.edit(b => b.replace(new vscode.Range(q, q.translate(0, 7)), '')); await sleep(900); ok('a mark goes away once fixed', !ds().includes(wantLines.split(' ').find(x => m.lineAt(parseInt(x) - 1).text.includes('b = (a > 3 ')) || 'none'), ds()); await go('undo');
    const o = await go('vscode.executeDocumentSymbolProvider', doc.uri); ok('outline', o.map(x => x.name).join() === 'bar_map,score,score_panel,main', o.map(x => x.name));
    const t = await go('vscode.provideDocumentSemanticTokens', doc.uri); ok('engine words get their own color', t && t.data.length > 100, t && t.data.length / 5 + ' words');
    const lg = await go('vscode.provideDocumentSemanticTokensLegend', doc.uri), W = []; for (let i = 0, l = 0, ch = 0; i < t.data.length; i += 5) { if (t.data[i]) ch = 0; l += t.data[i]; ch += t.data[i + 1]; W.push(doc.lineAt(l).text.substr(ch, t.data[i + 2]) + ':' + lg.tokenTypes[t.data[i + 3]]); }
    { const x = await vscode.workspace.openTextDocument({ language: 'lite-c', content: 'int a;\nfloat b;\nlong c;\nchar d;\ndouble e;\nshort f;\nvoid g() { }\n' }), n = await go('vscode.provideDocumentSemanticTokens', x.uri), bad = []; for (let i = 0, l = 0, ch = 0; i < n.data.length; i += 5) { if (n.data[i]) ch = 0; l += n.data[i]; ch += n.data[i + 1]; const w = x.lineAt(l).text.substr(ch, n.data[i + 2]); if (/^(int|float|long|char|double|short|void)$/.test(w)) bad.push(w); } ok('float, long and char are colored like int', !bad.length, bad); }
    ok('members get a color of their own', ['pos_x:member', 'flags:member', 'health:member', 'pan:member', 'arc:member', 'digits:function', 'enemy:variable'].every(x => W.includes(x)), W.filter(x => /member|digits|enemy/.test(x)));
    h = await go('vscode.executeHoverProvider', doc.uri, at(doc, 'level_load', 2)); const md = require('../src/helpdb').toMarkdown('<pre>if (a)\n{\n   b();\n}</pre>  text'); ok("the manual's examples keep their indentation", /\n   b\(\);\n/.test(md), md);
    fs.writeFileSync(path.join(process.env.LC_OUT, 'result.txt'), log.join('\n')); await vscode.window.showTextDocument(doc); ed.selection = new vscode.Selection(at(doc, 'camera.arc'), at(doc, 'camera.arc'));
    if (process.env.LC_SHOW) { await go('workbench.action.closeSidebar'); await go('workbench.action.closeAuxiliaryBar'); await go('notifications.clearAll'); const e2 = vscode.window.activeTextEditor, p = at(doc, 'level_load', 3); e2.selection = new vscode.Selection(p, p); await go('editor.action.showHover'); await sleep(9000); }
  } catch (e) { log.push('STOPPED ' + e.stack); fs.writeFileSync(path.join(process.env.LC_OUT, 'result.txt'), log.join('\n')); }
};
