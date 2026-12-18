/* Generates a fake but realistic WhatsApp group export (iOS format) so the app can be
 * tried without real data. Every name and message here is invented. */
(function (root) {
  'use strict';

  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const SHARED = [
    'wer ist heute abend dabei?', 'bin dabei', 'same', 'ok', 'jaa', 'klingt gut', 'wann genau?', 'um 8?', 'passt',
    'hat jemand meinen schlüssel gesehen', 'nicht schon wieder', 'was macht ihr so', 'nichts, netflix', 'lol',
    'ich hab so hunger', 'pizza?', 'döner > pizza', 'wir sollten mal wieder bouldern gehen', 'lass uns am wochenende was machen',
    'bin müde', 'gleich da', 'omw', 'sorry bin spät dran', 'wo seid ihr', 'vorne an der bar', 'hast du die folge gesehen?',
    'kein spoiler!!', 'das wetter ist so schlecht', 'regen regen regen', 'wer kommt mit zum festival?', 'tickets sind raus',
    'zu teuer', 'ich bin pleite', 'miete war fällig 😭', 'klausur morgen', 'viel glück!!', 'du schaffst das 💪',
    'how was your day', 'honestly not bad', 'that is so funny', 'wait what', 'no way', 'ich kann nicht mehr', 'stop',
    'der pizza vorfall bleibt legendär', 'das pizza vorfall meeting', 'erinnert ihr euch an den pizza vorfall',
    'wer hat den letzten kuchen gegessen', 'ich wars nicht', 'tobi wars', 'gute frage', 'kann ich bestätigen',
    'morgen training?', 'gym um 7', 'ich schwänze', 'beziehungsdrama in folge 3', 'tea ☕', 'erzähl!!',
  ];

  const PEOPLE = [
    { name: 'Lena Hoffmann', w: 1.4, reply: 1.2, burst: 0.55, night: 0.05, morning: 0.25, laugh: 0.12, emoji: ['😂', '🥰', '✨', '🙈'], audio: 0.002, img: 0.04, sticker: 0.01,
      lines: ['guten morgen ihr lieben ☀️', 'ich liebe euch 🥰', 'hahahahaha', 'okay aber hört zu', 'sooo also', 'ich muss euch was erzählen', 'ihr glaubt nicht was passiert ist', 'omg', 'das ist so süß', 'yoga war heute toll', 'wer will brunch am sonntag?', 'danke euch ❤️', 'sorry sorry sorry', 'ich bin so aufgeregt'] },
    { name: 'Jonas', w: 1.0, reply: 6, burst: 0.2, night: 0.28, morning: 0.01, laugh: 0.03, emoji: ['💀', '🤷'], audio: 0.002, img: 0.01, sticker: 0.002,
      lines: ['k', 'jo', 'hm', 'mal sehen', 'eventuell', 'kp', 'joa', 'zocken heute nacht?', 'ranked lobby offen', 'bin noch wach', 'kann nicht schlafen', 'gute nacht', 'gn', 'wer ist noch wach', 'interessant', 'nein.', 'vielleicht.'] },
    { name: 'Mia', w: 1.1, reply: 2.5, burst: 0.35, night: 0.06, morning: 0.12, laugh: 0.05, emoji: ['😅', '👀', '🎉'], audio: 0.07, img: 0.03, sticker: 0.002,
      lines: ['hab euch ne sprachnachricht geschickt', 'hört euch das an', 'kurz zusammengefasst:', 'also das war so: ich stand da an der kasse und dann kommt dieser typ und fragt mich ob ich ihm helfen kann und ich so ja klar und dann stellt sich raus dass er mein alter mathelehrer ist', 'wer hat zeit für einen roadtrip?', 'ich buch den airbnb', 'flug ist gebucht ✈️', 'sollen wir nicht mal wieder zusammen kochen?'] },
    { name: 'Tobi', w: 0.9, reply: 3, burst: 0.3, night: 0.1, morning: 0.05, laugh: 0.02, emoji: ['🔥', '😎', '🍻'], audio: 0.003, img: 0.02, sticker: 0.06,
      lines: ['ICH BIN WIEDER DA', 'LETS GOOO', 'wer kommt mit feiern', 'bier?', 'prost 🍻', 'kater des todes', 'nie wieder alkohol', 'party bei mir samstag!!', 'hab den witz verstanden', 'warum ist das so lustig', 'guckt euch das an https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.instagram.com/reel/xyz', 'https://vm.tiktok.com/abc'] },
  ];

  function pad(n) { return String(n).padStart(2, '0'); }

  function generate(seed = 42) {
    const r = rng(seed);
    const pick = a => a[Math.floor(r() * a.length)];
    const out = [];
    const start = new Date(2025, 10, 3, 18, 12, 0);
    const end = new Date(2026, 11, 17, 23, 0, 0);
    const stamp = d => `[${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${String(d.getFullYear()).slice(2)}, ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}]`;
    out.push(`${stamp(start)} Die Gang 🍕: \u200eMessages and calls are end-to-end encrypted. No one outside of this chat, not even WhatsApp, can read or listen to them.`);
    out.push(`${stamp(new Date(start.getTime() + 1000))} Lena Hoffmann: Willkommen in der Gang!! wer hat den besten pizza laden gefunden?`);

    let t = new Date(start.getTime() + 60000);
    const silenceFrom = new Date(2026, 7, 4).getTime(), silenceTo = new Date(2026, 7, 19, 14).getTime();
    const partyDay = new Date(2026, 5, 20).toDateString();
    while (t < end) {
      // advance to next session start
      const day = new Date(t);
      const weekend = day.getDay() === 0 || day.getDay() === 6;
      const month = day.getMonth();
      const intensity = (weekend ? 1.4 : 1) * (month >= 4 && month <= 6 ? 1.5 : 1) * (day.getFullYear() === 2026 ? 1.1 : 0.7);
      t = new Date(t.getTime() + (-Math.log(1 - r()) * 6 / intensity) * 3600e3);
      if (t.getTime() > silenceFrom && t.getTime() < silenceTo) t = new Date(silenceTo + r() * 3600e3);
      const isParty = t.toDateString() === partyDay;
      // pick start hour by personalities: shift sessions out of sleep time
      if (t.getHours() >= 2 && t.getHours() < 7 && r() > 0.15) t.setHours(7 + Math.floor(r() * 3), Math.floor(r() * 60));

      let sender = pick(PEOPLE.filter(p => r() < p.w / 1.4) || PEOPLE) || PEOPLE[0];
      const len = isParty ? 260 : Math.floor(3 + -Math.log(1 - r()) * 14);
      let prevSender = null;
      for (let k = 0; k < len; k++) {
        const h = t.getHours();
        if (h < 6 && r() > (sender.night * 3)) { // only night owls write at night
          const cand = PEOPLE.filter(p => p.night > 0.1);
          sender = cand[Math.floor(r() * cand.length)];
        }
        let text;
        const x = r();
        const p = sender;
        if (h >= 6 && h <= 9 && x < 0.04 && p.morning > 0.1) text = pick(['guten morgen ☀️', 'morgen ihr lieben', 'gm']);
        else if ((h >= 23 || h < 2) && x < 0.05) text = pick(['gute nacht', 'gn', 'gute nacht ihr lieben 💤', 'schlaft gut']);
        else if (x < p.audio) text = '\u200eaudio omitted';
        else if (x < p.audio + p.img) text = '\u200eimage omitted';
        else if (x < p.audio + p.img + p.sticker) text = '\u200esticker omitted';
        else if (x < p.audio + p.img + p.sticker + 0.004) text = '\u200eThis message was deleted.';
        else if (prevSender && prevSender.name === 'Tobi' && r() < 0.35) text = pick(['hahahaha', 'HAHAHA', '😂😂😂', 'lol', 'ich kann nicht 😂', 'hahahahahahahahahaha', 'xD']);
        else if (r() < p.laugh) text = pick(['haha', 'hahaha', 'hehe', '😂', 'lol']);
        else if (r() < 0.45) text = pick(p.lines);
        else text = pick(SHARED);
        if (r() < 0.25 && !text.startsWith('\u200e')) text += ' ' + pick(p.emoji);
        if (r() < 0.01 && !text.startsWith('\u200e')) text += ' \u200e<This message was edited>';
        out.push(`${stamp(t)} ${p.name}: ${text}`);
        prevSender = p;
        // next sender and delay
        if (r() > p.burst) {
          const others = PEOPLE.filter(q => q !== p);
          const tot = others.reduce((s, q) => s + q.w, 0);
          let y = r() * tot;
          for (const q of others) { y -= q.w; if (y <= 0) { sender = q; break; } }
          t = new Date(t.getTime() + (-Math.log(1 - r()) * sender.reply * (isParty ? 0.15 : 1)) * 60e3 + 3000);
        } else {
          t = new Date(t.getTime() + (5 + r() * 40) * 1000);
          if (r() < 0.04) t = new Date(t.getTime() + (25 + r() * 120) * 60e3);
        }
      }
    }
    return out.join('\n') + '\n';
  }

  root.WDemo = { generate, chatName: 'Die Gang 🍕' };
})(typeof window !== 'undefined' ? window : globalThis);
