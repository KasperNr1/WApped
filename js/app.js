/* UI glue: file loading, year selection, rendering the card gallery, viewer and downloads. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const state = { parsed: null, fileName: '', chatName: '', year: null, quotes: true, cards: [], S: null, viewer: -1, renderToken: 0 };

  // ---------- loading ----------
  async function readFile(file) {
    if (/\.zip$/i.test(file.name) || file.type === 'application/zip') {
      const txts = await WZip.extractChatTexts(file);
      if (!txts.length) throw new Error('No chat .txt file found inside this ZIP.');
      txts.sort((a, b) => b.text.length - a.text.length);
      const chat = txts.find(t => /chat/i.test(t.name)) || txts[0];
      return { text: chat.text, name: /^_?chat\.txt$/i.test(chat.name) ? file.name : chat.name };
    }
    return { text: await file.text(), name: file.name };
  }

  async function loadText(text, fileName, chatName) {
    setStatus('Reading messages…');
    await tick();
    const parsed = WParser.parse(text);
    if (parsed.messages.length < 10) throw new Error("That doesn't look like a WhatsApp export (found " + parsed.messages.length + ' messages). Export a chat via ⋮ / Contact info → Export chat → Without media.');
    state.parsed = parsed;
    state.fileName = fileName;
    state.chatName = chatName || WParser.chatNameFromFile(fileName, parsed.participants);
    const counts = new Map();
    for (const m of parsed.messages) counts.set(m.y, (counts.get(m.y) || 0) + 1);
    const years = [...counts.keys()].sort((a, b) => b - a);
    const sel = $('#year');
    sel.innerHTML = '';
    for (const y of years) sel.add(new Option(`${y}  (${counts.get(y).toLocaleString('en-US')} msgs)`, y));
    sel.add(new Option('All time', 'all'));
    const latest = years[0];
    state.year = counts.get(latest) >= 100 ? latest : null;
    sel.value = state.year ? String(state.year) : 'all';
    $('#chatname').value = state.chatName;
    document.body.classList.add('has-data');
    await build();
  }

  async function handleFile(file) {
    try {
      setStatus('Opening ' + file.name + '…', true);
      const { text, name } = await readFile(file);
      await loadText(text, name);
    } catch (e) {
      console.error(e);
      setStatus('⚠️ ' + e.message, true, true);
    }
  }

  // ---------- building ----------
  async function build() {
    const token = ++state.renderToken;
    setStatus('Crunching the numbers…');
    await tick();
    const S = WAnalyze.analyze(state.parsed, { year: state.year, chatName: state.chatName });
    WCards.attachShortNames(S);
    state.S = S;
    const cards = WCards.availableCards(S);
    const grid = $('#grid');
    grid.innerHTML = '';
    for (const c of state.cards) if (c.url) URL.revokeObjectURL(c.url);
    state.cards = cards.map(card => ({ card, blob: null, url: null }));
    const canvas = document.createElement('canvas');
    for (let i = 0; i < cards.length; i++) {
      if (token !== state.renderToken) return;
      setStatus(`Designing card ${i + 1} of ${cards.length}…`);
      const fig = document.createElement('button');
      fig.className = 'thumb';
      fig.setAttribute('aria-label', 'Open card ' + (i + 1));
      grid.appendChild(fig);
      try {
        WCards.renderCard(canvas, cards[i], S, { quotes: state.quotes });
        const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
        if (token !== state.renderToken) return;
        const url = URL.createObjectURL(blob);
        state.cards[i].blob = blob; state.cards[i].url = url;
        const img = new Image();
        img.src = url; img.alt = cards[i].id;
        fig.appendChild(img);
        fig.addEventListener('click', () => openViewer(i));
      } catch (e) {
        console.error('card failed', cards[i].id, e);
        fig.remove();
      }
      await tick();
    }
    state.cards = state.cards.filter(c => c.blob);
    // re-bind indices after possible removals
    [...grid.children].forEach((el, i) => { const n = el.cloneNode(true); n.addEventListener('click', () => openViewer(i)); el.replaceWith(n); });
    const ppl = S.people.length;
    setStatus(`${S.totalMsgs.toLocaleString('en-US')} messages · ${ppl} ${ppl === 1 ? 'person' : 'people'} · ${state.cards.length} cards. Tap a card to view or share it.`);
  }

  // ---------- viewer ----------
  function openViewer(i) {
    state.viewer = i;
    const v = $('#viewer');
    v.hidden = false;
    $('#viewer-img').src = state.cards[i].url;
    $('#viewer-count').textContent = `${i + 1} / ${state.cards.length}`;
    $('#share').hidden = !(navigator.canShare && navigator.canShare({ files: [new File([state.cards[i].blob], 'x.png', { type: 'image/png' })] }));
    document.body.style.overflow = 'hidden';
  }
  function closeViewer() { $('#viewer').hidden = true; state.viewer = -1; document.body.style.overflow = ''; }
  function step(d) { if (state.viewer < 0) return; openViewer((state.viewer + d + state.cards.length) % state.cards.length); }

  function fileBase() {
    return ('wapped-' + state.chatName.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').toLowerCase() + '-' + (state.year || 'all-time')).slice(0, 80);
  }
  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function cardFileName(i) { return `${fileBase()}-${String(i + 1).padStart(2, '0')}-${state.cards[i].card.id}.png`; }

  async function downloadAll() {
    const files = [];
    for (let i = 0; i < state.cards.length; i++) files.push({ name: cardFileName(i), data: new Uint8Array(await state.cards[i].blob.arrayBuffer()) });
    download(WZip.makeZip(files), fileBase() + '.zip');
  }

  // ---------- back to start ----------
  function goHome() {
    state.renderToken++; // stop any card rendering still in progress
    closeViewer();
    for (const c of state.cards) if (c.url) URL.revokeObjectURL(c.url);
    Object.assign(state, { parsed: null, fileName: '', chatName: '', year: null, cards: [], S: null });
    $('#grid').innerHTML = '';
    $('#status').textContent = '';
    $('#landing-status').textContent = '';
    $('#file').value = ''; $('#file2').value = '';
    document.body.classList.remove('has-data');
    if (location.hash) history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);
  }

  // ---------- helpers ----------
  const tick = () => new Promise(r => setTimeout(r, 0));
  function setStatus(msg, landing, error) {
    const el = landing && !document.body.classList.contains('has-data') ? $('#landing-status') : $('#status');
    el.textContent = msg;
    el.classList.toggle('error', !!error);
  }

  // ---------- wiring ----------
  function init() {
    const drop = $('#drop');
    const input = $('#file');
    input.addEventListener('change', () => input.files[0] && handleFile(input.files[0]));
    $('#file2').addEventListener('change', e => e.target.files[0] && handleFile(e.target.files[0]));
    ['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { e.preventDefault(); if (ev === 'drop' || e.target === document.documentElement) drop.classList.remove('over'); }));
    document.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) handleFile(f); });
    $('#demo').addEventListener('click', () => loadText(WDemo.generate(42), 'demo.txt', WDemo.chatName).catch(e => setStatus('⚠️ ' + e.message, true, true)));
    $('#year').addEventListener('change', e => { state.year = e.target.value === 'all' ? null : +e.target.value; build(); });
    $('#quotes').addEventListener('change', e => { state.quotes = e.target.checked; build(); });
    let nameTimer;
    $('#chatname').addEventListener('input', e => { clearTimeout(nameTimer); nameTimer = setTimeout(() => { state.chatName = e.target.value.trim() || 'Our chat'; build(); }, 500); });
    $('#zipall').addEventListener('click', downloadAll);
    $('#home').addEventListener('click', goHome);
    $('#close').addEventListener('click', closeViewer);
    $('#prev').addEventListener('click', () => step(-1));
    $('#next').addEventListener('click', () => step(1));
    $('#viewer').addEventListener('click', e => { if (e.target.id === 'viewer') closeViewer(); });
    $('#save').addEventListener('click', () => download(state.cards[state.viewer].blob, cardFileName(state.viewer)));
    $('#share').addEventListener('click', async () => {
      const i = state.viewer;
      try { await navigator.share({ files: [new File([state.cards[i].blob], cardFileName(i), { type: 'image/png' })] }); } catch (e) { /* cancelled */ }
    });
    document.addEventListener('keydown', e => {
      if (state.viewer < 0) return;
      if (e.key === 'Escape') closeViewer();
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); step(1); }
    });
    let touchX = null;
    $('#viewer').addEventListener('touchstart', e => { touchX = e.touches[0].clientX; }, { passive: true });
    $('#viewer').addEventListener('touchend', e => { if (touchX == null) return; const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1); touchX = null; });

    // dev hook: #demo loads the demo chat; #demo&card=<id> renders one card full-size (for screenshots)
    const hash = new URLSearchParams(location.hash.slice(1));
    if (hash.has('demo')) {
      const only = hash.get('card');
      if (only) {
        const parsed = WParser.parse(WDemo.generate(42));
        const S = WCards.attachShortNames(WAnalyze.analyze(parsed, { year: 2026, chatName: WDemo.chatName }));
        const card = WCards.CARDS.find(c => c.id === only);
        document.body.innerHTML = '';
        document.body.style.margin = '0';
        const cv = document.createElement('canvas');
        cv.style.display = 'block';
        document.body.appendChild(cv);
        WCards.renderCard(cv, card, S, { quotes: hash.get('quotes') !== '0' });
        document.title = 'ready';
      } else $('#demo').click();
    }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
