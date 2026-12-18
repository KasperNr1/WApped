/* Card renderer: draws every "Wrapped" card onto a 1080x1920 canvas (Instagram story size). */
(function (root) {
  'use strict';
  const F = root.WAnalyze.fmt;

  const W = 1080, H = 1920, M = 90, CW = W - 2 * M;
  const FAMILY = '"SF Pro Display","Inter",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif,"Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji"';

  const THEMES = {
    lime: { bg: '#C6FF3D', fg: '#111111', accent: '#6A2CF5', accent2: '#FF3E8A', soft: '#B2EB2A', deco: '#111111' },
    grape: { bg: '#2A0B5C', fg: '#F7F0FF', accent: '#FF5FA2', accent2: '#3DF5C8', soft: '#3A1677', deco: '#FF5FA2' },
    pink: { bg: '#FF3E8A', fg: '#190A2E', accent: '#FFE14D', accent2: '#2A0B5C', soft: '#FF65A3', deco: '#FFE14D' },
    blue: { bg: '#2340FF', fg: '#FFFFFF', accent: '#C6FF3D', accent2: '#FF8A3D', soft: '#3653FF', deco: '#C6FF3D' },
    orange: { bg: '#FF6A1F', fg: '#1A1206', accent: '#FFF1C9', accent2: '#2340FF', soft: '#FF8240', deco: '#FFF1C9' },
    night: { bg: '#101014', fg: '#FFFFFF', accent: '#3DFFB0', accent2: '#FF5FA2', soft: '#1E1E26', deco: '#3DFFB0' },
    cream: { bg: '#FFF1D6', fg: '#1A1A1A', accent: '#FF4D2E', accent2: '#2340FF', soft: '#F6E2BC', deco: '#FF4D2E' },
    teal: { bg: '#00A99A', fg: '#04221F', accent: '#FFE14D', accent2: '#FFFFFF', soft: '#1BB8A9', deco: '#FFE14D' },
    red: { bg: '#E3262B', fg: '#FFF1D6', accent: '#FFD1E3', accent2: '#111111', soft: '#EE3E42', deco: '#FFD1E3' },
    yellow: { bg: '#FFE14D', fg: '#1A1206', accent: '#E3262B', accent2: '#2340FF', soft: '#F5D23A', deco: '#E3262B' },
  };
  const PERSON_COLORS = ['#FF5FA2', '#3DF5C8', '#FFE14D', '#8C9BFF', '#FF8A3D', '#B8FF5C', '#D08BFF', '#5CE1FF'];

  // ---------- small utils ----------
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function mix(a, b, t) { const A = hexRgb(a), B = hexRgb(b); return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(',')})`; }
  function alpha(h, a) { const [r, g, b] = hexRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function lum(h) { const [r, g, b] = hexRgb(h); return (0.299 * r + 0.587 * g + 0.114 * b) / 255; }
  function compact(n) {
    if (n >= 1e6) return (n / 1e6).toFixed(n >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
    if (n >= 1e4) return (n / 1e3).toFixed(n >= 1e5 ? 0 : 1).replace(/\.0$/, '') + 'k';
    return F.n(n);
  }
  const graphemes = s => (typeof Intl !== 'undefined' && Intl.Segmenter) ? [...new Intl.Segmenter().segment(s)].map(x => x.segment) : Array.from(s);

  let NOISE = null;
  function noisePattern(ctx) {
    if (!NOISE) {
      NOISE = document.createElement('canvas');
      NOISE.width = NOISE.height = 256;
      const n = NOISE.getContext('2d');
      const img = n.createImageData(256, 256);
      const r = rng(7);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = r() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 22;
      }
      n.putImageData(img, 0, 0);
    }
    return ctx.createPattern(NOISE, 'repeat');
  }

  // ---------- painter ----------
  class Painter {
    constructor(ctx, T, S, opts) {
      this.ctx = ctx; this.T = T; this.S = S; this.o = opts;
      this.r = rng(opts.seed || 1);
    }
    font(size, weight = 800) { this.ctx.font = `${weight} ${size}px ${FAMILY}`; }

    wrap(str, maxW) {
      const ctx = this.ctx, lines = [];
      for (const para of String(str).split('\n')) {
        const words = para.split(/(\s+)/).filter(w => w.length);
        let line = '';
        for (const w of words) {
          const test = line + w;
          if (ctx.measureText(test).width <= maxW || !line.trim()) {
            if (ctx.measureText(test).width > maxW) {
              // break overlong word by graphemes
              let chunk = line;
              for (const g of graphemes(w)) {
                if (ctx.measureText(chunk + g).width > maxW && chunk) { lines.push(chunk); chunk = ''; }
                chunk += g;
              }
              line = chunk;
            } else line = test;
          } else { lines.push(line.trimEnd()); line = w.trimStart(); }
        }
        lines.push(line.trimEnd());
      }
      return lines;
    }

    /** Draw (wrapped) text with its top at y; returns the bottom y. */
    text(str, x, y, o = {}) {
      const ctx = this.ctx;
      let size = o.size || 44;
      const weight = o.weight || 700, maxW = o.maxW || CW, lh = o.lh || 1.18;
      this.font(size, weight);
      if (o.fit) { // shrink single line to fit
        while (size > 20 && ctx.measureText(str).width > maxW) { size -= 4; this.font(size, weight); }
      }
      if (o.spacing && 'letterSpacing' in ctx) ctx.letterSpacing = o.spacing + 'px';
      let lines = o.fit ? [String(str)] : this.wrap(str, maxW);
      if (o.maxLines && lines.length > o.maxLines) {
        lines = lines.slice(0, o.maxLines);
        let last = lines[o.maxLines - 1];
        while (last && ctx.measureText(last + '…').width > maxW) last = graphemes(last).slice(0, -1).join('');
        lines[o.maxLines - 1] = last + '…';
      }
      ctx.fillStyle = o.color || this.T.fg;
      ctx.textAlign = o.align || 'left';
      ctx.textBaseline = 'top';
      lines.forEach((l, i) => ctx.fillText(l, x, y + i * size * lh));
      if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      return y + lines.length * size * lh;
    }
    measure(str, size, weight = 800) { this.font(size, weight); return this.ctx.measureText(str).width; }
    fitSize(str, maxW, size, weight = 900, min = 40) {
      while (size > min && this.measure(str, size, weight) > maxW) size -= 4;
      return size;
    }

    rect(x, y, w, h, r, fill, stroke, lw = 4) {
      const ctx = this.ctx;
      r = Math.min(r, h / 2, w / 2);
      ctx.beginPath();
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    }
    circle(x, y, r, fill, stroke, lw = 4) {
      const ctx = this.ctx;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
    }
    blob(cx, cy, R, fill, n = 9, wobble = 0.35) {
      const ctx = this.ctx, pts = [];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, rr = R * (1 - wobble / 2 + this.r() * wobble);
        pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
      }
      ctx.beginPath();
      const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      let s = mid(pts[n - 1], pts[0]);
      ctx.moveTo(s[0], s[1]);
      for (let i = 0; i < n; i++) { const m = mid(pts[i], pts[(i + 1) % n]); ctx.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }
    star(cx, cy, R, fill, points = 4, inner = 0.28) {
      const ctx = this.ctx;
      ctx.beginPath();
      for (let i = 0; i < points * 2; i++) {
        const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? R * inner : R;
        i ? ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr) : ctx.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      }
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }
    wave(y, amp, len, color, lw = 10) {
      const ctx = this.ctx;
      ctx.beginPath();
      for (let x = -20; x <= W + 20; x += 8) { const yy = y + Math.sin(x / len * Math.PI * 2) * amp; x === -20 ? ctx.moveTo(x, yy) : ctx.lineTo(x, yy); }
      ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke();
    }

    background(style) {
      const { ctx, T } = this;
      ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);
      const r = this.r;
      style = style || ['blobs', 'rings', 'stars', 'waves', 'stripes'][Math.floor(r() * 5)];
      ctx.save();
      if (style === 'blobs') {
        this.blob(W * (0.75 + r() * 0.3), H * (0.08 + r() * 0.1), 330, T.soft);
        this.blob(W * (r() * 0.3 - 0.05), H * (0.85 + r() * 0.1), 380, T.soft);
      } else if (style === 'rings') {
        const cx = W * (0.8 + r() * 0.2), cy = H * (0.9 + r() * 0.1);
        for (let i = 1; i <= 9; i++) this.circle(cx, cy, i * 70, null, T.soft, 22);
      } else if (style === 'stars') {
        for (let i = 0; i < 7; i++) this.star(r() * W, r() * H, 26 + r() * 60, alpha(T.deco, 0.18 + r() * 0.25));
      } else if (style === 'waves') {
        for (let i = 0; i < 5; i++) this.wave(H * 0.86 + i * 40, 18, 260, T.soft, 14);
      } else if (style === 'stripes') {
        ctx.translate(W, 0); ctx.rotate(Math.PI / 5);
        for (let i = 0; i < 6; i++) { ctx.fillStyle = T.soft; ctx.fillRect(-200 + i * 120, -400, 50, 900); }
      }
      ctx.restore();
    }
    grain() { const ctx = this.ctx; ctx.save(); ctx.fillStyle = noisePattern(ctx); ctx.fillRect(0, 0, W, H); ctx.restore(); }

    header(label) {
      const { T } = this;
      this.font(34, 900);
      const logo = 'WApped';
      const w = this.ctx.measureText(logo).width;
      this.rect(M, 70, w + 48, 64, 32, T.fg);
      this.text(logo, M + 24, 84, { size: 34, weight: 900, color: T.bg });
      const yr = this.S.year ? String(this.S.year) : 'ALL TIME';
      this.text(yr, M + w + 70, 84, { size: 34, weight: 800, color: T.fg });
      if (label) this.text(label, W - M, 84, { size: 30, weight: 700, color: alpha(T.fg, 0.6), align: 'right' });
    }
    footer() {
      const { T, S } = this;
      this.text(S.chatName, M, H - 110, { size: 30, weight: 700, color: alpha(T.fg, 0.7), maxW: CW - 260, maxLines: 1 });
      this.text('made with WApped', W - M, H - 110, { size: 26, weight: 600, color: alpha(T.fg, 0.5), align: 'right' });
    }
    kicker(str, y, color) {
      const { T } = this;
      this.font(32, 900);
      if ('letterSpacing' in this.ctx) this.ctx.letterSpacing = '4px';
      const w = this.ctx.measureText(str.toUpperCase()).width;
      if ('letterSpacing' in this.ctx) this.ctx.letterSpacing = '0px';
      this.rect(M, y, w + 56, 66, 33, null, color || T.fg, 4);
      this.text(str.toUpperCase(), M + 28, y + 16, { size: 32, weight: 900, color: color || T.fg, spacing: 4 });
      return y + 66;
    }
    avatar(p, x, y, r) {
      const col = PERSON_COLORS[p.idx % PERSON_COLORS.length];
      this.circle(x, y, r, col, this.T.fg, Math.max(3, r / 12));
      const ini = graphemes(this.name(p).replace(/^[+~\s]+/, ''))[0] || '?';
      this.font(r * 1.05, 900);
      const ctx = this.ctx;
      ctx.fillStyle = '#111'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ini.toUpperCase(), x, y + r * 0.06);
    }
    pcol(p) { return PERSON_COLORS[p.idx % PERSON_COLORS.length]; }
    name(p) { return this.S.short(p.name); }
    quote(t) { return this.o.quotes ? t : '•••••• (quote hidden)'; }

    /** horizontal bar rows: items [{p, value, label}] */
    bars(items, y, o = {}) {
      const { T } = this;
      const max = Math.max(...items.map(i => i.value), 1e-9);
      const rowH = o.rowH || 120, barH = o.barH || 34, ar = o.avatar === false ? 0 : 40;
      items.forEach((it, i) => {
        const yy = y + i * rowH;
        let x = M;
        if (ar) { this.avatar(it.p, M + ar, yy + rowH / 2 - 6, ar); x = M + ar * 2 + 28; }
        const nameStr = it.name || this.name(it.p);
        this.text(nameStr, x, yy + 6, { size: 40, weight: 800, maxW: CW - (x - M) - 260, maxLines: 1 });
        this.text(it.label, W - M, yy + 6, { size: 40, weight: 900, align: 'right' });
        const bw = W - M - x;
        this.rect(x, yy + 62, bw, barH, barH / 2, alpha(T.fg, 0.12));
        this.rect(x, yy + 62, Math.max(barH, bw * it.value / max), barH, barH / 2, it.color || (it.p ? this.pcol(it.p) : T.accent), T.fg, 3);
      });
      return y + items.length * rowH;
    }

    bubble(str, x, y, maxW, o = {}) {
      const { T } = this;
      const size = o.size || 44;
      this.font(size, o.weight || 600);
      const lines = this.wrap(str, maxW - 80).slice(0, o.maxLines || 5);
      if ((this.wrap(str, maxW - 80).length) > (o.maxLines || 5)) lines[lines.length - 1] += '…';
      const w = Math.min(maxW, Math.max(...lines.map(l => this.ctx.measureText(l).width)) + 80);
      const h = lines.length * size * 1.25 + 60;
      const fill = o.fill || T.fg, col = o.color || T.bg;
      this.rect(x, y, w, h, 40, fill);
      const ctx = this.ctx;
      ctx.beginPath(); ctx.moveTo(x + 40, y + h - 2); ctx.lineTo(x + 20, y + h + 34); ctx.lineTo(x + 90, y + h - 2); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      lines.forEach((l, i) => this.text(l, x + 40, y + 30 + i * size * 1.25, { size, weight: o.weight || 600, color: col, maxW: maxW - 80 }));
      return y + h + 34;
    }
    chip(str, x, y, o = {}) {
      const size = o.size || 38;
      const w = this.measure(str, size, o.weight || 800) + size * 1.2;
      this.rect(x, y, w, size * 1.8, size * 0.9, o.fill || this.T.accent, o.stroke, 3);
      this.text(str, x + size * 0.6, y + size * 0.42, { size, weight: o.weight || 800, color: o.color || this.T.fg });
      return w;
    }
  }

  // ---------- the cards ----------
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const maxBy = (a, f) => a.reduce((b, x) => (f(x) > f(b) ? x : b), a[0]);
  const top = (S, n = 6) => S.people.slice(0, n);
  const yearLabel = S => (S.year ? String(S.year) : 'all time');

  const CARDS = [
    {
      id: 'intro', theme: 'grape', bg: 'rings',
      draw(c, S) {
        const { T } = c;
        c.header();
        c.text('Your', M, 330, { size: 150, weight: 900 });
        const yl = S.year ? String(S.year) : 'All-time';
        c.text(yl, M, 490, { size: c.fitSize(yl, CW, 330), weight: 900, color: T.accent });
        c.text('WApped', M, 830, { size: 170, weight: 900 });
        let y = 1090;
        y = c.text(S.chatName, M, y, { size: 64, weight: 800, maxLines: 2, color: T.accent2 });
        const names = S.people.slice(0, 5).map(p => c.name(p));
        const more = S.people.length > 5 ? ` & ${S.people.length - 5} more` : '';
        y = c.text(names.join(', ') + more, M, y + 20, { size: 42, weight: 600, maxLines: 3, color: alpha(T.fg, 0.8) });
        c.text(`${F.n(S.totalMsgs)} messages later.\nLet's look back.`, M, y + 70, { size: 52, weight: 800 });
        S.people.slice(0, 6).forEach((p, i) => c.avatar(p, M + 50 + i * 80, 1660, 48));
        c.footer();
      },
    },
    {
      id: 'origin', theme: 'cream', bg: 'stars',
      ok: S => S.firstEver && S.firstEver.text,
      draw(c, S) {
        const { T } = c;
        c.header('origin story');
        let y = c.kicker('How it all began', 260);
        c.text('It all started on', M, y + 80, { size: 60, weight: 700 });
        const d = F.date(S.firstEver.t);
        c.text(d, M, y + 160, { size: c.fitSize(d, CW, 190), weight: 900, color: T.accent });
        const p = S.P.get(S.firstEver.sender) || { name: S.firstEver.sender, idx: 0 };
        y = y + 420;
        c.avatar(p, M + 50, y + 50, 50);
        c.text(`${c.name(p)} opened with:`, M + 130, y + 26, { size: 46, weight: 800, maxW: CW - 130 });
        y = c.bubble(c.quote(S.firstEver.text), M, y + 140, CW, { size: 50, maxLines: 6 });
        const days = S.chatAgeDays;
        c.text(`That was ${F.n(days)} days ago.`, M, y + 90, { size: 64, weight: 900 });
        c.text(`${F.n(S.totalAllTime)} messages since then, and counting.`, M, y + 180, { size: 42, weight: 600, color: alpha(T.fg, 0.75) });
        c.footer();
      },
    },
    {
      id: 'numbers', theme: 'lime', bg: 'blobs',
      draw(c, S) {
        const { T } = c;
        c.header('by the numbers');
        let y = c.kicker(S.year ? 'This year you sent' : 'In total you sent', 260);
        const big = F.n(S.totalMsgs);
        c.text(big, M - 8, y + 40, { size: 300, weight: 900, fit: true, maxW: CW + 16 });
        c.text('messages', M, y + 330, { size: 80, weight: 900, color: T.accent });
        const novels = S.totalWords / 90000;
        const readMin = S.totalWords / 238;
        const stats = [
          [compact(S.totalWords), 'words'],
          [novels >= 1 ? novels.toFixed(1) : (novels * 300).toFixed(0) + ' p.', novels >= 1 ? 'novels worth of text' : 'pages of a novel'],
          [F.durLong(readMin * 60000), 'to read it all'],
          [compact(S.totalEmoji), 'emojis'],
          [compact(S.totalMedia), 'photos, videos & voice notes'],
          [F.n(S.sessions), 'separate conversations'],
        ];
        y += 520;
        stats.forEach(([v, l], i) => {
          const x = M + (i % 2) * (CW / 2 + 10), yy = y + Math.floor(i / 2) * 230;
          c.rect(x, yy, CW / 2 - 10, 200, 36, alpha(T.fg, 0.08));
          c.text(v, x + 34, yy + 30, { size: c.fitSize(v, CW / 2 - 80, 76), weight: 900 });
          c.text(l, x + 34, yy + 120, { size: 32, weight: 700, maxW: CW / 2 - 70, maxLines: 2, lh: 1.1 });
        });
        const pctDays = S.activeDays / S.daysInRange;
        c.text(`You talked on ${F.n(S.activeDays)} of ${F.n(S.daysInRange)} days (${F.pct(pctDays)}).`, M, y + 720, { size: 44, weight: 800 });
        c.footer();
      },
    },
    {
      id: 'streak', theme: 'orange', bg: 'stripes',
      ok: S => S.streak.n >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('streaks & silence');
        let y = c.kicker('The streak', 260);
        const n = String(S.streak.n);
        c.text(n, M - 10, y + 20, { size: c.fitSize(n, CW, 460), weight: 900 });
        c.text('days in a row', M, y + 470, { size: 84, weight: 900, color: T.accent });
        c.text(`${F.dateShort(F.dayKeyToDate(S.streak.start))} → ${F.date(F.dayKeyToDate(S.streak.end))}. Not a single day without each other.`, M, y + 580, { size: 44, weight: 700 });
        y = 1170;
        c.rect(M, y, CW, 560, 44, T.fg);
        c.text('THE GREAT SILENCE', M + 50, y + 50, { size: 34, weight: 900, color: T.accent, spacing: 4 });
        c.text(F.dur(S.longestGap.ms) + ' of nothing', M + 50, y + 110, { size: 80, weight: 900, color: T.bg, maxW: CW - 100, fit: true });
        c.text(`${F.dateShort(S.longestGap.from)} – ${F.dateShort(S.longestGap.to)}`, M + 50, y + 215, { size: 40, weight: 700, color: alpha(T.bg, 0.75) });
        const br = S.P.get(S.longestGap.breaker);
        c.text(`${c.name(br)} broke the silence with:`, M + 50, y + 300, { size: 40, weight: 800, color: T.bg, maxW: CW - 100 });
        const q = S.longestGap.text ? '"' + c.quote(S.longestGap.text) + '"' : '(a photo)';
        c.text(q, M + 50, y + 370, { size: 46, weight: 600, color: T.accent, maxW: CW - 100, maxLines: 3 });
        c.footer();
      },
    },
    {
      id: 'timeline', theme: 'night', bg: 'none',
      ok: S => S.months.length >= 2,
      draw(c, S) {
        const { T, ctx } = c;
        c.header('your year in messages');
        let y = c.kicker('Your era', 260);
        const pm = S.peakMonth;
        c.text(F.MONTHS[pm.mo - 1], M, y + 50, { size: c.fitSize(F.MONTHS[pm.mo - 1], CW, 230), weight: 900, color: T.accent });
        c.text(`was peak chat season: ${F.n(pm.n)} messages${S.year ? '' : ' (' + pm.y + ')'}.`, M, y + 300, { size: 48, weight: 700 });
        const months = S.months.slice(-24);
        const top0 = 760, bottom = 1520, max = Math.max(...months.map(m => m.n), 1);
        const bw = CW / months.length;
        months.forEach((m, i) => {
          const h = Math.max(6, (bottom - top0) * m.n / max);
          const isPeak = m.key === pm.key;
          c.rect(M + i * bw + bw * 0.12, bottom - h, bw * 0.76, h, Math.min(16, bw * 0.3), isPeak ? T.accent : alpha(T.fg, 0.22));
          if (months.length <= 14 || i % 3 === 0) {
            c.text(F.MONTHS_S[m.mo - 1].slice(0, months.length > 14 ? 3 : 1), M + i * bw + bw / 2, bottom + 20, { size: 30, weight: 700, align: 'center', color: alpha(T.fg, isPeak ? 1 : 0.6) });
          }
        });
        // quietest month
        const quiet = months.filter(m => m.n > 0).reduce((a, b) => (b.n < a.n ? b : a), months[0]);
        c.text(`Quietest: ${F.MONTHS[quiet.mo - 1]} with ${F.n(quiet.n)}. Everything OK?`, M, 1620, { size: 40, weight: 700, color: alpha(T.fg, 0.75) });
        ctx.restore && 0;
        c.footer();
      },
    },
    {
      id: 'busiest', theme: 'pink', bg: 'stars',
      draw(c, S) {
        const { T } = c;
        c.header('the big day');
        let y = c.kicker('The day the chat exploded', 260);
        const dt = F.dayKeyToDate(S.busiest.day);
        const d = new Date(dt);
        c.text(F.DAYS[d.getDay()] + ',', M, y + 60, { size: 70, weight: 800 });
        const ds = F.dateShort(dt);
        c.text(ds, M - 6, y + 140, { size: c.fitSize(ds, CW, 260), weight: 900 });
        c.text(`${F.n(S.busiest.n)} messages in one day`, M, y + 420, { size: 64, weight: 900, color: T.accent2 });
        const avg = S.totalMsgs / Math.max(1, S.activeDays);
        c.text(`That's ${(S.busiest.n / avg).toFixed(1)}× your daily average. What happened?!`, M, y + 510, { size: 44, weight: 700 });
        y += 650;
        c.text('MAIN CHARACTERS', M, y, { size: 34, weight: 900, spacing: 4 });
        S.busiest.by.forEach(([name, n], i) => {
          const p = S.P.get(name);
          c.avatar(p, M + 46, y + 120 + i * 110, 42);
          c.text(`${c.name(p)}  ·  ${n}`, M + 120, y + 96 + i * 110, { size: 44, weight: 800 });
        });
        if (S.busiest.words.length && c.o.quotes) {
          const yy = y + 120 + S.busiest.by.length * 110;
          c.text('TALKED ABOUT', M, yy, { size: 34, weight: 900, spacing: 4 });
          let x = M;
          for (const w of S.busiest.words.slice(0, 4)) {
            const ww = c.measure(w, 40) + 48;
            if (x + ww > W - M) break;
            x += c.chip(w, x, yy + 60, { size: 40, fill: T.accent, color: T.fg }) + 16;
          }
        }
        c.footer();
      },
    },
    {
      id: 'clock', theme: 'blue', bg: 'none',
      draw(c, S) {
        const { T, ctx } = c;
        c.header('chat clock');
        let y = c.kicker('Your chat lives at', 260);
        c.text(F.hour(S.peakHour), M, y + 40, { size: 230, weight: 900, color: T.accent });
        const cx = W / 2, cy = 1130, r0 = 120, r1 = 380;
        const max = Math.max(...S.hourly, 1);
        for (let h = 0; h < 24; h++) {
          const a0 = (h / 24) * Math.PI * 2 - Math.PI / 2 + 0.02, a1 = ((h + 1) / 24) * Math.PI * 2 - Math.PI / 2 - 0.02;
          const rr = r0 + (r1 - r0) * Math.sqrt(S.hourly[h] / max);
          ctx.beginPath(); ctx.arc(cx, cy, rr, a0, a1); ctx.arc(cx, cy, r0, a1, a0, true); ctx.closePath();
          ctx.fillStyle = h === S.peakHour ? T.accent : alpha(T.fg, 0.35 + 0.65 * S.hourly[h] / max);
          ctx.fill();
        }
        c.circle(cx, cy, r0 - 14, null, alpha(T.fg, 0.4), 3);
        [[0, '00'], [6, '06'], [12, '12'], [18, '18']].forEach(([h, l]) => {
          const a = (h / 24) * Math.PI * 2 - Math.PI / 2;
          c.text(l, cx + Math.cos(a) * (r1 + 50), cy + Math.sin(a) * (r1 + 50) - 18, { size: 36, weight: 800, align: 'center' });
        });
        c.text('🌙', cx, cy - 36, { size: 70, align: 'center' });
        const owl = maxBy(S.people, p => p.nightShare), bird = maxBy(S.people, p => p.morningShare);
        y = 1600;
        c.text(`${F.pct(S.nightShare)} of messages were sent after midnight.`, M, y, { size: 42, weight: 800 });
        const lines = [];
        if (owl.nightShare > 0) lines.push(`🦉 ${c.name(owl)} is the night owl`);
        if (S.people.length > 1 && bird !== owl && bird.morningShare > 0) lines.push(`🐓 ${c.name(bird)} the early bird`);
        c.text(lines.join('  ·  '), M, y + 64, { size: 38, weight: 700, color: alpha(T.fg, 0.8), maxLines: 2 });
        c.footer();
      },
    },
    {
      id: 'heatmap', theme: 'cream', bg: 'none',
      draw(c, S) {
        const { T } = c;
        c.header('weekly rhythm');
        let y = c.kicker('Your sacred hour', 260);
        const day = F.DAYS[S.peakSlot.dow];
        c.text(day + 's', M, y + 50, { size: c.fitSize(day + 's', CW, 190), weight: 900, color: T.accent });
        c.text(`at ${F.hour(S.peakSlot.h)}`, M, y + 250, { size: 120, weight: 900 });
        c.text(`is when the chat is most alive.`, M, y + 400, { size: 46, weight: 700 });
        const order = [1, 2, 3, 4, 5, 6, 0];
        const gx = M + 90, gw = CW - 90, cell = gw / 24, top0 = 920, rowH = 92;
        const max = Math.max(...S.heat.flat(), 1);
        order.forEach((d, r) => {
          c.text(F.DAYS[d].slice(0, 2), M, top0 + r * rowH + 22, { size: 36, weight: 800 });
          for (let h = 0; h < 24; h++) {
            const v = S.heat[d][h] / max;
            c.rect(gx + h * cell + 2, top0 + r * rowH, cell - 4, rowH - 8, 8, v === 0 ? alpha(T.fg, 0.05) : mix(T.soft, T.accent, Math.pow(v, 0.7)));
          }
        });
        [0, 6, 12, 18, 23].forEach(h => c.text(String(h), gx + h * cell + cell / 2, top0 + 7 * rowH + 10, { size: 28, weight: 700, align: 'center', color: alpha(T.fg, 0.6) }));
        const wk = [1, 2, 3, 4, 5].reduce((s, d) => s + S.heat[d].reduce((a, b) => a + b, 0), 0) / 5;
        const we = [0, 6].reduce((s, d) => s + S.heat[d].reduce((a, b) => a + b, 0), 0) / 2;
        c.text(we > wk ? `Weekends are ${(we / Math.max(1, wk)).toFixed(1)}× busier than weekdays.` : `You chat more on weekdays. Group-chat procrastination?`, M, 1650, { size: 40, weight: 700 });
        c.footer();
      },
    },
    {
      id: 'ranking', theme: 'lime', bg: 'blobs',
      ok: S => S.people.length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('leaderboard');
        let y = c.kicker('The yapper ranking', 260);
        const p0 = S.people[0];
        c.text(c.name(p0), M, y + 50, { size: c.fitSize(c.name(p0), CW, 170), weight: 900 });
        c.text(`never stops typing: ${F.pct(p0.share)} of all messages.`, M, y + 240, { size: 46, weight: 700 });
        const list = top(S, 8);
        c.bars(list.map(p => ({ p, value: p.msgs, label: compact(p.msgs) })), y + 360, { rowH: list.length > 5 ? 118 : 140 });
        c.footer();
      },
    },
    {
      id: 'novelist', theme: 'teal', bg: 'waves',
      ok: S => S.people.length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('writing styles');
        const nov = maxBy(S.people, p => p.avgWords), dry = maxBy(S.people, p => p.dryRate);
        let y = c.kicker('The novelist', 260);
        c.avatar(nov, M + 70, y + 130, 70);
        c.text(c.name(nov), M + 170, y + 70, { size: c.fitSize(c.name(nov), CW - 170, 100), weight: 900 });
        c.text(`${nov.avgWords.toFixed(1)} words per message`, M + 170, y + 180, { size: 44, weight: 800, color: T.accent2 });
        const L = maxBy(S.people, p => p.longest.words);
        y += 300;
        c.text(`Longest message: ${F.n(L.longest.words)} words by ${c.name(L)} (${F.dateShort(L.longest.t)})`, M, y, { size: 38, weight: 700, maxLines: 2 });
        y = c.bubble(c.quote(L.longest.text), M, y + 110, CW, { size: 36, maxLines: 4, weight: 500 });
        y = Math.max(y + 60, 1130);
        c.kicker('The dry texter', y);
        c.avatar(dry, M + 70, y + 196, 70);
        c.text(c.name(dry), M + 170, y + 136, { size: c.fitSize(c.name(dry), CW - 170, 100), weight: 900 });
        c.text(`${F.pct(dry.dryRate)} of texts are 1–2 words`, M + 170, y + 246, { size: 44, weight: 800, color: T.accent });
        const dryWords = ['k', 'ok', 'jo', 'hm', 'ja', 'mhm', 'lol', 'kk'].filter(w => dry.wordFreq.get(w) || 0).slice(0, 3);
        c.text(dryWords.length ? `Signature move: "${dryWords[0]}"` : 'Brevity is the soul of wit.', M, y + 360, { size: 40, weight: 700, color: alpha(T.fg, 0.8) });
        c.footer();
      },
    },
    {
      id: 'speed', theme: 'night', bg: 'stars',
      ok: S => S.people.filter(p => p.medianReply != null && p.replyTimes.length >= 5).length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('reply speed');
        const ppl = S.people.filter(p => p.medianReply != null && p.replyTimes.length >= 5).slice(0, 8).sort((a, b) => a.medianReply - b.medianReply);
        const fast = ppl[0], slow = ppl[ppl.length - 1];
        let y = c.kicker('⚡ Speed demon', 260, T.accent);
        c.text(c.name(fast), M, y + 40, { size: c.fitSize(c.name(fast), CW, 170), weight: 900, color: T.accent });
        c.text(`replies in ${F.dur(fast.medianReply)} (median). ${F.pct(fast.fastReplies)} of replies within a minute.`, M, y + 230, { size: 44, weight: 700 });
        y += 400;
        c.kicker('👻 The ghost', y, T.accent2);
        c.text(c.name(slow), M, y + 110, { size: c.fitSize(c.name(slow), CW, 130), weight: 900, color: T.accent2 });
        c.text(`takes ${F.dur(slow.medianReply)} on average. We're still waiting.`, M, y + 260, { size: 44, weight: 700 });
        y += 400;
        const maxR = Math.max(...ppl.map(p => p.medianReply));
        c.bars(ppl.slice(0, 5).map(p => ({ p, value: p.medianReply, label: F.dur(p.medianReply), color: p === fast ? T.accent : p === slow ? T.accent2 : alpha(T.fg, 0.5) })), y, { rowH: 104, barH: 26 });
        c.footer();
      },
    },
    {
      id: 'double', theme: 'yellow', bg: 'rings',
      ok: S => S.people.length >= 2 && Math.max(...S.people.map(p => p.doubleTexts)) > 0,
      draw(c, S) {
        const { T } = c;
        c.header('persistence');
        const dt = maxBy(S.people, p => p.doubleTexts);
        let y = c.kicker('The double texter', 260);
        c.text(c.name(dt), M, y + 50, { size: c.fitSize(c.name(dt), CW, 180), weight: 900 });
        const n = F.n(dt.doubleTexts);
        c.text(n, M, y + 270, { size: 250, weight: 900, color: T.accent });
        c.text('times they texted again after 20+ minutes without a reply.', M, y + 530, { size: 46, weight: 700 });
        const burst = maxBy(S.people, p => p.maxBurst.n);
        y = 1220;
        c.rect(M, y, CW, 330, 44, T.fg);
        c.text('ALL-TIME RECORD', M + 50, y + 46, { size: 32, weight: 900, color: T.bg, spacing: 4 });
        c.text(`${burst.maxBurst.n} messages in a row`, M + 50, y + 100, { size: 72, weight: 900, color: T.accent, fit: true, maxW: CW - 100 });
        c.text(`by ${c.name(burst)} on ${F.date(burst.maxBurst.start)}, in ${F.dur(Math.max(1000, burst.maxBurst.end - burst.maxBurst.start))}. Nobody answered.`, M + 50, y + 200, { size: 38, weight: 700, color: T.bg, maxW: CW - 100, maxLines: 2 });
        c.footer();
      },
    },
    {
      id: 'starter', theme: 'grape', bg: 'blobs',
      ok: S => S.people.length >= 2 && S.sessions >= 5,
      draw(c, S) {
        const { T } = c;
        c.header('who texts first?');
        const op = maxBy(S.people, p => p.openShare), cl = maxBy(S.people, p => p.closeShare);
        let y = c.kicker('The icebreaker', 260, T.accent2);
        c.text(c.name(op), M, y + 40, { size: c.fitSize(c.name(op), CW, 160), weight: 900, color: T.accent2 });
        c.text(`started ${F.pct(op.openShare)} of your ${F.n(S.sessions)} conversations.`, M, y + 220, { size: 46, weight: 700 });
        const stack = (key, yy) => {
          let x = M;
          const list = top(S, 8);
          const tot = sum(list, p => p[key]) || 1;
          list.forEach(p => {
            const w = CW * p[key] / tot;
            if (w < 2) return;
            c.rect(x, yy, w - 4, 90, 18, c.pcol(p), T.fg, 3);
            if (w > 150) c.text(F.pct(p[key] / tot), x + 20, yy + 26, { size: 36, weight: 900, color: '#111' });
            x += w;
          });
        };
        stack('opens', y + 330);
        y += 560;
        c.kicker('The last word', y, T.accent);
        c.text(c.name(cl), M, y + 110, { size: c.fitSize(c.name(cl), CW, 160), weight: 900, color: T.accent });
        c.text(`sent the final message ${F.pct(cl.closeShare)} of the time.`, M, y + 290, { size: 46, weight: 700 });
        stack('closes', y + 400);
        const legY = y + 550;
        let lx = M;
        top(S, 8).forEach(p => {
          const w = c.measure(c.name(p), 30, 700) + 60;
          if (lx + w > W - M) return;
          c.circle(lx + 14, legY + 18, 14, c.pcol(p));
          c.text(c.name(p), lx + 38, legY + 2, { size: 30, weight: 700 });
          lx += w + 10;
        });
        c.footer();
      },
    },
    {
      id: 'comedian', theme: 'red', bg: 'stars',
      ok: S => S.totalLaughs > 5 && S.people.length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('laugh track');
        const com = maxBy(S.people, p => p.comedianHits);
        let y = c.kicker('The comedian', 260);
        c.text(c.name(com), M, y + 40, { size: c.fitSize(c.name(com), CW, 170), weight: 900, color: T.accent });
        c.text(`made the others laugh ${F.n(com.comedianHits)} times. ${F.pct(com.comedianHits / Math.max(1, com.texts))} of their messages got a laugh.`, M, y + 230, { size: 44, weight: 700 });
        y += 430;
        c.text('LAUGH STYLES', M, y, { size: 34, weight: 900, spacing: 4 });
        top(S, 5).forEach((p, i) => {
          const yy = y + 70 + i * 104;
          c.avatar(p, M + 40, yy + 36, 38);
          c.text(c.name(p), M + 100, yy + 12, { size: 42, weight: 800, maxW: 440, maxLines: 1 });
          c.text(p.topLaugh ? p.topLaugh[0] : '😐', W - M - 210, yy + 8, { size: 50, weight: 900, align: 'right' });
          c.text(compact(p.laughs) + '×', W - M, yy + 14, { size: 40, weight: 800, align: 'right', color: alpha(T.fg, 0.75) });
        });
        const ll = maxBy(S.people, p => p.longestLaugh.length);
        if (ll.longestLaugh.length >= 6) {
          const yy = 1450;
          c.text(`LONGEST LAUGH: ${ll.longestLaugh.length} LETTERS BY ${c.name(ll).toUpperCase()}`, M, yy, { size: 30, weight: 900, spacing: 2, maxLines: 1 });
          c.text(ll.longestLaugh.toUpperCase(), M, yy + 60, { size: 64, weight: 900, color: T.accent, maxLines: 3, lh: 1.0 });
        }
        c.footer();
      },
    },
    {
      id: 'signature', theme: 'blue', bg: 'waves',
      ok: S => S.people.length >= 2 && S.people.slice(0, 6).filter(p => p.signature.length).length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('vocabulary');
        let y = c.kicker('Words only you say', 260);
        c.text('Statistically speaking, these words give you away.', M, y + 40, { size: 48, weight: 800 });
        const list = S.people.slice(0, 6).filter(p => p.signature.length);
        const rowH = Math.min(230, 1100 / list.length);
        y += 210;
        list.forEach((p, i) => {
          const yy = y + i * rowH;
          c.avatar(p, M + 44, yy + 44, 44);
          c.text(c.name(p), M + 110, yy + 18, { size: 44, weight: 900, maxLines: 1, maxW: CW - 110 });
          let x = M + 110;
          for (const s of p.signature.slice(0, 3)) {
            const w = c.measure(s.w, 36) + 44;
            if (x + w > W - M) break;
            x += c.chip(s.w, x, yy + 86, { size: 36, fill: i % 2 ? T.accent : T.fg, color: i % 2 ? '#111' : T.bg }) + 14;
          }
        });
        c.footer();
      },
    },
    {
      id: 'gags', theme: 'orange', bg: 'blobs',
      ok: S => S.gags.length >= 2 && true,
      draw(c, S) {
        const { T } = c;
        c.header('catchphrases');
        let y = c.kicker('Your running gags', 260);
        c.text('Phrases that just keep coming back.', M, y + 40, { size: 50, weight: 800 });
        y += 200;
        for (const g of S.gags.slice(0, 5)) {
          const phrase = c.o.quotes ? `"${g.phrase}"` : '"••••••"';
          y = c.text(phrase, M, y, { size: 60, weight: 900, maxLines: 2, lh: 1.05 });
          const who = S.P.get(g.by[0]);
          y = c.text(`on ${g.days} different days · mostly ${c.name(who)}`, M, y + 10, { size: 34, weight: 700, color: alpha(T.fg, 0.7) });
          y += 56;
          if (y > 1650) break;
        }
        c.footer();
      },
    },
    {
      id: 'emoji', theme: 'cream', bg: 'stars',
      ok: S => S.emojiTop.length >= 3,
      draw(c, S) {
        const { T } = c;
        c.header('emoji DNA');
        let y = c.kicker('Your emoji DNA', 260);
        c.text(S.emojiTop[0][0], W / 2, y + 60, { size: 330, align: 'center' });
        c.text(`used ${F.n(S.emojiTop[0][1])} times`, W / 2, y + 450, { size: 50, weight: 900, align: 'center' });
        c.text(S.emojiTop.slice(1, 7).map(e => e[0]).join('  '), W / 2, y + 540, { size: 74, align: 'center' });
        y += 720;
        top(S, 5).forEach((p, i) => {
          const yy = y + i * 110;
          c.avatar(p, M + 40, yy + 38, 38);
          c.text(c.name(p), M + 100, yy + 14, { size: 40, weight: 800, maxW: 420, maxLines: 1 });
          c.text(p.topEmojis.slice(0, 3).map(e => e[0]).join(' ') || '—', W - M, yy + 6, { size: 56, align: 'right' });
        });
        c.text(`${F.n(S.emojiUnique)} different emojis. ${F.n(S.totalEmoji)} in total.`, M, 1700 - 20, { size: 38, weight: 700, color: alpha(T.fg, 0.75) });
        c.footer();
      },
    },
    {
      id: 'mood', theme: 'pink', bg: 'rings',
      ok: S => S.people.filter(p => p.pos + p.neg >= 10).length >= 1,
      draw(c, S) {
        const { T } = c;
        c.header('mood ring');
        let y = c.kicker('Mood ring', 260);
        const ppl = S.people.filter(p => p.pos + p.neg >= 10).slice(0, 6).sort((a, b) => b.positivity - a.positivity);
        const sun = ppl[0];
        c.text('🌞 ' + c.name(sun), M, y + 50, { size: c.fitSize('🌞 ' + c.name(sun), CW, 140), weight: 900 });
        c.text(`is the chat's ray of sunshine: ${F.pct((sun.positivity + 1) / 2)} of their emotional words are positive.`, M, y + 220, { size: 44, weight: 700 });
        y += 420;
        ppl.forEach((p, i) => {
          const yy = y + i * 110, x0 = M + 100, bw = CW - 100;
          c.avatar(p, M + 40, yy + 40, 38);
          c.rect(x0, yy + 18, bw, 44, 22, alpha(T.fg, 0.14));
          const v = (p.positivity + 1) / 2;
          c.rect(x0, yy + 18, Math.max(44, bw * v), 44, 22, mix(T.accent2, T.accent, v), T.fg, 3);
          c.text(F.pct(v), x0 + bw - 20, yy + 22, { size: 34, weight: 900, align: 'right', color: T.fg });
        });
        y += ppl.length * 110 + 50;
        if (S.happiest) c.text(`Happiest month: ${F.MONTHS[S.happiest.mo - 1]} ✨`, M, y, { size: 46, weight: 800 });
        if (S.gloomiest && S.gloomiest.key !== S.happiest.key) c.text(`Gloomiest: ${F.MONTHS[S.gloomiest.mo - 1]} 🌧️`, M, y + 70, { size: 46, weight: 800 });
        c.footer();
      },
    },
    {
      id: 'topics', theme: 'night', bg: 'none',
      ok: S => S.topics.length >= 3,
      draw(c, S) {
        const { T } = c;
        c.header('topics');
        let y = c.kicker('What you talked about', 260);
        const tps = S.topics.slice(0, 7);
        const t0 = tps[0];
        c.text(`${t0.emoji} ${t0.name}`, M, y + 50, { size: c.fitSize(`${t0.emoji} ${t0.name}`, CW, 160), weight: 900, color: T.accent });
        c.text(`came up in ${F.n(t0.n)} messages.`, M, y + 230, { size: 46, weight: 700 });
        // bubble pack
        const bx0 = M - 30, bx1 = W - M + 30, by0 = 720, by1 = 1550;
        const cx = W / 2, cy = (by0 + by1) / 2, placed = [];
        const cols = [T.accent, T.accent2, '#FFE14D', '#8C9BFF', '#FF8A3D', '#5CE1FF', '#D08BFF'];
        const totN = sum(tps, t => t.n);
        const scale = Math.sqrt(0.5 * (bx1 - bx0) * (by1 - by0) / Math.PI / totN);
        tps.forEach((t, i) => {
          const r = Math.max(68, Math.min(250, scale * Math.sqrt(t.n)));
          let pos = null;
          for (let k = 0; k < 6000 && !pos; k++) {
            const a = k * 0.25, d = k * 0.5;
            const x = cx + Math.cos(a) * d, yy = cy + Math.sin(a) * d;
            if (x - r < bx0 || x + r > bx1 || yy - r < by0 || yy + r > by1) continue;
            if (placed.every(p => Math.hypot(p.x - x, p.y - yy) > p.r + r + 10)) pos = { x, y: yy, r };
          }
          if (!pos) return;
          placed.push(pos);
          c.circle(pos.x, pos.y, r, cols[i % cols.length]);
          c.text(t.emoji, pos.x, pos.y - r * 0.42, { size: r * 0.5, align: 'center' });
          c.text(t.name, pos.x, pos.y + r * 0.12, { size: Math.min(r * 0.3, 52), weight: 900, align: 'center', color: '#111', maxW: r * 1.8, fit: true });
        });
        const lines = tps.filter(t => t.champ && S.people.length > 1).slice(0, 2).map(t => `${c.name(S.P.get(t.champ))} can't stop talking about ${t.name.toLowerCase()} (${F.n(t.champN)}×)`);
        c.text(lines.join('\n'), M, 1590, { size: 38, weight: 700, color: alpha(T.fg, 0.85), maxLines: 3 });
        c.footer();
      },
    },
    {
      id: 'soft', theme: 'red', bg: 'blobs',
      ok: S => sum(S.people, p => p.love + p.hearts + p.sorry + p.thanks) >= 5,
      draw(c, S) {
        const { T } = c;
        c.header('the soft side');
        let y = c.kicker('The soft side', 260);
        const totalLove = sum(S.people, p => p.love + p.hearts);
        c.text(F.n(totalLove), M, y + 40, { size: 240, weight: 900, color: T.accent });
        c.text('hearts & "love you"s exchanged 💘', M, y + 300, { size: 50, weight: 800 });
        const sections = [
          ['💘 Most loving', p => p.love + p.hearts, n => `${F.n(n)} hearts & love`],
          ['🙇 Most apologetic', p => p.sorry, n => `said sorry ${F.n(n)}×`],
          ['🙏 Most grateful', p => p.thanks, n => `said thanks ${F.n(n)}×`],
        ];
        y += 470;
        for (const [title, f, desc] of sections) {
          const best = maxBy(S.people, f);
          if (!f(best)) continue;
          c.rect(M, y, CW, 230, 40, alpha(T.fg, 0.1));
          c.text(title.toUpperCase(), M + 40, y + 36, { size: 32, weight: 900, spacing: 2 });
          c.avatar(best, M + 84, y + 150, 44);
          c.text(c.name(best), M + 150, y + 106, { size: 52, weight: 900, maxW: CW - 190, maxLines: 1 });
          c.text(desc(f(best)), M + 150, y + 166, { size: 34, weight: 700, color: alpha(T.fg, 0.8) });
          y += 260;
        }
        c.footer();
      },
    },
    {
      id: 'questions', theme: 'teal', bg: 'stars',
      ok: S => sum(S.people, p => p.questions) >= 10 && S.people.length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('Q&A');
        const cur = maxBy(S.people, p => p.questions);
        let y = c.kicker('The curious one', 260);
        c.text(c.name(cur), M, y + 40, { size: c.fitSize(c.name(cur), CW, 160), weight: 900 });
        c.text(`asked ${F.n(cur.questions)} questions. That's ${F.pct(cur.questions / Math.max(1, cur.texts))} of everything they wrote.`, M, y + 220, { size: 44, weight: 700 });
        y += 420;
        c.text('?', W - M + 20, y - 60, { size: 560, weight: 900, color: alpha(T.accent, 0.35), align: 'right' });
        const ig = maxBy(S.people, p => p.ignoredQuestions);
        c.kicker('Left on read', y, T.accent);
        c.text(`${c.name(ig)}'s questions were ignored`, M, y + 120, { size: 56, weight: 900, maxW: CW - 150 });
        c.text(`${F.n(ig.ignoredQuestions)} times`, M, y + 270, { size: 150, weight: 900, color: T.accent });
        c.text('No one replied for 4+ hours. Brutal.', M, y + 450, { size: 42, weight: 700 });
        c.bars(top(S, 4).map(p => ({ p, value: p.ignoredQuestions, label: F.n(p.ignoredQuestions) })), y + 540, { rowH: 92, barH: 24, avatar: false });
        c.footer();
      },
    },
    {
      id: 'punct', theme: 'yellow', bg: 'stripes',
      ok: S => S.people.filter(p => p.texts >= 30).length >= 1,
      draw(c, S) {
        const { T } = c;
        c.header('punctuation personality');
        let y = c.kicker('Punctuation personality', 260);
        c.text('How you type says a lot about you.', M, y + 40, { size: 50, weight: 800 });
        const traits = [
          ['ellipsis', 'The Ellipsis Enthusiast', 'so... anyway...'],
          ['excl', 'The Exclaimer', 'OMG YES!!!'],
          ['caps', 'The Shouter', 'WHY ARE WE YELLING'],
          ['periodEnd', 'The Period Ender', 'Ok. Fine. Sure.'],
          ['lowerStart', 'The lowercase purist', 'no caps no stress'],
          ['multiQ', 'The Confused One', 'wait what??'],
          ['emoji', 'The Emoji Narrator', '✨💅😭🙏'],
        ];
        const ppl = S.people.filter(p => p.texts >= 30).slice(0, 5);
        const means = {};
        for (const [k] of traits) means[k] = sum(ppl, p => p.punct[k]) / ppl.length || 1e-9;
        const used = new Set();
        y += 200;
        const rowH = Math.min(270, 1150 / ppl.length);
        ppl.forEach((p, i) => {
          const ranked = traits.map(t => ({ t, s: (p.punct[t[0]] / (means[t[0]] || 1e-9)) * Math.sqrt(p.punct[t[0]]) })).sort((a, b) => b.s - a.s);
          const pick = ranked.find(r => !used.has(r.t[0]) && p.punct[r.t[0]] > 0) || ranked[0];
          used.add(pick.t[0]);
          const [key, title, sample] = pick.t;
          const yy = y + i * rowH;
          c.avatar(p, M + 50, yy + 60, 50);
          c.text(c.name(p), M + 130, yy + 12, { size: 34, weight: 700, maxW: CW - 130, maxLines: 1, color: alpha(T.fg, 0.75) });
          c.text(title, M + 130, yy + 56, { size: 52, weight: 900, maxW: CW - 130, fit: true });
          c.text(`"${sample}"  ·  ${F.pct(p.punct[key], key === 'emoji' ? 0 : 0)}${key === 'emoji' ? ' emoji/msg' : ' of messages'}`.replace(/(\d+)% emoji\/msg/, (m0, d) => (p.punct.emoji).toFixed(2) + ' per message'), M + 130, yy + 128, { size: 34, weight: 600, maxW: CW - 130, maxLines: 1 });
        });
        c.footer();
      },
    },
    {
      id: 'media', theme: 'grape', bg: 'rings',
      ok: S => S.totalMedia + S.totalLinks >= 5,
      draw(c, S) {
        const { T } = c;
        c.header('media moguls');
        let y = c.kicker('Media moguls', 260, T.accent2);
        const tot = (p, ks) => ks.reduce((s, k) => s + p.media[k], 0);
        const cats = [
          ['🎙️', 'The Podcaster', p => p.media.audio, 'voice notes'],
          ['📸', 'The Paparazzo', p => tot(p, ['image', 'video']), 'photos & videos'],
          ['🦄', 'The Sticker Lord', p => tot(p, ['sticker', 'gif']), 'stickers & GIFs'],
          ['🔗', 'The Curator', p => p.links, 'links'],
        ].filter(cat => S.people.some(p => cat[2](p) > 0));
        y += 60;
        cats.forEach(([em, title, f, unit], i) => {
          const best = maxBy(S.people, f);
          const yy = y + i * 270;
          c.rect(M, yy, CW, 240, 40, alpha(T.fg, 0.08));
          c.text(em, M + 40, yy + 60, { size: 110 });
          c.text(title.toUpperCase(), M + 210, yy + 40, { size: 30, weight: 900, color: T.accent2, spacing: 3 });
          c.text(c.name(best), M + 210, yy + 84, { size: 60, weight: 900, maxW: CW - 250, maxLines: 1 });
          c.text(`${F.n(f(best))} ${unit} · ${F.n(sum(S.people, f))} total`, M + 210, yy + 164, { size: 36, weight: 700, color: alpha(T.fg, 0.8) });
        });
        if (S.domains.length) {
          const yy = y + cats.length * 270 + 20;
          c.text('MOST SHARED: ' + S.domains.slice(0, 3).map(d => `${d[0]} (${d[1]})`).join(' · '), M, yy, { size: 34, weight: 800, maxLines: 2 });
        }
        c.footer();
      },
    },
    {
      id: 'secrets', theme: 'night', bg: 'stars',
      ok: S => sum(S.people, p => p.deleted + p.edited) >= 3,
      draw(c, S) {
        const { T } = c;
        c.header('secrets & regrets');
        let y = c.kicker('Secrets & regrets', 260, T.accent2);
        const del = sum(S.people, p => p.deleted);
        c.text(F.n(del), M, y + 40, { size: 280, weight: 900, color: T.accent2 });
        c.text('messages were deleted. 🫣\nWe will never know.', M, y + 340, { size: 56, weight: 800 });
        y += 600;
        const d = maxBy(S.people, p => p.deleted), e = maxBy(S.people, p => p.edited);
        if (d.deleted) {
          c.text('🕵️ THE SECRET KEEPER', M, y, { size: 34, weight: 900, spacing: 3 });
          c.text(`${c.name(d)}`, M, y + 60, { size: 80, weight: 900, maxLines: 1 });
          c.text(`deleted ${F.n(d.deleted)} messages`, M, y + 160, { size: 42, weight: 700, color: alpha(T.fg, 0.8) });
          y += 300;
        }
        if (e.edited) {
          c.text('✏️ THE PERFECTIONIST', M, y, { size: 34, weight: 900, spacing: 3, color: T.accent });
          c.text(`${c.name(e)}`, M, y + 60, { size: 80, weight: 900, maxLines: 1, color: T.accent });
          c.text(`edited ${F.n(e.edited)} messages after sending`, M, y + 160, { size: 42, weight: 700, color: alpha(T.fg, 0.8) });
        }
        c.footer();
      },
    },
    {
      id: 'rituals', theme: 'blue', bg: 'waves',
      ok: S => sum(S.people, p => p.gm + p.gn) >= 5,
      draw(c, S) {
        const { T } = c;
        c.header('rituals');
        let y = c.kicker('Morning & night rituals', 260);
        const gm = maxBy(S.people, p => p.gm), gn = maxBy(S.people, p => p.gn);
        c.text('☀️', M, y + 70, { size: 120 });
        c.text(F.n(sum(S.people, p => p.gm)), M + 180, y + 70, { size: 120, weight: 900, color: T.accent });
        c.text(`good mornings · most by ${c.name(gm)}`, M, y + 230, { size: 42, weight: 700 });
        c.text('🌙', M, y + 360, { size: 120 });
        c.text(F.n(sum(S.people, p => p.gn)), M + 180, y + 360, { size: 120, weight: 900, color: T.accent });
        c.text(`good nights · most by ${c.name(gn)}`, M, y + 520, { size: 42, weight: 700 });
        const beds = S.people.filter(p => p.bedtime != null).slice(0, 6).sort((a, b) => a.bedtime - b.bedtime);
        if (beds.length) {
          y += 680;
          c.text('OFFICIAL BEDTIMES', M, y, { size: 34, weight: 900, spacing: 4 });
          beds.forEach((p, i) => {
            const m = Math.round(p.bedtime) % (24 * 60);
            const yy = y + 70 + i * 100;
            c.avatar(p, M + 38, yy + 36, 36);
            c.text(c.name(p), M + 100, yy + 12, { size: 42, weight: 800, maxW: 520, maxLines: 1 });
            c.text(F.time(Math.floor(m / 60), m % 60), W - M, yy + 8, { size: 50, weight: 900, align: 'right', color: T.accent });
          });
        }
        c.footer();
      },
    },
    {
      id: 'plans', theme: 'lime', bg: 'stripes',
      ok: S => sum(S.people, p => p.plans) >= 3,
      draw(c, S) {
        const { T } = c;
        c.header('plans vs. reality');
        let y = c.kicker('Plans vs. reality', 260);
        const plans = sum(S.people, p => p.plans);
        c.text(F.n(plans), M, y + 30, { size: 280, weight: 900 });
        c.text('times someone said "we should…" or "let\'s…"', M, y + 330, { size: 50, weight: 800, color: T.accent });
        c.text('How many actually happened? We don\'t want to know.', M, y + 470, { size: 40, weight: 600 });
        const pl = maxBy(S.people, p => p.plans);
        y += 620;
        c.text('🗓️ CHIEF PLANNER', M, y, { size: 34, weight: 900, spacing: 3 });
        c.text(`${c.name(pl)} · ${F.n(pl.plans)} plans`, M, y + 60, { size: 64, weight: 900, maxW: CW, fit: true });
        const late = maxBy(S.people, p => p.late);
        if (late.late > 0) {
          y += 220;
          c.text('🏃 ALWAYS "ON MY WAY"', M, y, { size: 34, weight: 900, spacing: 3 });
          c.text(`${c.name(late)} · ${F.n(late.late)}× omw / 5 min / running late`, M, y + 60, { size: 54, weight: 900, maxW: CW, maxLines: 2 });
        }
        c.footer();
      },
    },
    {
      id: 'duo', theme: 'pink', bg: 'rings',
      ok: S => S.isGroup && S.pairs.length >= 2,
      draw(c, S) {
        const { T } = c;
        c.header('chemistry');
        let y = c.kicker('The power duo', 260);
        const best = S.pairs[0];
        const a = S.P.get(best.a), b = S.P.get(best.b);
        c.avatar(a, W / 2 - 110, y + 280, 170);
        c.avatar(b, W / 2 + 110, y + 280, 170);
        c.text(`${c.name(a)} & ${c.name(b)}`, W / 2, y + 520, { size: c.fitSize(`${c.name(a)} & ${c.name(b)}`, CW, 110), weight: 900, align: 'center' });
        c.text(`${F.n(best.n)} rapid-fire back-and-forths`, W / 2, y + 660, { size: 50, weight: 800, align: 'center', color: T.accent2 });
        c.text('(replies to each other within 10 minutes)', W / 2, y + 730, { size: 34, weight: 600, align: 'center' });
        y += 860;
        c.text('OTHER STRONG BONDS', M, y, { size: 34, weight: 900, spacing: 4 });
        S.pairs.slice(1, 4).forEach((pr, i) => {
          const pa = S.P.get(pr.a), pb = S.P.get(pr.b), yy = y + 70 + i * 110;
          c.avatar(pa, M + 38, yy + 38, 38); c.avatar(pb, M + 100, yy + 38, 38);
          c.text(`${c.name(pa)} & ${c.name(pb)}`, M + 170, yy + 14, { size: 42, weight: 800, maxW: CW - 360, maxLines: 1 });
          c.text(F.n(pr.n), W - M, yy + 14, { size: 42, weight: 900, align: 'right' });
        });
        c.footer();
      },
    },
    {
      id: 'marathon', theme: 'orange', bg: 'waves',
      ok: S => S.marathon.n >= 20,
      draw(c, S) {
        const { T } = c;
        c.header('the marathon');
        let y = c.kicker('The marathon', 260);
        c.text('Your longest non-stop conversation lasted', M, y + 50, { size: 54, weight: 800 });
        const d = F.durLong(S.marathon.dur);
        c.text(d, M - 6, y + 250, { size: c.fitSize(d, CW, 240), weight: 900, color: T.accent });
        const st = new Date(S.marathon.start), en = new Date(S.marathon.end);
        c.text(`${F.n(S.marathon.n)} messages without a break longer than 20 minutes.`, M, y + 560, { size: 48, weight: 800 });
        c.text(`${F.DAYS[st.getDay()]}, ${F.date(S.marathon.start)}\n${F.time(st.getHours(), st.getMinutes())} → ${F.time(en.getHours(), en.getMinutes())}`, M, y + 760, { size: 48, weight: 700 });
        c.text(`Somebody had to sleep at some point.`, M, y + 960, { size: 40, weight: 600, color: alpha(T.fg, 0.75) });
        c.footer();
      },
    },
    {
      id: 'personas', theme: 'night', bg: 'blobs',
      ok: S => S.archetypes.length >= 1,
      draw(c, S) {
        const { T } = c;
        c.header('chat personas');
        let y = c.kicker('Your chat personas', 260, T.accent);
        const list = S.archetypes.slice(0, 6);
        const rowH = Math.min(330, 1250 / list.length);
        y += 70;
        list.forEach((a, i) => {
          const yy = y + i * rowH;
          const col = c.pcol(a.person);
          c.rect(M, yy, CW, rowH - 26, 40, alpha(col, 0.16), col, 3);
          const em = Math.min(110, rowH * 0.42);
          c.text(a.emoji, M + 36, yy + (rowH - 26) / 2 - em * 0.55, { size: em });
          const x = M + 56 + em * 1.15;
          c.text(c.name(a.person), x, yy + 28, { size: 32, weight: 700, color: alpha(T.fg, 0.75), maxW: W - M - x - 30, maxLines: 1 });
          c.text(a.title, x, yy + 70, { size: Math.min(62, rowH * 0.22), weight: 900, color: col, maxW: W - M - x - 30, fit: true });
          if (rowH > 200) c.text(a.reason, x, yy + 70 + Math.min(62, rowH * 0.22) * 1.2, { size: 32, weight: 600, maxW: W - M - x - 30, maxLines: 2 });
        });
        c.footer();
      },
    },
    {
      id: 'summary', theme: 'lime', bg: 'none',
      draw(c, S) {
        const { T } = c;
        c.header('summary');
        c.text(S.chatName, M, 220, { size: c.fitSize(S.chatName, CW, 110, 900, 50), weight: 900, maxLines: 1 });
        c.text(`${yearLabel(S)} wrapped up`, M, 350, { size: 52, weight: 800, color: T.accent });
        const cells = [
          ['Messages', F.n(S.totalMsgs)],
          ['Top yapper', c.name(S.people[0])],
          ['Longest streak', S.streak.n + ' days'],
          ['Peak hour', F.hour(S.peakHour)],
          ['Top emoji', S.emojiTop[0] ? S.emojiTop[0][0] : '–'],
          ['Biggest day', F.dateShort(F.dayKeyToDate(S.busiest.day))],
          ['Top topic', S.topics[0] ? S.topics[0].emoji + ' ' + S.topics[0].name : '–'],
          [S.isGroup ? 'Power duo' : 'Fastest reply', S.isGroup && S.pairs[0] ? `${c.name(S.P.get(S.pairs[0].a))} & ${c.name(S.P.get(S.pairs[0].b))}` : (() => { const f = S.people.filter(p => p.medianReply != null).sort((a, b) => a.medianReply - b.medianReply)[0]; return f ? c.name(f) : '–'; })()],
        ];
        const y0 = 470, ch = 210;
        cells.forEach(([k, v], i) => {
          const x = M + (i % 2) * (CW / 2 + 10), y = y0 + Math.floor(i / 2) * (ch + 20);
          c.rect(x, y, CW / 2 - 10, ch, 36, i === 0 ? T.fg : alpha(T.fg, 0.08));
          c.text(k.toUpperCase(), x + 32, y + 32, { size: 28, weight: 900, spacing: 2, color: i === 0 ? T.bg : T.fg });
          c.text(v, x + 32, y + 90, { size: c.fitSize(v, CW / 2 - 80, 72, 900, 30), weight: 900, color: i === 0 ? T.bg : T.fg });
        });
        let y = y0 + 4 * (ch + 20) + 30;
        c.text('PERSONAS', M, y, { size: 30, weight: 900, spacing: 3 });
        y += 64;
        let x = M;
        for (const a of S.archetypes.slice(0, 8)) {
          const str = `${a.emoji} ${c.name(a.person)}: ${a.title.replace(/^The /, '')}`;
          const w = c.measure(str, 32, 800) + 40;
          if (x + w > W - M) { x = M; y += 76; }
          if (y > 1700) break;
          c.chip(str, x, y, { size: 32, fill: T.fg, color: T.bg });
          x += w + 14;
        }
        const months = S.months.slice(-24);
        const sy0 = Math.max(y + 130, 1500), sy1 = 1740;
        if (months.length >= 3 && sy1 - sy0 > 80) {
          const mx = Math.max(...months.map(m => m.n), 1), bw = CW / months.length;
          months.forEach((m, i) => {
            const h = Math.max(6, (sy1 - sy0) * m.n / mx);
            c.rect(M + i * bw + bw * 0.15, sy1 - h, bw * 0.7, h, Math.min(10, bw * 0.3), m.key === S.peakMonth.key ? T.accent : alpha(T.fg, 0.85));
          });
        }
        c.footer();
      },
    },
  ];

  const THEME_ORDER = Object.keys(THEMES);

  /** Which cards make sense for this chat. */
  function availableCards(S) {
    return CARDS.filter(card => { try { return !card.ok || card.ok(S); } catch (e) { return false; } });
  }

  /** Render one card into the given canvas (resized to 1080x1920). */
  function renderCard(canvas, card, S, opts = {}) {
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    const T = THEMES[card.theme] || THEMES[THEME_ORDER[0]];
    let seed = 0;
    for (const ch of card.id + S.chatName) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
    const c = new Painter(ctx, T, S, { quotes: true, ...opts, seed });
    ctx.save();
    c.background(card.bg === 'none' ? 'plain' : card.bg);
    card.draw(c, S);
    c.grain();
    ctx.restore();
    return canvas;
  }

  /** Short display names: first name if unique, else full name. */
  function attachShortNames(S) {
    const firsts = new Map();
    for (const p of S.people) {
      const f = p.name.split(/\s+/)[0];
      firsts.set(f, (firsts.get(f) || 0) + 1);
    }
    const map = new Map();
    for (const p of S.people) {
      const f = p.name.split(/\s+/)[0];
      const isPhone = /^\+?[\d\s()-]{6,}$/.test(p.name);
      map.set(p.name, isPhone ? '…' + p.name.replace(/\D/g, '').slice(-4) : (firsts.get(f) === 1 && f.length >= 2 ? f : p.name));
    }
    S.short = n => map.get(n) || n;
    return S;
  }

  root.WCards = { CARDS, THEMES, availableCards, renderCard, attachShortNames, W, H };
})(typeof window !== 'undefined' ? window : globalThis);
