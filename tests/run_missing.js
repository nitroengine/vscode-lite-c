// Runs inside a real VS Code: files the engine can't find, the tabs, and scripts that turn back into C. LC_GS = the GameStudio folder to use
const vscode = require('vscode'), path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
exports.run = async () => {
  const out = process.env.LC_OUT, dir = vscode.workspace.workspaceFolders[0].uri.fsPath, log = [], ok = (n, c, x) => log.push((c ? 'ok    ' : 'WRONG ') + n + (x !== undefined ? '  -> ' + x : ''));
  const sleep = t => new Promise(r => setTimeout(r, t)), until = async (f, t) => { const a = Date.now(); while (Date.now() - a < t) { if (f()) return true; await sleep(100); } return !!f(); };
  const press = (...k) => execFileSync('python3', [path.join(__dirname, 'press.py'), ...k]), uri = n => vscode.Uri.file(path.join(dir, n)), now = () => vscode.window.activeTextEditor, name = () => now() ? path.basename(now().document.fileName) : '-';
  // as a click in the file list does it: a tab that is only being looked at
  const click = async n => { await vscode.commands.executeCommand('vscode.open', uri(n), { preview: true }); await until(() => name() === n && now().document.languageId === 'lite-c', 5000); await sleep(400); };
  const engines = () => { try { return execFileSync('pgrep', ['-f', 'acknex.exe .*\\.c -diag']).toString().trim().split('\n').filter(p => { try { return fs.readlinkSync('/proc/' + p + '/cwd') === dir; } catch (e) { return false; } }).length; } catch (e) { return 0; } };
  const found = () => vscode.languages.getDiagnostics().flatMap(([u, L]) => L.filter(d => d.source === 'GameStudio').map(d => path.basename(u.fsPath) + ':' + (d.range.start.line + 1))).join(), tabs = () => vscode.window.tabGroups.all.flatMap(g => g.tabs.map(t => t.label));
  const gone = () => until(() => !found(), 4000);
  try {
    await sleep(3000);
    for (const [n, want, what] of (process.env.LC_CASES || '').split(';').map(x => x.split(','))) {
      if (n === 'tabs') {
        await vscode.commands.executeCommand('workbench.action.closeAllEditors'); await click('bad.c'); press('F5'); await until(found, 20000); await sleep(800);
        ok('the tab I was in stays open', tabs().includes('bad.c') && tabs().includes('badpart.c'), tabs()); ok('the script with the mistake is Lite-C', now().document.languageId === 'lite-c' && now().selection.active.line === 3, name() + ' ' + now().document.languageId + ' line ' + (now().selection.active.line + 1));
      } else if (n === 'reopen') {
        await click('part.c'); ok('a script opens as Lite-C', now().document.languageId === 'lite-c'); await vscode.commands.executeCommand('workbench.action.closeActiveEditor'); await until(() => !vscode.workspace.textDocuments.some(d => d.fileName.endsWith('part.c')), 8000); await sleep(300);
        await click('part.c'); ok('closed and opened again it is still Lite-C', now().document.languageId === 'lite-c', now().document.languageId);
await vscode.commands.executeCommand('vscode.open', uri('part.c'), { preview: false }); await vscode.languages.setTextDocumentLanguage(now().document, 'c'); await sleep(500); await click('own.c'); await vscode.commands.executeCommand('vscode.open', uri('part.c'), { preview: false }); await sleep(800); ok('C picked by hand stays C while the tab is open', name() === 'part.c' && now().document.languageId === 'c', now().document.languageId);
      } else if (n === 'close') {
        await vscode.workspace.getConfiguration('lite-c').update('closeErrorWindow', true, vscode.ConfigurationTarget.Global); await click('own.c'); press('F5'); await gone(); await until(found, 20000); await until(() => !engines(), 4000); ok("with the setting on, the engine's window is closed", found() === 'own.c:5' && !engines(), found() + ', open: ' + engines());
        await vscode.workspace.getConfiguration('lite-c').update('closeErrorWindow', undefined, vscode.ConfigurationTarget.Global);
      } else { await click(n); press('F5'); await gone(); await until(found, 20000); await sleep(500); const s = now().document.getText(now().selection.isEmpty ? new vscode.Range(now().selection.active, now().selection.active.translate(0, 8)) : now().selection); ok(what, found() === want && want.startsWith(name() + ':') && engines() === 1, (found() || 'nothing') + ' in ' + name() + ' at ' + JSON.stringify(s) + ', open: ' + engines()); }
    }
  } catch (e) { log.push('STOPPED ' + e.stack); }
  press('Shift_L', 'F5'); await until(() => !engines(), 4000);
  fs.writeFileSync(path.join(out, 'result.txt'), log.join('\n') + '\n');
};
