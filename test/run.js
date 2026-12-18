// Node smoke test: parse sample exports (demo + small hand-written fixtures) and print key stats.
// Usage: node test/run.js [path/to/_chat.txt]
const fs = require('fs');
const path = require('path');
for (const f of ['lexicon', 'parser', 'analyze', 'demo']) require(path.join(__dirname, '..', 'js', f + '.js'));
const assert = require('assert');

// --- fixtures for format coverage ---
const android = [
  '12/31/25, 11:58 PM - Messages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them. Tap to learn more.',
  '12/31/25, 11:59 PM - Alex: happy new year!!! 🎉🎉',
  '1/1/26, 12:00 AM - Sam: HAPPY NEW YEAR 😂',
  '1/1/26, 12:01 AM - Sam: <Media omitted>',
  '1/1/26, 12:02 AM - Alex: love you guys',
  'second line of the same message',
  '1/13/26, 9:15 AM - Alex: This message was deleted',
  '1/13/26, 9:16 AM - Sam: IMG-20260113-WA0001.jpg (file attached)',
  '1/13/26, 1:16 PM - Sam: edited thing <This message was edited>',
].join('\n');
const a = WParser.parse(android);
assert.strictEqual(a.dateOrder, 'MDY');
assert.strictEqual(a.messages.length, 7);
assert.deepStrictEqual(a.participants.sort(), ['Alex', 'Sam']);
assert.strictEqual(a.messages[1].h, 0);
assert.strictEqual(a.messages[2].type, 'media');
assert.ok(a.messages[3].text.includes('second line'));
assert.strictEqual(a.messages[4].type, 'deleted');
assert.strictEqual(a.messages[5].media, 'image');
assert.ok(a.messages[6].edited && a.messages[6].text === 'edited thing');

const germanAndroid = '18.12.26, 14:03 - Fynn: Moin\n18.12.26, 14:04 - Kim: Bild weggelassen\n19.12.26, 00:10 - Kim: Gute Nacht';
const g = WParser.parse(germanAndroid);
assert.strictEqual(g.dateOrder, 'DMY');
assert.strictEqual(g.messages[1].media, 'image');
console.log('format fixtures OK');

// --- full analysis on demo or given file ---
const file = process.argv[2];
const text = file ? fs.readFileSync(file, 'utf8') : WDemo.generate(42);
const t0 = Date.now();
const parsed = WParser.parse(text);
const t1 = Date.now();
const years = [...new Set(parsed.messages.map(m => m.y))];
const S = WAnalyze.analyze(parsed, { year: file ? null : 2026, chatName: 'Test' });
const t2 = Date.now();
console.log(`parsed ${parsed.messages.length} msgs (${parsed.format}, ${parsed.dateOrder}, system ${parsed.systemCount}) in ${t1 - t0}ms, analyzed in ${t2 - t1}ms; years ${years}`);
const F = WAnalyze.fmt;
console.log('people', S.people.map(p => `${p.name}:${p.msgs}`).join(', '));
console.log('streak', S.streak, 'gap', F.dur(S.longestGap.ms), S.longestGap.breaker);
console.log('busiest', S.busiest.day, S.busiest.n, S.busiest.words);
console.log('peak month', S.peakMonth.key, 'peak slot', F.DAYS[S.peakSlot.dow], S.peakSlot.h, 'peakHour', S.peakHour);
console.log('marathon', F.durLong(S.marathon.dur), S.marathon.n);
console.log('gags', S.gags.map(g => `${g.phrase} (${g.days}d)`));
console.log('topics', S.topics.slice(0, 4).map(t => `${t.name}:${t.n}/${t.champ}`));
console.log('emoji', S.emojiTop.slice(0, 5));
console.log('domains', S.domains);
console.log('happiest', S.happiest && S.happiest.key, 'gloomiest', S.gloomiest && S.gloomiest.key);
for (const p of S.people) {
  console.log(`- ${p.name}: reply ${F.dur(p.medianReply)}, avgW ${p.avgWords.toFixed(1)}, dry ${F.pct(p.dryRate)}, double ${p.doubleTexts}, burst ${p.maxBurst.n}, opens ${p.opens}, closes ${p.closes}, laughs ${p.laughs} (${p.topLaugh}), longest laugh ${p.longestLaugh.length}, comedian ${p.comedianHits}, ignoredQ ${p.ignoredQuestions}, audio ${p.media.audio}, pos ${p.positivity.toFixed(2)}, bedtime ${p.bedtime}`);
  console.log('    signature', p.signature.map(s => `${s.w}(${s.z.toFixed(1)})`).join(' '));
}
console.log('archetypes', S.archetypes.map(a => `${a.person.name} → ${a.title}: ${a.reason}`));
console.log('pairs', S.pairs.slice(0, 3));
