'use strict';
// Reads the command help that comes with GameStudio's own editor (3DGSCommands.db): name, arguments, HTML text.
function readHelp(buf) {
  const H = new Map(); let p = 2;
  const str = () => {
    let l = buf[p++];
    if (l === 255) { l = buf.readUInt16LE(p); p += 2; if (l === 65535) { l = buf.readUInt32LE(p); p += 4; } }
    const r = buf.toString('latin1', p, p + l); p += l; return r;
  };
  try {
    while (p < buf.length) { const name = str(), args = str(), html = str(); if (name && !H.has(name)) H.set(name, { args: args.replace(/\s+/g, ' ').trim(), html }); }
  } catch (e) { /* a shorter file than expected: keep what was read */ }
  return H;
}
const ENT = { nbsp: ' ', lt: '<', gt: '>', quot: '"', amp: '&', auml: 'ä', ouml: 'ö', uuml: 'ü', deg: '°', middot: '·' };
const plain = s => s.replace(/<[^>]*>/g, '').replace(/&(#\d+|\w+);/g, (m, e) => e[0] === '#' ? String.fromCharCode(+e.slice(1)) : ENT[e] || m);
const esc = s => s.replace(/([\\`*_{}\[\]<>#|])/g, '\\$1');
function toMarkdown(html) {
  const code = [];
  let t = html.replace(/\r/g, '').replace(/<pre[^>]*>([\s\S]*?)<\/pre>/gi, (m, c) => { code.push(plain(c.replace(/<br\s*\/?>/gi, '\n')).replace(/\s+$/, '')); return '\u0001C' + (code.length - 1) + '\u0001'; });
  t = t.replace(/\s+/g, ' ')
    .replace(/<h[1-6][^>]*>(.*?)<\/h[1-6]>/gi, (m, c) => '\u0002H' + c + '\u0002h')
    .replace(/<tr[^>]*>/gi, '\u0002R').replace(/<\/td>\s*<td[^>]*>/gi, ' - ').replace(/<br\s*\/?>/gi, '\u0002N').replace(/<\/?(p|div|table|ul|ol)\b[^>]*>/gi, '\u0002P').replace(/<li[^>]*>/gi, '\u0002R')
    .replace(/<(b|strong)\b[^>]*>/gi, '\u0002B').replace(/<\/(b|strong)>/gi, '\u0002b');
  t = esc(plain(t)).replace(/\u0002H(.*?)\u0002h/g, (m, c) => { c = c.replace(/\u0002./g, '').trim(); return c ? '\n\n**' + c + '**\n\n' : ''; })
    .replace(/\u0002B(.*?)\u0002b/g, (m, c) => { const x = c.replace(/\u0002./g, ''), y = x.trim(); return y ? (/^\s/.test(x) ? ' ' : '') + '**' + y + '**' + (/\s$/.test(x) ? ' ' : '') : x; })
    .replace(/\u0002[bB]/g, '').replace(/\u0002R/g, '\n- ').replace(/\u0002N/g, '  \n').replace(/\u0002P/g, '\n\n');
  // the code goes in last, so nothing touches its spaces
  return t.replace(/\u0001C\d+\u0001/g, '\n\n$&\n\n').replace(/^[ \t]+(?=\S)/gm, '').replace(/^- *$/gm, '').replace(/\n{3,}/g, '\n\n').trim().replace(/\u0001C(\d+)\u0001/g, (m, i) => '```lite-c\n' + code[i] + '\n```');
}
module.exports = { readHelp, toMarkdown };
