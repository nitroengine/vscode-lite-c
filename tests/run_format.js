// Runs inside a real VS Code: the format key, the cursor, a selection, and a script with an open bracket
const vscode = require('vscode'), path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
exports.run = async () => {
  const log = [], ok = (n, c, x) => log.push((c ? 'ok    ' : 'WRONG ') + n + (x !== undefined ? '  -> ' + JSON.stringify(x) : '')), sleep = t => new Promise(r => setTimeout(r, t)), dir = vscode.workspace.workspaceFolders[0].uri.fsPath;
  const open = async n => { const d = await vscode.workspace.openTextDocument(path.join(dir, n)), e = await vscode.window.showTextDocument(d, { preview: false }); for (let i = 0; i < 50 && d.languageId !== 'lite-c'; i++) await sleep(100); await sleep(400); return e; };
  try {
    await sleep(3000); let e = await open('untidy.c'); const before = e.document.getText(), at = before.indexOf('score') + 2; e.selection = new vscode.Selection(e.document.positionAt(at), e.document.positionAt(at));
    const key = () => execFileSync('python3', [path.join(__dirname, 'press.py'), 'Control_L', 'Shift_L', 'i']); await vscode.commands.executeCommand('workbench.action.focusActiveEditorGroup'); await sleep(500);
    key(); await sleep(1500); if (e.document.getText() === before) { log.push('      the key did nothing here; by command instead'); await vscode.commands.executeCommand('editor.action.formatDocument'); } await sleep(1500); const t = e.document.getText(), o = e.document.offsetAt(e.selection.active);
    ok('Format Document tidies it', /\r\n[ \t]+if \(score > 3\) score = 0;/.test(t), t.slice(0, 160)); ok('the cursor stays in its word', t.slice(o - 2, o + 3) === 'score', t.slice(o - 6, o) + '|' + t.slice(o, o + 6)); ok('Windows line ends kept', !/[^\r]\n/.test(t)); ok('{ on its own line, extra empty lines gone', /test\(\)\r\n\{\r\n/.test(t) && /\r\n\t* *\{\r\n[ \t]+score = 1;\r\n[ \t]+\}/.test(t) && !/\r\n\r\n\r\n/.test(t));
    await vscode.commands.executeCommand('undo'); await sleep(300); ok('one undo brings it back', e.document.getText() === before);
    e.selection = new vscode.Selection(5, 0, 5, 5); await vscode.commands.executeCommand('editor.action.formatSelection'); await sleep(800); const L = e.document.getText().split('\r\n'), B = before.split('\r\n'); ok('Format Selection changes only that line', L.every((x, i) => i === 5 ? x !== B[i] : x === B[i]), L[5]);
    await vscode.commands.executeCommand('undo'); await vscode.workspace.getConfiguration('lite-c').update('braces', 'sameLine', vscode.ConfigurationTarget.Global); await sleep(300); await vscode.commands.executeCommand('editor.action.formatDocument'); await sleep(800); ok('the setting for { at the end of the line', /if \(score == 2\) \{\r\n[ \t]+score = 1;\r\n/.test(e.document.getText())); await vscode.commands.executeCommand('undo');
    e = await open('open.c'); const q = e.document.getText(); await vscode.commands.executeCommand('editor.action.formatDocument'); await sleep(800); ok('an open bracket: nothing changes', e.document.getText() === q);
  } catch (x) { log.push('STOPPED ' + x.stack); }
  fs.writeFileSync(path.join(process.env.LC_OUT, 'result.txt'), log.join('\n') + '\n');
};
