// Edge-case smoke test: zip reading (stored + deflated), and drawing every card against a mock
// canvas for 1:1 chats, tiny chats, single-sender chats and all-time mode. Usage: node test/edge.js
const path = require('path');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
for (const f of ['zip', 'lexicon', 'parser', 'analyze', 'demo']) require(path.join(__dirname, '..', 'js', f + '.js'));

// --- mock canvas ---
function mockCtx() {
  const state = { font: '10px x' };
  return new Proxy({}, {
    get(_, k) {
      if (k === 'measureText') return s => ({ width: String(s).length * (parseFloat(state.font.split(' ')[1]) || 10) * 0.55 });
      if (k === 'createImageData') return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
      if (k === 'letterSpacing') return '0px';
      if (k in state) return state[k];
      return () => {};
    },
    set(_, k, v) { state[k] = v; return true; },
    has(_, k) { return k === 'letterSpacing'; },
  });
}
global.document = { createElement: () => ({ getContext: mockCtx, width: 0, height: 0 }) };
require(path.join(__dirname, '..', 'js', 'cards.js'));

function drawAll(label, text, year) {
  const parsed = WParser.parse(text);
  const S = WCards.attachShortNames(WAnalyze.analyze(parsed, { year, chatName: label }));
  const cards = WCards.availableCards(S);
  const canvas = { width: 0, height: 0, getContext: mockCtx };
  const failed = [];
  for (const c of cards) {
    try { WCards.renderCard(canvas, c, S, { quotes: true }); WCards.renderCard(canvas, c, S, { quotes: false }); }
    catch (e) { failed.push(c.id + ': ' + e.message); }
  }
  console.log(`${label}: ${parsed.messages.length} msgs, ${S.people.length} people, ${cards.length} cards${failed.length ? ' FAILED ' + failed.join('; ') : ' OK'}`);
  if (failed.length) process.exitCode = 1;
}

const demo = WDemo.generate(42);
drawAll('demo 2026', demo, 2026);
drawAll('demo all-time', demo, null);
// 1:1 chat: keep two people only
drawAll('1:1', demo.split('\n').filter(l => /\] (Lena Hoffmann|Jonas):/.test(l)).join('\n'), 2026);
// tiny chat
drawAll('tiny', demo.split('\n').filter(l => /\] (Lena Hoffmann|Mia):/.test(l)).slice(0, 25).join('\n'), null);
// single sender
drawAll('solo', demo.split('\n').filter(l => /\] Tobi:/.test(l)).slice(0, 300).join('\n'), null);
// different format: US Android with 12h clock and phone-number sender
let t = new Date(2026, 0, 1, 9, 0).getTime();
const lines = [];
for (let i = 0; i < 400; i++) {
  t += (1 + (i * 7919) % 300) * 60000;
  const d = new Date(t);
  const h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM', h12 = h % 12 || 12;
  const who = i % 3 ? 'Sam' : '+1 (555) 010-2345';
  lines.push(`${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}, ${h12}:${String(d.getMinutes()).padStart(2, '0')}\u202f${ap} - ${who}: ${['lol ok', 'we should get pizza', 'omw', 'love you', 'haha what?', '<Media omitted>'][i % 6]}`);
}
drawAll('US android', lines.join('\n'), 2026);

// --- zip: stored (our writer) and deflated (python zipfile) ---
(async () => {
  const enc = new TextEncoder();
  const stored = WZip.makeZip([{ name: '_chat.txt', data: enc.encode(demo) }, { name: 'IMG-1.jpg', data: new Uint8Array([1, 2, 3]) }]);
  const a = await WZip.extractChatTexts(stored);
  console.log('stored zip:', a.length === 1 && a[0].text === demo ? 'OK' : 'FAILED');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wz'));
  fs.writeFileSync(path.join(dir, '_chat.txt'), demo);
  execFileSync('python3', ['-c', `import zipfile,sys;z=zipfile.ZipFile(sys.argv[1]+'/c.zip','w',zipfile.ZIP_DEFLATED);z.write(sys.argv[1]+'/_chat.txt','_chat.txt');z.close()`, dir]);
  const buf = fs.readFileSync(path.join(dir, 'c.zip'));
  const b = await WZip.extractChatTexts(new Blob([buf]));
  console.log('deflated zip:', b.length === 1 && b[0].text === demo ? 'OK' : 'FAILED');
  fs.rmSync(dir, { recursive: true });
})();
