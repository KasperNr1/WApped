/* The analysis engine: turns parsed messages into the stats every card needs. */
(function (root) {
  'use strict';
  const L = root.WLex;

  // ---------- helpers ----------
  const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const SESSION_GAP = 4 * HOUR;     // silence that ends a "conversation"
  const MARATHON_GAP = 20 * MIN;    // max pause inside a marathon session
  const DOUBLE_TEXT_GAP = 20 * MIN; // texting again after this long without reply = double text
  const REPLY_MAX = 12 * HOUR;      // ignore "replies" slower than this

  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const MONTHS_S = MONTHS.map(m => m.slice(0, 3));
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  const fmt = {
    n(x) { return Math.round(x).toLocaleString('en-US'); },
    pct(x, d = 0) { return (x * 100).toFixed(d) + '%'; },
    dur(ms) {
      if (ms == null || !isFinite(ms)) return '–';
      const s = ms / 1000;
      if (s < 60) return Math.round(s) + ' sec';
      if (s < 3600) return Math.round(s / 60) + ' min';
      if (s < 86400) { const h = s / 3600; return (h < 10 ? h.toFixed(1).replace(/\.0$/, '') : Math.round(h)) + ' h'; }
      const d = s / 86400; return (d < 10 ? d.toFixed(1).replace(/\.0$/, '') : Math.round(d)) + ' days';
    },
    durLong(ms) {
      const m = Math.round(ms / MIN);
      if (m < 60) return m + ' minutes';
      const h = Math.floor(m / 60), r = m % 60;
      return h + 'h ' + String(r).padStart(2, '0') + 'm';
    },
    date(t) { const d = new Date(t); return d.getDate() + ' ' + MONTHS_S[d.getMonth()] + ' ' + d.getFullYear(); },
    dateShort(t) { const d = new Date(t); return d.getDate() + ' ' + MONTHS_S[d.getMonth()]; },
    dayKeyToDate(k) { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d).getTime(); },
    time(h, m) { return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); },
    hour(h) { return String(h).padStart(2, '0') + ':00'; },
    MONTHS, MONTHS_S, DAYS,
  };

  const URL_RE = /https?:\/\/[^\s]+|www\.[^\s]+/gi;
  const EMOJI_RE = /(?:\p{Extended_Pictographic}\uFE0F?[\u{1F3FB}-\u{1F3FF}]?(?:\u200D\p{Extended_Pictographic}\uFE0F?[\u{1F3FB}-\u{1F3FF}]?)*)|[\u{1F1E6}-\u{1F1FF}]{2}/gu;
  const WORD_RE = /[\p{L}][\p{L}\p{N}'’]*/gu;
  const NON_EMOJI = new Set(['©', '®', '™', '‼', '⁉', '↔', '▪', '▫', '◻', '◼', '☑', '✔', '✖', '〰', '〽', '㊗', '㊙']);

  const DOMAIN_NAMES = [
    [/(^|\.)youtu(\.be|be\.com)$/, 'YouTube'], [/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)tiktok\.com$/, 'TikTok'],
    [/(^|\.)spotify\.(com|link)$/, 'Spotify'], [/(^|\.)(twitter|x)\.com$/, 'X / Twitter'], [/(^|\.)reddit\.com$|redd\.it$/, 'Reddit'],
    [/(^|\.)maps\.(google|app\.goo)\.|goo\.gl$|maps\.apple\.com$/, 'Maps'], [/(^|\.)amazon\.|amzn\./, 'Amazon'],
    [/(^|\.)netflix\.com$/, 'Netflix'], [/(^|\.)wikipedia\.org$/, 'Wikipedia'], [/(^|\.)facebook\.com$|fb\.watch$/, 'Facebook'],
    [/(^|\.)github\.com$/, 'GitHub'], [/(^|\.)linkedin\.com$/, 'LinkedIn'], [/(^|\.)twitch\.tv$/, 'Twitch'],
    [/(^|\.)vm\.tiktok\.com$/, 'TikTok'], [/(^|\.)music\.apple\.com$/, 'Apple Music'], [/(^|\.)pinterest\./, 'Pinterest'],
    [/(^|\.)chat\.whatsapp\.com$/, 'WhatsApp'], [/(^|\.)docs\.google\.com$/, 'Google Docs'], [/(^|\.)airbnb\./, 'Airbnb'],
  ];
  function domainName(host) {
    host = host.toLowerCase().replace(/^www\./, '').replace(/[),.;!?]+$/, '');
    for (const [re, n] of DOMAIN_NAMES) if (re.test(host)) return n;
    return host;
  }

  const median = a => {
    if (!a.length) return null;
    const s = Float64Array.from(a).sort();
    const m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };
  const normEmoji = e => e.replace(/[\u{1F3FB}-\u{1F3FF}\uFE0F]/gu, '');
  const inc = (map, k, by = 1) => map.set(k, (map.get(k) || 0) + by);
  const topN = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

  const POS_SET = new Set(L.POS), NEG_SET = new Set(L.NEG);
  function lexHit(set, tok) {
    if (set.has(tok)) return true;
    for (let k = 5; k < tok.length && k <= 12; k++) if (set.has(tok.slice(0, k))) return true;
    return false;
  }

  function newPerson(name, idx) {
    return {
      name, idx, msgs: 0, texts: 0, words: 0, chars: 0,
      emojiCount: 0, emojis: new Map(), wordFreq: new Map(), wordDays: new Map(), wordLastDay: new Map(),
      laughs: 0, laughStyles: new Map(), longestLaugh: '',
      media: { image: 0, video: 0, audio: 0, sticker: 0, gif: 0, document: 0, contact: 0, location: 0, poll: 0, other: 0 },
      mediaTotal: 0, links: 0, deleted: 0, edited: 0, calls: 0,
      questions: 0, ignoredQuestions: 0, love: 0, hearts: 0, sorry: 0, thanks: 0,
      gm: 0, gn: 0, gnMinutes: [], plans: 0, late: 0,
      caps: 0, ellipsis: 0, excl: 0, periodEnd: 0, lowerStart: 0, multiQ: 0, dry: 0,
      hours: new Array(24).fill(0), replyTimes: [], doubleTexts: 0,
      maxBurst: { n: 0, start: 0, end: 0 }, opens: 0, closes: 0, comedianHits: 0,
      pos: 0, neg: 0, topics: new Array(L.TOPICS.length).fill(0),
      longest: { words: 0, text: '', t: 0 },
    };
  }

  /**
   * @param parsed  output of WParser.parse
   * @param opts    { year: number|null, chatName: string }
   */
  function analyze(parsed, opts = {}) {
    const year = opts.year || null;
    const all = parsed.messages;
    const msgs = year ? all.filter(m => m.y === year) : all;
    if (!msgs.length) throw new Error('No messages found' + (year ? ' in ' + year : '') + '.');

    // ----- people, ordered by message count -----
    const cnt = new Map();
    for (const m of msgs) inc(cnt, m.sender);
    const names = [...cnt.entries()].sort((a, b) => b[1] - a[1]).map(e => e[0]);
    const P = new Map(names.map((n, i) => [n, newPerson(n, i)]));
    const people = names.map(n => P.get(n));
    const isGroup = people.length > 2;

    // ----- global accumulators -----
    const daily = new Map(), monthly = new Map(), dayWords = new Map();
    const hourly = new Array(24).fill(0);
    const heat = Array.from({ length: 7 }, () => new Array(24).fill(0));
    const emojiAll = new Map(), domains = new Map(), ngrams = new Map();
    const monthMood = new Map(); // key -> [score, n]
    const topicTotals = new Array(L.TOPICS.length).fill(0);
    let totalWords = 0, totalEmoji = 0, totalLaughs = 0, totalChars = 0;
    const laughFlag = new Uint8Array(msgs.length);
    const isQuestion = new Uint8Array(msgs.length);

    // ----- per-message pass -----
    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i];
      const p = P.get(m.sender);
      p.msgs++;
      p.hours[m.h]++;
      hourly[m.h]++;
      heat[m.dow][m.h]++;
      inc(daily, m.day);
      const mk = m.day.slice(0, 7);
      inc(monthly, mk);
      if (m.edited) p.edited++;
      if (m.type === 'deleted') { p.deleted++; continue; }
      if (m.type === 'call') { p.calls++; continue; }
      if (m.type === 'media') { p.media[m.media]++; p.mediaTotal++; continue; }

      // text message
      const raw = m.text;
      p.texts++;
      p.chars += raw.length; totalChars += raw.length;
      const urls = raw.match(URL_RE);
      let text = raw;
      if (urls) {
        p.links += urls.length;
        for (const u of urls) {
          const host = u.replace(/^https?:\/\//i, '').split(/[\/?#]/)[0];
          if (host) inc(domains, domainName(host));
        }
        text = raw.replace(URL_RE, ' ');
      }
      const lower = text.toLowerCase();
      const tokens = lower.match(WORD_RE) || [];
      const nw = tokens.length;
      p.words += nw; totalWords += nw;
      if (nw > p.longest.words) p.longest = { words: nw, text: raw, t: m.t };
      if (nw <= 2 && !urls) p.dry++;

      // emojis
      const ems = text.match(EMOJI_RE);
      if (ems) {
        for (const e0 of ems) {
          if (NON_EMOJI.has(e0) || /^[\d#*]$/.test(e0)) continue;
          const e = normEmoji(e0);
          if (!e) continue;
          inc(p.emojis, e); inc(emojiAll, e); p.emojiCount++; totalEmoji++;
        }
      }

      // laughs
      let lc = 0;
      const lt = text.match(L.LAUGH_RE);
      if (lt) {
        for (const tok of lt) {
          lc++; inc(p.laughStyles, L.laughStyle(tok));
          if (/^a?h[ah]+$/i.test(tok) && tok.length > p.longestLaugh.length) p.longestLaugh = tok;
        }
      }
      const le = text.match(L.LAUGH_EMOJI_RE);
      if (le) for (const e of le) { lc++; inc(p.laughStyles, normEmoji(e)); }
      if (lc) { p.laughs += lc; totalLaughs += lc; laughFlag[i] = 1; }

      // questions & punctuation personality
      if (text.includes('?')) { p.questions++; isQuestion[i] = 1; }
      const trimmed = text.trim();
      const letters = trimmed.match(/\p{L}/gu);
      if (letters && letters.length >= 5 && trimmed === trimmed.toUpperCase() && trimmed !== trimmed.toLowerCase()) p.caps++;
      if (/\.\.\.|…/.test(trimmed)) p.ellipsis++;
      if (/!!/.test(trimmed)) p.excl++;
      if (/\?\?/.test(trimmed)) p.multiQ++;
      if (trimmed.length > 3 && /[^.]\.$/.test(trimmed)) p.periodEnd++;
      if (/^\p{Ll}/u.test(trimmed)) p.lowerStart++;

      // keyword families
      const count = re => { const r = lower.match(re); return r ? r.length : 0; };
      p.love += count(L.LOVE_RE);
      p.hearts += (text.match(L.HEART_RE) || []).length;
      p.sorry += count(L.SORRY_RE);
      p.thanks += count(L.THANKS_RE);
      p.plans += count(L.PLAN_RE);
      p.late += count(L.LATE_RE);
      if (nw <= 8 && L.GM_RE.test(lower)) p.gm++;
      if (nw <= 10 && L.GN_RE.test(lower)) {
        p.gn++;
        p.gnMinutes.push(m.h < 12 ? (m.h + 24) * 60 + m.mi : m.h * 60 + m.mi);
      }
      for (let k = 0; k < L.TOPICS.length; k++) {
        if (L.TOPICS[k][2].test(lower)) { p.topics[k]++; topicTotals[k]++; }
      }

      // sentiment
      let pos = 0, neg = 0;
      for (const tok of tokens) {
        if (lexHit(POS_SET, tok)) pos++;
        else if (lexHit(NEG_SET, tok)) neg++;
      }
      pos += (text.match(L.POS_EMOJI) || []).length;
      neg += (text.match(L.NEG_EMOJI) || []).length;
      p.pos += pos; p.neg += neg;
      if (pos || neg) {
        const mm = monthMood.get(mk) || [0, 0];
        mm[0] += pos - neg; mm[1] += pos + neg;
        monthMood.set(mk, mm);
      }

      // word frequencies (for signature words & busiest-day topics)
      let dw = dayWords.get(m.day);
      if (!dw) { dw = new Map(); dayWords.set(m.day, dw); }
      for (const tok of tokens) {
        if (tok.length < 3 || L.STOP.has(tok)) continue;
        inc(p.wordFreq, tok);
        inc(dw, tok);
        if (p.wordLastDay.get(tok) !== m.day) { p.wordLastDay.set(tok, m.day); inc(p.wordDays, tok); }
      }

      // n-grams (running gags), deduped per message
      // running gags are short phrases: only look at short messages (ignores forwards / copy-pastes)
      const toks = tokens;
      if (toks.length >= 2 && toks.length <= 15) {
        const seen = new Set();
        for (let n = 2; n <= 4; n++) {
          for (let s = 0; s + n <= toks.length; s++) {
            const g = toks.slice(s, s + n);
            if (L.STOP.has(g[0]) && L.STOP.has(g[n - 1])) continue;
            if (g.every(w => L.STOP.has(w) || w.length < 3)) continue;
            const key = g.join(' ');
            if (seen.has(key)) continue;
            seen.add(key);
            let e = ngrams.get(key);
            if (!e) { e = { n: 0, days: 0, last: '', by: new Map() }; ngrams.set(key, e); }
            e.n++;
            inc(e.by, m.sender);
            if (e.last !== m.day) { e.last = m.day; e.days++; }
          }
        }
      }
    }

    // ----- sequential pass: replies, bursts, sessions, double texts, comedian -----
    const nextDiffT = new Float64Array(msgs.length).fill(Infinity);
    for (let i = msgs.length - 2; i >= 0; i--) {
      nextDiffT[i] = msgs[i + 1].sender !== msgs[i].sender ? msgs[i + 1].t : nextDiffT[i + 1];
    }
    const sessions = [];
    let sess = null, burstStart = 0;
    let marathon = { dur: 0, n: 0, start: 0, end: 0 }, mStart = 0, mCount = 0;
    const pairs = new Map();
    let longestGap = { ms: 0, from: 0, to: 0, breaker: null, text: '' };

    for (let i = 0; i < msgs.length; i++) {
      const m = msgs[i], p = P.get(m.sender);
      const prev = i > 0 ? msgs[i - 1] : null;
      const gap = prev ? m.t - prev.t : Infinity;

      if (prev && gap > longestGap.ms) longestGap = { ms: gap, from: prev.t, to: m.t, breaker: m.sender, text: m.text };

      // conversations
      if (!sess || gap >= SESSION_GAP) {
        if (sess) { sessions.push(sess); P.get(prev.sender).closes++; }
        sess = { start: m.t, end: m.t, n: 0, opener: m.sender };
        p.opens++;
      }
      sess.end = m.t; sess.n++;

      // marathon (continuous chatting)
      if (!prev || gap > MARATHON_GAP) { mStart = m.t; mCount = 0; }
      mCount++;
      if (m.t - mStart > marathon.dur) marathon = { dur: m.t - mStart, n: mCount, start: mStart, end: m.t };

      if (prev && prev.sender !== m.sender) {
        if (gap < REPLY_MAX) p.replyTimes.push(gap);
        if (gap < 10 * MIN) { const k = [prev.sender, m.sender].sort().join('\u0000'); inc(pairs, k); }
      } else if (prev && prev.sender === m.sender && gap >= DOUBLE_TEXT_GAP && gap < SESSION_GAP * 6) {
        p.doubleTexts++;
      }
      // a burst = uninterrupted messages by one person, no pause longer than an hour
      if (!prev || prev.sender !== m.sender || gap > HOUR) burstStart = i;
      const burstLen = i - burstStart + 1;
      if (burstLen > p.maxBurst.n) p.maxBurst = { n: burstLen, start: msgs[burstStart].t, end: m.t };

      // comedian: someone else laughs within 3 minutes
      if (m.type === 'text') {
        for (let j = i + 1; j < msgs.length && j <= i + 4 && msgs[j].t - m.t <= 3 * MIN; j++) {
          if (msgs[j].sender !== m.sender && laughFlag[j]) { p.comedianHits++; break; }
        }
      }
      // ignored question: nobody else says anything for 4h+
      if (isQuestion[i] && nextDiffT[i] - m.t >= SESSION_GAP && i < msgs.length - 1) p.ignoredQuestions++;
    }
    if (sess) { sessions.push(sess); P.get(msgs[msgs.length - 1].sender).closes++; }

    // ----- day-level stats -----
    const dayKeys = [...daily.keys()].sort();
    let streak = { n: 0, start: '', end: '' }, run = 0, runStart = '';
    for (let i = 0; i < dayKeys.length; i++) {
      const cur = fmt.dayKeyToDate(dayKeys[i]);
      const prevD = i ? fmt.dayKeyToDate(dayKeys[i - 1]) : null;
      if (prevD !== null && Math.round((cur - prevD) / DAY) === 1) run++;
      else { run = 1; runStart = dayKeys[i]; }
      if (run > streak.n) streak = { n: run, start: runStart, end: dayKeys[i] };
    }
    const firstT = msgs[0].t, lastT = msgs[msgs.length - 1].t;
    const rangeStart = year ? new Date(year, 0, 1).getTime() : fmt.dayKeyToDate(msgs[0].day);
    const rangeEnd = year ? Math.min(new Date(year, 11, 31).getTime(), fmt.dayKeyToDate(msgs[msgs.length - 1].day)) : fmt.dayKeyToDate(msgs[msgs.length - 1].day);
    const daysInRange = Math.max(1, Math.round((rangeEnd - rangeStart) / DAY) + 1);

    let busiest = { day: '', n: 0 };
    for (const [k, v] of daily) if (v > busiest.n) busiest = { day: k, n: v };
    const busiestWords = topN(dayWords.get(busiest.day) || new Map(), 30)
      .filter(([w]) => !/^(ha|he|lo|xd)/.test(w)).slice(0, 4).map(e => e[0]);
    const busiestBy = new Map();
    for (const m of msgs) if (m.day === busiest.day) inc(busiestBy, m.sender);

    // months (continuous range)
    const months = [];
    {
      const [y0, m0] = msgs[0].day.split('-').map(Number);
      const [y1, m1] = msgs[msgs.length - 1].day.split('-').map(Number);
      for (let y = y0, mo = m0; y < y1 || (y === y1 && mo <= m1); mo === 12 ? (y++, mo = 1) : mo++) {
        const k = y + '-' + String(mo).padStart(2, '0');
        const mm = monthMood.get(k);
        months.push({ key: k, y, mo, n: monthly.get(k) || 0, mood: mm && mm[1] >= 5 ? mm[0] / mm[1] : null });
      }
    }
    const peakMonth = months.reduce((a, b) => (b.n > a.n ? b : a), months[0]);
    const moodMonths = months.filter(m => m.mood !== null && m.n >= 30);
    const happiest = moodMonths.length ? moodMonths.reduce((a, b) => (b.mood > a.mood ? b : a)) : null;
    const gloomiest = moodMonths.length > 1 ? moodMonths.reduce((a, b) => (b.mood < a.mood ? b : a)) : null;

    // heatmap peak
    let peakSlot = { dow: 0, h: 0, n: -1 };
    for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) if (heat[d][h] > peakSlot.n) peakSlot = { dow: d, h, n: heat[d][h] };
    const peakHour = hourly.indexOf(Math.max(...hourly));
    const nightMsgs = hourly.slice(0, 5).reduce((a, b) => a + b, 0);

    // ----- running gags -----
    let gags = [...ngrams.entries()]
      .filter(([, e]) => e.days >= 3 && e.n >= 4)
      .map(([k, e]) => ({ phrase: k, n: e.n, days: e.days, words: k.split(' ').length, by: topN(e.by, 1)[0], score: e.days * Math.pow(k.split(' ').length, 0.9) }))
      .sort((a, b) => b.score - a.score);
    const kept = [];
    for (const g of gags) {
      if (kept.length >= 6) break;
      // skip if contained in / contains an already-kept phrase with a similar count
      const gt = g.phrase.split(' ');
      if (kept.some(k => {
        if (k.phrase.includes(g.phrase) || g.phrase.includes(k.phrase)) return true;
        const kt = k.phrase.split(' ');
        const shared = gt.filter(w => kt.includes(w)).length;
        return shared >= Math.min(gt.length, kt.length) - 1 && Math.abs(k.n - g.n) / Math.max(k.n, g.n) < 0.3;
      })) continue;
      kept.push(g);
    }
    gags = kept;

    // ----- per-person derived metrics -----
    const totalMsgs = msgs.length;
    const nSessions = sessions.length;
    for (const p of people) {
      p.share = p.msgs / totalMsgs;
      p.avgWords = p.texts ? p.words / p.texts : 0;
      p.dryRate = p.texts ? p.dry / p.texts : 0;
      p.medianReply = median(p.replyTimes);
      p.fastReplies = p.replyTimes.length ? p.replyTimes.filter(x => x < MIN).length / p.replyTimes.length : 0;
      p.nightShare = p.msgs ? p.hours.slice(0, 5).reduce((a, b) => a + b, 0) / p.msgs : 0;
      p.morningShare = p.msgs ? p.hours.slice(5, 9).reduce((a, b) => a + b, 0) / p.msgs : 0;
      p.peakHour = p.hours.indexOf(Math.max(...p.hours));
      p.openShare = nSessions ? p.opens / nSessions : 0;
      p.closeShare = nSessions ? p.closes / nSessions : 0;
      p.uniqueWords = p.wordFreq.size;
      p.richness = p.words ? p.uniqueWords / Math.sqrt(p.words) : 0;
      p.positivity = p.pos + p.neg ? (p.pos - p.neg) / (p.pos + p.neg) : 0;
      p.topEmojis = topN(p.emojis, 5);
      p.topLaugh = topN(p.laughStyles, 1)[0] || null;
      p.bedtime = p.gnMinutes.length >= 3 ? median(p.gnMinutes) : null;
      const r = x => (p.texts ? x / p.texts : 0);
      p.punct = {
        caps: r(p.caps), ellipsis: r(p.ellipsis), excl: r(p.excl), periodEnd: r(p.periodEnd),
        lowerStart: r(p.lowerStart), multiQ: r(p.multiQ), emoji: r(p.emojiCount),
      };
    }

    // ----- signature words: weighted log-odds with informative Dirichlet prior (Monroe et al. 2008) -----
    const globalFreq = new Map();
    for (const p of people) for (const [w, c] of p.wordFreq) inc(globalFreq, w, c);
    let globalTotal = 0;
    for (const c of globalFreq.values()) globalTotal += c;
    const A0 = Math.min(5000, globalTotal);
    for (const p of people) {
      p.signature = [];
      if (people.length < 2) continue;
      let ni = 0; for (const c of p.wordFreq.values()) ni += c;
      const nj = globalTotal - ni;
      const scored = [];
      for (const [w, yi] of p.wordFreq) {
        if (yi < 3 || (p.wordDays.get(w) || 0) < 2 || /\d/.test(w) || /^(ha|he|hi|lo|xd|ja)\1*/.test(w)) continue;
        const yj = globalFreq.get(w) - yi;
        const aw = A0 * globalFreq.get(w) / globalTotal;
        const d = Math.log((yi + aw) / (ni + A0 - yi - aw)) - Math.log((yj + aw) / (nj + A0 - yj - aw));
        const z = d / Math.sqrt(1 / (yi + aw) + 1 / (yj + aw));
        scored.push({ w, z, yi, yj });
      }
      scored.sort((a, b) => b.z - a.z);
      p.signature = scored.slice(0, 5).filter(s => s.z > 1.5);
    }

    // ----- pairs (groups) -----
    const pairList = [...pairs.entries()].map(([k, n]) => {
      const [a, b] = k.split('\u0000');
      return { a, b, n };
    }).filter(x => x.a !== x.b).sort((x, y) => y.n - x.n);

    // ----- topics -----
    const topics = L.TOPICS.map((t, k) => {
      let champ = null;
      for (const p of people) if (p.topics[k] > 0 && (!champ || p.topics[k] > champ.topics[k])) champ = p;
      return { name: t[0], emoji: t[1], n: topicTotals[k], champ: champ ? champ.name : null, champN: champ ? champ.topics[k] : 0 };
    }).filter(t => t.n > 0).sort((a, b) => b.n - a.n);

    // ----- origin story (all-time, not year-filtered) -----
    const firstEver = all.find(m => m.type === 'text' && m.text) || all[0];
    const chatAgeDays = Math.round((all[all.length - 1].t - all[0].t) / DAY);

    const S = {
      chatName: opts.chatName || 'Your chat',
      year, isGroup, people, P,
      totalMsgs, totalWords, totalEmoji, totalLaughs, totalChars,
      totalMedia: people.reduce((s, p) => s + p.mediaTotal, 0),
      firstT, lastT, daysInRange, activeDays: daily.size,
      streak, longestGap, busiest: { ...busiest, words: busiestWords, by: topN(busiestBy, 3) },
      months, peakMonth, happiest, gloomiest,
      hourly, heat, peakSlot, peakHour, nightShare: nightMsgs / totalMsgs,
      sessions: nSessions, marathon,
      emojiTop: topN(emojiAll, 10), emojiUnique: emojiAll.size,
      domains: topN(domains, 5), totalLinks: people.reduce((s, p) => s + p.links, 0),
      gags, pairs: pairList, topics,
      firstEver, chatAgeDays, firstEverT: all[0].t,
      totalAllTime: all.length,
    };
    S.archetypes = assignArchetypes(S);
    return S;
  }

  // ---------- archetypes ("chat aura") ----------
  const ARCHETYPES = [
    { id: 'yapper', title: 'The Yapper', emoji: '🗣️', ref: S => 1 / S.people.length, v: p => p.share, why: p => `wrote ${fmt.pct(p.share)} of all messages` },
    { id: 'nightowl', title: 'The Night Owl', emoji: '🦉', ref: () => 0.06, v: p => p.nightShare, why: p => `${fmt.pct(p.nightShare)} of their messages are sent between 00:00 and 05:00` },
    { id: 'earlybird', title: 'The Early Bird', emoji: '🐓', ref: () => 0.1, v: p => p.morningShare, why: p => `${fmt.pct(p.morningShare)} of their messages are sent before 9am` },
    { id: 'speed', title: 'The Speed Demon', emoji: '⚡', ref: () => 1 / (4 * MIN), v: p => (p.medianReply && p.replyTimes.length > 10 ? 1 / Math.max(p.medianReply, 5000) : 0), why: p => `usually replies within ${fmt.dur(p.medianReply)}` },
    { id: 'ghost', title: 'The Ghost', emoji: '👻', ref: () => 15 * MIN, v: p => (p.replyTimes.length > 10 ? p.medianReply || 0 : 0), why: p => `takes ${fmt.dur(p.medianReply)} to reply (median)` },
    { id: 'novelist', title: 'The Novelist', emoji: '📜', ref: () => 7, v: p => p.avgWords, why: p => `${p.avgWords.toFixed(1)} words per message on average` },
    { id: 'dry', title: 'The Dry Texter', emoji: '🌵', ref: () => 0.35, v: p => p.dryRate, why: p => `${fmt.pct(p.dryRate)} of their texts are 1–2 words` },
    { id: 'double', title: 'The Double Texter', emoji: '📲', ref: () => 0.02, v: p => (p.msgs ? p.doubleTexts / p.msgs : 0), why: p => `texted again without a reply ${fmt.n(p.doubleTexts)} times` },
    { id: 'opener', title: 'The Icebreaker', emoji: '🧊', ref: S => 1 / S.people.length, v: p => p.openShare, why: p => `started ${fmt.pct(p.openShare)} of all conversations` },
    { id: 'closer', title: 'The Last Word', emoji: '🎤', ref: S => 1 / S.people.length, v: p => p.closeShare, why: p => `ended ${fmt.pct(p.closeShare)} of all conversations` },
    { id: 'comedian', title: 'The Comedian', emoji: '🃏', ref: () => 0.05, v: p => (p.texts > 20 ? p.comedianHits / p.texts : 0), why: p => `made the others laugh ${fmt.n(p.comedianHits)} times` },
    { id: 'hype', title: 'The Hype Machine', emoji: '📣', ref: () => 0.25, v: p => (p.texts ? (p.laughs + p.excl) / p.texts : 0), why: p => `${fmt.n(p.laughs)} laughs and ${fmt.n(p.excl)} messages with "!!"` },
    { id: 'emoji', title: 'The Emoji Artist', emoji: '🎨', ref: () => 0.3, v: p => p.punct.emoji, why: p => `${fmt.n(p.emojiCount)} emojis, ${p.punct.emoji.toFixed(2)} per message` },
    { id: 'podcaster', title: 'The Podcaster', emoji: '🎙️', ref: () => 0.02, v: p => (p.media.audio >= 5 ? p.media.audio / p.msgs : 0), why: p => `sent ${fmt.n(p.media.audio)} voice notes` },
    { id: 'paparazzi', title: 'The Paparazzo', emoji: '📸', ref: () => 0.05, v: p => (p.media.image + p.media.video >= 10 ? (p.media.image + p.media.video) / p.msgs : 0), why: p => `shared ${fmt.n(p.media.image + p.media.video)} photos & videos` },
    { id: 'sticker', title: 'The Sticker Lord', emoji: '🦄', ref: () => 0.02, v: p => (p.media.sticker + p.media.gif >= 10 ? (p.media.sticker + p.media.gif) / p.msgs : 0), why: p => `sent ${fmt.n(p.media.sticker + p.media.gif)} stickers & GIFs` },
    { id: 'curious', title: 'The Curious One', emoji: '🔍', ref: () => 0.15, v: p => (p.texts ? p.questions / p.texts : 0), why: p => `asked ${fmt.n(p.questions)} questions` },
    { id: 'sweet', title: 'The Sweetheart', emoji: '💘', ref: () => 0.03, v: p => (p.texts ? (p.love + p.hearts) / p.texts : 0), why: p => `${fmt.n(p.love + p.hearts)} hearts & love declarations` },
    { id: 'sunshine', title: 'The Ray of Sunshine', emoji: '🌞', ref: () => 0.4, v: p => (p.pos + p.neg >= 30 ? Math.max(0, p.positivity) : 0), why: p => `${fmt.pct((p.positivity + 1) / 2)} of their emotional words are positive` },
    { id: 'shouter', title: 'The CAPS LOCKER', emoji: '📢', ref: () => 0.02, v: p => (p.caps >= 5 ? p.punct.caps : 0), why: p => `${fmt.n(p.caps)} MESSAGES IN ALL CAPS` },
    { id: 'apologizer', title: 'The Apologizer', emoji: '🙇', ref: () => 0.01, v: p => (p.sorry >= 5 && p.texts ? p.sorry / p.texts : 0), why: p => `said sorry ${fmt.n(p.sorry)} times` },
    { id: 'planner', title: 'The Planner', emoji: '🗓️', ref: () => 0.01, v: p => (p.plans >= 5 && p.texts ? p.plans / p.texts : 0), why: p => `proposed ${fmt.n(p.plans)} plans` },
    { id: 'curator', title: 'The Curator', emoji: '🔗', ref: () => 0.02, v: p => (p.links >= 5 ? p.links / p.msgs : 0), why: p => `shared ${fmt.n(p.links)} links` },
    { id: 'eraser', title: 'The Secret Keeper', emoji: '🕵️', ref: () => 0.01, v: p => (p.deleted >= 3 ? p.deleted / p.msgs : 0), why: p => `deleted ${fmt.n(p.deleted)} messages. What were they hiding?` },
    { id: 'wordsmith', title: 'The Wordsmith', emoji: '🪶', ref: () => 4, v: p => (p.words > 300 ? p.richness : 0), why: p => `used ${fmt.n(p.uniqueWords)} different words` },
  ];

  function assignArchetypes(S) {
    const people = S.people.filter(p => p.msgs >= 20).slice(0, 8);
    const cands = [];
    for (const a of ARCHETYPES) {
      const vals = people.map(p => a.v(p));
      const mean = vals.reduce((s, v) => s + v, 0) / (vals.length || 1);
      const ref = a.ref(S);
      people.forEach((p, i) => {
        const v = vals[i];
        if (!(v > 0) || !(mean > 0)) return;
        const rel = people.length > 1 ? v / mean : 1;
        const abs = v / ref;
        cands.push({ p, a, score: Math.pow(rel, 0.6) * Math.pow(abs, 0.4) });
      });
    }
    cands.sort((x, y) => y.score - x.score);
    const out = new Map(), used = new Set();
    for (const c of cands) {
      if (out.has(c.p.name) || used.has(c.a.id)) continue;
      out.set(c.p.name, { ...c.a, person: c.p, reason: c.a.why(c.p), score: c.score });
      used.add(c.a.id);
    }
    return people.filter(p => out.has(p.name)).map(p => out.get(p.name));
  }

  root.WAnalyze = { analyze, fmt, ARCHETYPES, MIN, HOUR, DAY };
})(typeof window !== 'undefined' ? window : globalThis);
