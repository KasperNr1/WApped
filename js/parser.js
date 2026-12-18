/* WhatsApp export parser. Handles iOS ("[18.12.26, 14:03:22] Name: msg") and
 * Android ("18/12/2026, 14:03 - Name: msg") formats, 12h/24h clocks, D/M vs M/D
 * order detection, multi-line messages, media / deleted / edited / system markers
 * in English and German (plus a few other languages for the most common markers). */
(function (root) {
  'use strict';

  // [date, time] at line start. Brackets optional (iOS has them, Android doesn't).
  const LINE_RE = /^\[?(\d{1,4})[./\-](\d{1,2})[./\-](\d{1,4}),?\s+(\d{1,2})[:.](\d{2})(?:[:.](\d{2}))?\s*([AaPp]\.?\s?[Mm]\.?)?\]?\s*(?:[-–—]\s)?(.*)$/;

  const MEDIA_RULES = [
    // iOS style: "image omitted" / "Bild weggelassen"
    [/\b(image|photo|bild|foto|afbeelding|imagen)\s+(omitted|weggelassen|weggelaten|omitida|omitido)\b/i, 'image'],
    [/\b(video)\s+(omitted|weggelassen|weggelaten|omitido)\b/i, 'video'],
    [/\b(audio)\s+(omitted|weggelassen|weggelaten|omitido)\b/i, 'audio'],
    [/\b(sticker)\s+(omitted|weggelassen|weggelaten|omitido)\b/i, 'sticker'],
    [/\b(gif)\s+(omitted|weggelassen|weggelaten|omitido)\b/i, 'gif'],
    [/\b(document|dokument|documento)\s+(omitted|weggelassen|weggelaten|omitido)\b/i, 'document'],
    [/\b(contact card|kontaktkarte|contactkaart|tarjeta de contacto)\s+(omitted|weggelassen|weggelaten|omitida)\b/i, 'contact'],
    // Android attached files: "IMG-20260101-WA0001.jpg (file attached)"
    [/\.(jpe?g|png|webp|heic)\s*\((file attached|datei angehängt|bestand bijgevoegd|archivo adjunto)\)/i, 'image'],
    [/\.(opus|m4a|mp3|aac|ogg)\s*\((file attached|datei angehängt|bestand bijgevoegd|archivo adjunto)\)/i, 'audio'],
    [/\.(mp4|mov|3gp|mkv)\s*\((file attached|datei angehängt|bestand bijgevoegd|archivo adjunto)\)/i, 'video'],
    [/STK-.*\.webp|\.was\s*\(/i, 'sticker'],
    [/\.(vcf)\s*\(/i, 'contact'],
    [/\((file attached|datei angehängt|bestand bijgevoegd|archivo adjunto)\)/i, 'document'],
    // Android generic
    [/^<(media omitted|medien ausgeschlossen|media weggelaten|multimedia omitido|médias omis|media omessi)>$/i, 'other'],
    [/^(location|standort|locatie|ubicación):\s*https?:\/\//i, 'location'],
    [/^(live location shared|live-standort wird geteilt)/i, 'location'],
    [/^(poll|umfrage|peiling|encuesta):/i, 'poll'],
    [/^(view once|einmalansicht)/i, 'other'],
  ];

  const DELETED_RE = /^(this message was deleted|you deleted this message|diese nachricht wurde gelöscht|du hast diese nachricht gelöscht|dit bericht is verwijderd|je hebt dit bericht verwijderd|se eliminó este mensaje|eliminaste este mensaje)\.?$/i;
  const EDITED_RE = /\s*<(this message was edited|diese nachricht wurde bearbeitet|dit bericht is bewerkt|se editó este mensaje)>\s*$/i;
  const CALL_RE = /^(missed (voice|video|group voice|group video) call|(voice|video) call|verpasster (sprach|video)anruf|(sprach|video)anruf|gemiste (spraak|video)oproep)/i;
  const SYSTEM_RE = /(end-to-end encrypted|ende-zu-ende-verschlüsselt|end-to-end versleuteld|cifrados de extremo a extremo|created (the )?group|hat die gruppe|added|hinzugefügt|removed|entfernt|left$|hat die gruppe verlassen|joined using|ist über den einladungslink|changed (the|this group's|their)|hat (den|das|die) .* geändert|security code|sicherheitsnummer|disappearing messages|selbstlöschende nachrichten|is a contact|ist ein kontakt|pinned a message|hat eine nachricht angeheftet|now an admin|jetzt admin|blocked this contact|kontakt blockiert|this chat is with a business|business account)/i;

  /** Decide D/M/Y vs M/D/Y vs Y/M/D from all timestamp lines. */
  function detectDateOrder(lines) {
    let firstOver12 = 0, secondOver12 = 0, yearFirst = 0, n = 0;
    for (const raw of lines) {
      const m = LINE_RE.exec(raw);
      if (!m) continue;
      n++;
      const a = +m[1], b = +m[2];
      if (m[1].length === 4) yearFirst++;
      else if (a > 12) firstOver12++;
      else if (b > 12) secondOver12++;
      if (n > 20000) break;
    }
    if (yearFirst > n / 2) return 'YMD';
    if (secondOver12 > firstOver12) return 'MDY';
    return 'DMY';
  }

  function clean(line) {
    return line.replace(/[\u202f\u00a0]/g, ' ').replace(/^[\u200e\u200f\ufeff]+/, '');
  }

  function classify(text, rawText) {
    const t = text.trim();
    if (DELETED_RE.test(t)) return { type: 'deleted' };
    for (const [re, kind] of MEDIA_RULES) if (re.test(t)) return { type: 'media', media: kind };
    if (CALL_RE.test(t)) return { type: 'call' };
    if (/^null$/.test(t)) return { type: 'media', media: 'other' }; // Android view-once
    // iOS prefixes system notices inside named chats with an LRM
    if (/^\u200e/.test(rawText) && SYSTEM_RE.test(t)) return { type: 'system' };
    return { type: 'text' };
  }

  /**
   * @param {string} input raw export text
   * @returns {{messages: Array, participants: string[], format: string, dateOrder: string, systemCount: number}}
   */
  function parse(input) {
    const lines = input.replace(/\r\n?/g, '\n').split('\n').map(clean);
    const order = detectDateOrder(lines);
    const raw = [];
    let cur = null;
    let isIOS = 0;
    for (const lineRaw of input.replace(/\r\n?/g, '\n').split('\n')) {
      const line = clean(lineRaw);
      const m = LINE_RE.exec(line);
      if (!m) {
        if (cur) cur.lines.push(lineRaw.replace(/[\u202f\u00a0]/g, ' '));
        continue;
      }
      if (line.startsWith('[')) isIOS++;
      let [, a, b, c, hh, mm, ss, ampm, rest] = m;
      let y, mo, d;
      if (order === 'YMD') { y = +a; mo = +b; d = +c; }
      else if (order === 'MDY') { mo = +a; d = +b; y = +c; }
      else { d = +a; mo = +b; y = +c; }
      if (y < 100) y += 2000;
      let h = +hh;
      if (ampm) {
        const pm = /^p/i.test(ampm);
        if (pm && h < 12) h += 12;
        if (!pm && h === 12) h = 0;
      }
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23) { if (cur) cur.lines.push(line); continue; }
      cur = { y, mo, d, h, mi: +mm, s: +(ss || 0), rest: lineRaw.replace(/[\u202f\u00a0]/g, ' ').slice(lineRaw.length - rest.length), lines: [] };
      raw.push(cur);
    }

    const messages = [];
    let systemCount = 0;
    for (const r of raw) {
      // rest = "Name: text" or a system notice
      let sender = null, text = r.rest;
      const restClean = r.rest.replace(/^[\u200e\u200f]+/, '');
      const idx = restClean.indexOf(': ');
      if (idx > 0 && idx < 60) {
        sender = restClean.slice(0, idx).replace(/[\u200e\u200f\u202a-\u202e]/g, '').replace(/^~\s*/, '').trim();
        text = restClean.slice(idx + 2);
      } else if (restClean.endsWith(':') && restClean.length < 60) {
        sender = restClean.slice(0, -1).trim(); text = '';
      }
      const full = [text, ...r.lines].join('\n');
      const date = new Date(r.y, r.mo - 1, r.d, r.h, r.mi, r.s);
      if (!sender) { systemCount++; continue; }
      let edited = false;
      let body = full;
      if (EDITED_RE.test(body)) { edited = true; body = body.replace(EDITED_RE, ''); }
      const cls = classify(body.replace(/[\u200e\u200f]/g, ''), body);
      if (cls.type === 'system') { systemCount++; continue; }
      messages.push({
        t: date.getTime(),
        y: r.y, mo: r.mo, d: r.d, h: r.h, mi: r.mi,
        dow: date.getDay(),
        day: r.y + '-' + String(r.mo).padStart(2, '0') + '-' + String(r.d).padStart(2, '0'),
        sender,
        text: cls.type === 'text' ? body.replace(/[\u200e\u200f]/g, '').trim() : '',
        type: cls.type,
        media: cls.media || null,
        edited,
      });
    }

    // stable sort by time (exports are ordered, but be safe)
    messages.sort((p, q) => p.t - q.t);

    // Drop "senders" that are really the group name posting system notices only
    const counts = new Map();
    for (const m of messages) counts.set(m.sender, (counts.get(m.sender) || 0) + 1);
    const participants = [...counts.entries()].sort((p, q) => q[1] - p[1]).map(e => e[0]);

    return {
      messages,
      participants,
      format: isIOS > raw.length / 2 ? 'iOS' : 'Android',
      dateOrder: order,
      systemCount,
    };
  }

  /** Guess a display name for the chat from the file name. */
  function chatNameFromFile(fileName, participants) {
    let n = (fileName || '').replace(/\.(txt|zip)$/i, '');
    n = n.replace(/^(WhatsApp Chat( with| mit| met| con)?|WhatsApp-Chat( mit)?|Chat de WhatsApp con)\s*[-–]?\s*/i, '').trim();
    if (!n || /^_?chat$/i.test(n)) {
      if (participants.length === 2) return participants.join(' & ');
      return participants.slice(0, 3).join(', ') + (participants.length > 3 ? ' & co' : '');
    }
    return n;
  }

  root.WParser = { parse, chatNameFromFile, detectDateOrder };
})(typeof window !== 'undefined' ? window : globalThis);
