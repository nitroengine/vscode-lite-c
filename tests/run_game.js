// Runs inside a real VS Code: presses F5 for real and lets GameStudio's engine start the game. LC_GS = the GameStudio folder to use
const vscode = require('vscode'), path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
exports.run = async () => {
  const out = process.env.LC_OUT, dir = vscode.workspace.workspaceFolders[0].uri.fsPath, log = ['      folder trusted: ' + vscode.workspace.isTrusted], ok = (n, c, x) => log.push((c ? 'ok    ' : 'WRONG ') + n + (x !== undefined ? '  -> ' + x : ''));
  const sleep = t => new Promise(r => setTimeout(r, t)), until = async (f, t) => { const a = Date.now(); while (Date.now() - a < t) { if (f()) return true; await sleep(100); } return !!f(); };
  const press = (...k) => execFileSync('python3', [path.join(__dirname, 'press.py'), ...k]), at = n => path.join(dir, n), show = async n => { const d = await vscode.workspace.openTextDocument(at(n)); const e = await vscode.window.showTextDocument(d); await until(() => d.languageId === 'lite-c', 6000); await sleep(400); return e; };
  const wrote = n => { try { return fs.readFileSync(at(n), 'latin1').trim(); } catch (e) { return ''; } }, engines = () => { try { return execFileSync('pgrep', ['-f', 'acknex.exe .*\\.c -diag']).toString().trim().split('\n').filter(p => { try { return fs.readlinkSync('/proc/' + p + '/cwd') === dir; } catch (e) { return false; } }).length; } catch (e) { return 0; } };
  const engineMarks = () => vscode.languages.getDiagnostics().flatMap(([u, L]) => L.filter(d => d.source === 'GameStudio').map(d => path.basename(u.fsPath) + ':' + (d.range.start.line + 1)));
  try {
    await sleep(3000);
    if (!vscode.workspace.isTrusted) { await show('good.c'); press('F5'); await sleep(5000); ok('Restricted Mode: nothing is started', !wrote('good.txt') && !fs.existsSync(at('acklog.txt'))); }
    else {
      // from the script that is included, with a change not saved yet
      const e = await show('part.c'); const p = e.document.getText().indexOf('41'); await e.edit(b => b.replace(new vscode.Range(e.document.positionAt(p), e.document.positionAt(p + 2)), '42'));
      press('F5'); const r = await until(() => wrote('good.txt'), 20000); ok('F5 in an included script runs its main script, saved first', r && wrote('good.txt') === '42', wrote('good.txt') + ' unsaved: ' + e.document.isDirty);
      ok('one game open', engines() === 1, engines()); fs.unlinkSync(at('good.txt'));
      press('F5'); await until(() => wrote('good.txt'), 20000); ok('F5 again starts it over, still one open', wrote('good.txt') === '42' && engines() === 1, engines());
      press('Shift_L', 'F5'); await until(() => !engines(), 5000); ok('Shift+F5 closes it', !engines(), engines());
      await show('bad.c'); press('F5'); await until(() => engineMarks().length, 20000); const a = vscode.window.activeTextEditor; ok('a mistake in an included script: brings me to the line', engineMarks().join() === 'badpart.c:4' && path.basename(a.document.fileName) === 'badpart.c' && a.selection.active.line === 3, engineMarks() + ' cursor ' + path.basename(a.document.fileName) + ':' + (a.selection.active.line + 1));
      await sleep(2500); ok("the engine's error box stays open", engines() === 1, engines());
      await a.edit(b => b.insert(new vscode.Position(0, 0), '// x\n')); await sleep(300); ok('the mark goes away when I edit', !engineMarks().length); await vscode.commands.executeCommand('undo');
      await show('own.c'); press('F5'); await until(() => engineMarks().length, 20000); ok('a mistake in the main script itself', engineMarks().join() === 'own.c:5', engineMarks());
    }
  } catch (e) { log.push('STOPPED ' + e.stack); }
  fs.writeFileSync(path.join(out, 'result.txt'), log.join('\n') + '\n');
};
