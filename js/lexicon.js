/* Keyword lists (English + German, some Dutch/Spanish) used by the analysis. */
(function (root) {
  'use strict';

  const STOP = new Set((
    // English
    'a about above after again against all am an and any are aren as at be because been before being below between both but by can cant could did didnt do does doesnt doing dont down during each few for from further had has have having he her here hers herself him himself his how i if in into is isnt it its itself just me more most my myself no nor not now of off on once only or other our ours out over own same she should so some such than that thats the their theirs them then there these they this those through to too under until up very was we were what when where which while who whom why will with would you your yours yourself im ive ill id youre youve thats whats theres u ur r ya yeah yea yes ok okay oh ah also get got go going like know think really one well good just gonna wanna want see need now then still too even much lot back time make thing things today tomorrow yesterday tho though cause cuz bc rn tbh idk lol haha omg pls please thx thanks sure nah nope hey hi hello yep mhm hmm hm' +
    ' ' +
    // German
    'aber alle allem allen aller alles als also am an ander andere anderem anderen anderer anderes anders auch auf aus bei bin bis bist da damit dann das dass daß dein deine deinem deinen deiner dem den denn der des dich die dir doch dort du durch ein eine einem einen einer eines er es etwas euch euer eure für gegen gewesen hab habe haben hat hatte hätte hier hin hinter ich ihm ihn ihnen ihr ihre im in indem ins ist ja jede jedem jeden jeder jedes jetzt kann kannst kein keine können könnte machen man manche mein meine mich mir mit muss musst nach nicht nichts noch nun nur ob oder ohne schon sehr sein seine sich sie sind so solche soll sollte sondern sonst über um und uns unser unter viel vom von vor war waren warst was weg weil weiter welche wenn wer werde werden wie wieder will wir wird wirst wo wollen wollte würde würden zu zum zur zwar zwischen mal halt eh echt ganz gerade grad gut okay ok jo joa jaa nee ne nein naja achso ach oh hab gibt geht gehen gemacht heute morgen gestern einfach eigentlich bisschen wirklich vielleicht immer genau klar sicher denke weiß weiss glaube schon sowas irgendwie dich dir euch selbst dabei davon darauf daran dazu hmm hm haha' +
    ' ' +
    // Dutch / Spanish basics
    'de het een en van ik je jij het niet dat die is op te zijn met voor maar wat als er ook nog wel dan al kan heb ben was naar hoe zo ja nee el la los las un una y o que de en es por para con no se lo le mi tu su al del'
  ).split(/\s+/));

  const LAUGH_RE = /(?<![\p{L}])(a?h[ae]h[aeh]*|hah[ah]*|he(?:he)+h?|hi(?:hi)+|lo+l+|lmf?ao+|rofl|x+d+|ja(?:ja)+|jsjs+|kek|hahah)(?![\p{L}])/giu;
  const LAUGH_EMOJI_RE = /(😂|🤣|💀|😹|😆|😅|☠️)/gu;

  function laughStyle(token) {
    const t = token.toLowerCase();
    if (/^x+d+$/.test(t)) return 'xD';
    if (/^lo+l+$/.test(t)) return 'lol';
    if (/^lmf?ao/.test(t) || t === 'rofl') return 'lmao';
    if (/^he/.test(t)) return 'hehe';
    if (/^hi/.test(t)) return 'hihi';
    if (/^ja/.test(t) || /^jsjs/.test(t)) return 'jaja';
    if (t === 'kek') return 'kek';
    return 'haha';
  }

  const LOVE_RE = /\b(love (you|u|ya)|luv (you|u)|ily|i love|ich lieb(e)? dich|hab dich (so )?lieb|hdl|hdgdl|ilysm|miss (you|u|ya)|vermiss(e)? dich|ik hou van je|te quiero|te amo|xoxo|kiss(es)?|küsschen|kuss)\b/gi;
  const HEART_RE = /(❤️|❤|🧡|💛|💚|💙|💜|🖤|🤍|🤎|💕|💞|💓|💗|💖|💘|💝|😍|🥰|😘|😻|🫶)/gu;

  const SORRY_RE = /\b(sorr+y+|sor+ry+|sry|soz|my bad|apologi[sz]e|entschuldig\w*|tut mir (so )?leid|sorri|perdón|lo siento|excuse me)\b/gi;
  const THANKS_RE = /\b(thanks?|thank (you|u)|thx|ty|tysm|danke(schön| sehr)?|dankeschön|merci|vielen dank|dank je( wel)?|gracias|cheers)\b/gi;

  const GM_RE = /\b(good ?morning|gm|morning|guten morgen|moin+|morgää+|goedemorgen|buenos d[ií]as|mornin)\b/i;
  const GN_RE = /\b(good ?night|gn8?|g8|nighty?( night)?|nite|gute nacht|guts nächtle|n8|schlaf (gut|schön)|sleep (well|tight)|sweet dreams|süße träume|welterusten|slaap lekker|buenas noches)\b/i;

  const PLAN_RE = /\b(we should|let'?s|we (gotta|need to|have to)|wir (sollten|müssen) mal|lass(t)? uns|sollen wir|wollen wir|we moeten|laten we|deberíamos|vamos a)\b/gi;
  const LATE_RE = /\b(omw|on my way|running late|be there in|almost there|bin (gleich|unterwegs|auf dem weg|fast da|spät dran)|komme (etwas |ein bisschen )?später|verspät\w*|5 ?min|fünf minuten|sorry late|ik kom eraan|llego tarde)\b/gi;

  // Topics: name, emoji, regex on lowercased text
  const TOPICS = [
    ['Food', '🍕', /\b(food|eat(ing)?|hungry|pizza|burger|sushi|pasta|dinner|lunch|breakfast|brunch|snack|cook(ing)?|kebab|döner|doner|essen|hunger|kochen|frühstück|mittag(essen)?|abendessen|lecker|yummy|delicious|restaurant|mcdonalds|mcd|takeaway|lieferando|ramen|tacos?|fries|pommes|cake|kuchen|chocolate|schokolade|eis|ice ?cream)\b/i],
    ['Party', '🍻', /\b(party|parties|drinks?|drunk|beer|bier|wine|wein|vodka|shots?|club|clubbing|feiern|saufen|besoffen|betrunken|kater|hangover|festival|rave|bar|kneipe|cocktails?|prost|cheers|aperol)\b/i],
    ['Sleep', '😴', /\b(sleep(ing|y)?|tired|nap|bed|exhausted|schlafen|müde|bett|pennen|penn|ins bett|aufstehen|wake up|woke up|insomnia|schlaf)\b/i],
    ['Work & Uni', '📚', /\b(work(ing)?|job|boss|office|meeting|deadline|exam|exams|uni|university|lecture|homework|assignment|study(ing)?|school|arbeit|arbeiten|chef|büro|klausur|prüfung|vorlesung|hausarbeit|lernen|schule|praktikum|bachelor|master|thesis|seminar|schicht)\b/i],
    ['Money', '💸', /\b(money|cash|pay|paid|paypal|broke|expensive|cheap|price|euro|euros|dollars?|rent|geld|bezahlen|zahlen|teuer|billig|pleite|miete|überweis\w*|kosten|budget|sale|rabatt)\b/i],
    ['Travel', '✈️', /\b(travel|trip|flight|fly|airport|vacation|holiday|hotel|airbnb|beach|train|bahn|db|urlaub|reise|flug|flughafen|zug|strand|ferien|roadtrip|passport|koffer)\b/i],
    ['Sports', '⚽', /\b(gym|workout|training|run(ning)?|football|soccer|fußball|fussball|basketball|tennis|fitness|joggen|laufen|sport|match|spiel|bundesliga|champions league|yoga|climbing|bouldern|schwimmen|swim(ming)?)\b/i],
    ['Gaming', '🎮', /\b(game|gaming|zocken|play(ing)?|ps5|playstation|xbox|switch|steam|discord|minecraft|fortnite|valorant|league|lol game|fifa|ranked|lobby|controller)\b/i],
    ['Screens', '🍿', /\b(netflix|movie|film|series|serie|episode|folge|staffel|season|watch(ing)?|anime|youtube|tiktok|reel|kino|cinema|disney|prime video|spotify|podcast|song|album|konzert|concert)\b/i],
    ['Drama', '🫖', /\b(drama|tea|gossip|tratsch|lästern|crush|ex|date|dating|tinder|hinge|bumble|single|beziehung|relationship|boyfriend|girlfriend|freund(in)?|situationship|cheating|break ?up|schluss gemacht)\b/i],
    ['Weather', '🌦️', /\b(weather|rain(ing)?|snow(ing)?|sunny|hot|cold|wetter|regen|schnee|sonne|heiß|kalt|warm|gewitter|storm|sturm)\b/i],
  ];

  // Tiny sentiment lexicon (stems, matched at word start)
  const POS = ('love lov amazing awesome great good nice cool happy glad yay yess perfect beautiful best wonderful fantastic excited fun funny cute sweet thank proud brilliant lovely enjoy win congrats congratulations gratul glückwunsch super toll schön geil cool krass mega lieb freu glücklich spaß spass perfekt wunderbar hammer nice danke stolz lustig süß suess gerne gern yeah woo wow fein klasse bombe genial excellent mooi leuk fijn').split(' ');
  const NEG = ('hate sad bad awful terrible worst angry annoy upset cry crying sick tired stress stressed ugh fuck shit damn hell boring bored lonely hurt pain sorry problem wrong fail failed broke scared afraid worried anxious disgust hass traurig schlecht scheiße scheisse kacke mist nervig nerv wütend sauer müde krank stress angst sorge langweil blöd bloed doof dumm schrecklich furchtbar schade leider weinen heul tot kotz ätzend aetzend verdammt verpiss').split(' ');
  const POS_EMOJI = /(😀|😃|😄|😁|😊|🙂|😍|🥰|😘|❤️|❤|💕|💖|🎉|🥳|👍|🙌|✨|🔥|💯|😎|🤩|😇|🫶|💪)/gu;
  const NEG_EMOJI = /(😢|😭|😞|😔|😟|😡|🤬|😠|💔|😩|😫|😤|🙄|😒|😣|😖|🤮|😰|😥)/gu;

  // JS \b is ASCII-only (breaks on ü, ß, ...). Rewrite to a Unicode-aware boundary.
  const UB = '(?:(?<![\\p{L}\\p{N}])(?=[\\p{L}\\p{N}])|(?<=[\\p{L}\\p{N}])(?![\\p{L}\\p{N}]))';
  function ub(re) {
    const flags = re.flags.includes('u') ? re.flags : re.flags + 'u';
    return new RegExp(re.source.replace(/\\b/g, UB), flags);
  }
  const LOVE_RE_U = ub(LOVE_RE), SORRY_RE_U = ub(SORRY_RE), THANKS_RE_U = ub(THANKS_RE), GM_RE_U = ub(GM_RE),
    GN_RE_U = ub(GN_RE), PLAN_RE_U = ub(PLAN_RE), LATE_RE_U = ub(LATE_RE);
  for (const t of TOPICS) t[2] = ub(t[2]);

  root.WLex = {
    STOP, LAUGH_RE, LAUGH_EMOJI_RE, laughStyle, LOVE_RE: LOVE_RE_U, HEART_RE, SORRY_RE: SORRY_RE_U, THANKS_RE: THANKS_RE_U,
    GM_RE: GM_RE_U, GN_RE: GN_RE_U, PLAN_RE: PLAN_RE_U, LATE_RE: LATE_RE_U, TOPICS, POS, NEG, POS_EMOJI, NEG_EMOJI,
  };
})(typeof window !== 'undefined' ? window : globalThis);
