// Counts the error marks Microsoft's C extension puts on the small game
const vscode = require('vscode'), path = require('path'), fs = require('fs');
exports.run = async () => {
  const L = []; for (const n of ['main.c', 'guard.c']) { const d = await vscode.workspace.openTextDocument(path.join(__dirname, 'game', n)); await vscode.window.showTextDocument(d); await new Promise(r => setTimeout(r, 9000)); const e = vscode.languages.getDiagnostics(d.uri); L.push(n + ' as ' + d.languageId + ': ' + e.length + ' marks' + e.slice(0, 12).map(x => '\n    line ' + (x.range.start.line + 1) + ': ' + x.message.split('\n')[0]).join('')); }
  L.push('C extension running: ' + !!(vscode.extensions.getExtension('ms-vscode.cpptools') || {}).isActive); fs.writeFileSync(path.join(process.env.LC_OUT, 'result.txt'), L.join('\n'));
};
