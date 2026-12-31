'use strict';
/* Was tönt da? Schwiizer Soundquiz – App, Stufe 7: Buzzer mit mehreren Handys */

const $ = (auswahl, in_ = document) => in_.querySelector(auswahl);
const $$ = (auswahl, in_ = document) => [...in_.querySelectorAll(auswahl)];
const app = $('#app');
const STAND = 3; // so viel muss das Google-Skript können
const MENGEN = [5, 10, 15, 20, 30, 0]; // 0 = alle
const FRAGEN = 10, PUNKTE = 100, MAX_SEKUNDEN = 30;
const ALTER = [6, 8, 10, 12, 14, 16, 18];
const STUFEN = ['eifach', 'mittel', 'schwierig'];
const JAHRZEHNTE = ['70er', '80er', '90er', '2000er', 'heute'];
const zeitText = z => z === 'heute' ? 'hüt' : z;
const alterText = a => a >= 18 ? 'Erwachseni' : `ab ${a} Jahr`;
const sicher = t => String(t ?? '').replace(/[&<>"']/g, z => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[z]);

/* ===== Gedächtnis auf dem Gerät ===== */
const merke = {
  hole(name, sonst) { try { return JSON.parse(localStorage.getItem('wtd.' + name)) ?? sonst; } catch { return sonst; } },
  setze(name, wert) { try { localStorage.setItem('wtd.' + name, JSON.stringify(wert)); } catch { /* voll oder gesperrt */ } }
};
let ich = merke.hole('ich', null);      // { ausweis, name, admin }
let toene = merke.hole('toene', []);    // Liste vom Server, ohne Audiodaten
let favoriten = new Set(merke.hole('favoriten', []));

/* ===== Server ===== */
const MELDUNGEN = { // das Google-Skript antwortet auf Hochdeutsch
  'Bitte melde dich neu an.': 'Bitte mäld di neu aa.',
  'Dafür fehlt dir die Berechtigung.': 'Das dörfsch du nöd.',
  'Auf dem Server ist ein Fehler aufgetreten.': 'Uf em Server isch en Fähler passiert.',
  'Das Passwort braucht mindestens 8 Zeichen.': 'S Passwort bruucht mindeschtens 8 Zeichä.',
  'Das bisherige Passwort stimmt nicht.': 'S bisherige Passwort stimmt nöd.',
  'Der Name fehlt.': 'De Name fählt.',
  'Der Ton ist zu gross.': 'De Ton isch z’gross.',
  'Die Kategorie fehlt.': 'D Kategorie fählt.',
  'Die Lösung fehlt.': 'D Lösig fählt.',
  'Diesen Namen gibt es schon.': 'De Name gits scho.',
  'Dieses Geräusch gibt es nicht mehr.': 'Das Grüüsch gits nümä.',
  'Dieses Login gibt es nicht.': 'Das Login gits nöd.',
  'Gerade ist viel los. Bitte nochmals versuchen.': 'Grad isch viel los. Bitte probiers nomal.',
  'Name oder Passwort stimmt nicht.': 'Name oder Passwort stimmt nöd.',
  'Zu diesem Geräusch gibt es noch keinen Ton.': 'Zu dem Grüüsch gits no kein Ton.',
  'Dieses Spiel gibt es nicht. Stimmt der Code?': 'Das Spiel gits nöd. Stimmt de Code?',
  'Dieses Spiel läuft schon.': 'Das Spiel lauft scho.',
  'Dieses Spiel ist schon voll.': 'Das Spiel isch scho voll.',
  'Du bist in diesem Spiel nicht dabei.': 'Du bisch i dem Spiel nöd debie.',
  'Es braucht mindestens zwei Handys.': 'Es bruucht mindeschtens zwei Handys.',
  'Zu spät, die Frage ist schon aufgelöst.': 'Z’spaat, d Frag isch scho uufglöst.',
  'Zu viele Fehlversuche. Bitte in 15 Minuten nochmals versuchen.': 'Z’viel Fählversüech. Bitte probiers i 15 Minutä nomal.'
};
let netzDa = navigator.onLine; // auch falsch, wenn zwar Empfang da ist, aber nichts ankommt
async function server(was, daten = {}) {
  let antwort;
  const abbruch = new AbortController(), uhr = setTimeout(() => abbruch.abort(), 60000);
  try {
    const r = await fetch(SERVER, { method: 'POST', body: JSON.stringify({ ...daten, was, ausweis: ich?.ausweis }), signal: abbruch.signal });
    antwort = await r.json();
    netzDa = true;
  } catch {
    const e = new Error(navigator.onLine ? 'De Server git kei Antwort. Bitte probiers nomal.' : 'Du bisch grad offline.');
    e.netz = true;
    netzDa = false;
    throw e;
  } finally { clearTimeout(uhr); }
  if (antwort.ok) return antwort;
  if (antwort.abgemeldet && ich) abmelden();
  throw new Error(MELDUNGEN[antwort.meldung] || antwort.meldung || 'Öppis hät nöd klappät.');
}
async function listeHolen() {
  if (ich.stand >= STAND) await nachreichen();
  const r = await server('liste');
  toene = r.toene;
  merke.setze('toene', toene);
  ich = { ...ich, name: r.name, admin: r.admin, stand: r.stand || 1 };
  merke.setze('ich', ich);
  if (r.favoriten && !offen().some(o => o.login === ich.name)) {
    favoriten = new Set(r.favoriten);
    merke.setze('favoriten', r.favoriten);
  }
  nachreichen();
}

/* Ergebnisse und Favoriten warten auf dem Gerät, bis der Server sie bestätigt hat. */
const offen = () => merke.hole('offen', []);
function melde(was, daten) {
  merke.setze('offen', [...offen(), { nr: crypto.randomUUID(), login: ich.name, was, daten }]);
  return nachreichen();
}
let reicht = null;
function nachreichen() {
  return reicht ||= (async () => {
    while (ich?.stand >= STAND) {
      const o = offen().find(x => x.login === ich.name);
      if (!o) break;
      try { await server(o.was, o.daten); }
      catch (e) {
        if (e.netz || !ich) break;
        o.versuche = (o.versuche || 0) + 1; // nach fünf Ablehnungen gibt die App auf
        if (o.versuche < 5) { merke.setze('offen', offen().map(x => x.nr === o.nr ? o : x)); break; }
      }
      merke.setze('offen', offen().filter(x => x.nr !== o.nr));
    }
  })().finally(() => { reicht = null; });
}
addEventListener('online', () => { netzDa = true; if (ich) nachreichen(); });
function abmelden() {
  if (live) beendeLive(live);
  ich = null; toene = []; favoriten = new Set(); aufGeraet.clear();
  merke.setze('favoriten', []);
  merke.setze('ich', null); merke.setze('toene', []);
  if (window.caches) caches.delete('wtd-toene');
  zeigeLogin();
}

/* Töne auf dem Gerät */
const tonAdresse = t => new URL(`ton/${t.id}/${t.ton}`, location.href).href;
const tonVorrat = () => window.caches ? caches.open('wtd-toene').catch(() => null) : null;
const aufGeraet = new Set(); // Adressen der gespeicherten Töne
async function vorratLesen() {
  const vorrat = await tonVorrat();
  aufGeraet.clear();
  for (const k of await vorrat?.keys() || []) aufGeraet.add(k.url);
}
/** Belegter Speicher in Bytes. */
async function belegt() {
  const vorrat = await tonVorrat();
  const groessen = await Promise.all([...aufGeraet].map(async a => (await (await vorrat?.match(a))?.blob())?.size || 0));
  return groessen.reduce((a, b) => a + b, 0);
}
/** Lädt einen Ton und behält ihn auf dem Gerät. */
async function tonHolen(t) {
  const adresse = tonAdresse(t), vorrat = await tonVorrat();
  const da = await vorrat?.match(adresse);
  if (da) return da.blob();
  const { daten } = await server('ton', { id: t.id });
  const blob = new Blob([Uint8Array.from(atob(daten), z => z.charCodeAt(0))], { type: 'audio/mpeg' });
  await vorrat?.put(adresse, new Response(blob)).then(() => aufGeraet.add(adresse)).catch(() => {});
  return blob;
}

/* ===== Bausteine ===== */
const SYMBOL = {
  zurueck: '<path d="M15 5l-7 7 7 7"/>',
  konto: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7"/>',
  spiel: '<path d="M8 5v14l11-7z" fill="currentColor"/>',
  stern: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.200-.9z"/>',
  stopp: '<path d="M7 7h10v10H7z" fill="currentColor"/>'
};
const symbol = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SYMBOL[name]}</svg>`;
const HOEHEN = [20, 38, 24, 52, 35, 75, 45, 88, 58, 36]; // von innen nach aussen
const balken = seite => (seite ? HOEHEN : [...HOEHEN].reverse()).map((h, i) => `<i style="--h:${h};--n:${i}"></i>`).join('');
/** Tonwelle, deren weisse Mitte ein Schweizerkreuz bildet. */
const welle = () => `<div class="welle" aria-hidden="true">${balken(0)}<span class="kreuz">${'<b></b>'.repeat(9)}</span>${balken(1)}</div>`;
/* Scherenschnitt für die Startseite */
const tanne=(x,y,s)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M0-40L6-29 3.500-30 10-19 6-20.500 14-8 8.500-10 17 2 2 0 2 7-2 7-2 0-17 2-8.500-10-14-8-6-20.500-10-19-3.500-30-6-29Z"/>`;
const kuh=(x,y,s,blumen)=>`<g transform="translate(${x} ${y}) scale(${s})"><path d="M3 7C5 5 8 6 11 6.200L22 5.800C25 5.500 27 3.500 29.500 2.300L30 .2C29-.8 28.600-2.500 29.400-4 29.800-2.400 30.600-1.200 32-.6L34-.5C35.300-1.200 36-2.500 36.200-4 37.300-2.300 36.800-.5 35.600.6L38.500 5.200C39 6.500 38 7.600 36.600 7.500L33.300 6.900C32.300 9 31.300 11.500 29.500 13.200L29 24H26.300L25.600 15.800C22 16.500 17 16.600 13 15.600L12 16.600 12.300 24H9.600L8.600 16.500 6.800 14 6.600 24H4L3.600 13C3 11 2.900 9.500 2.900 8.500 2 11 2.200 15 1 18 0 15 .8 9 3 7Z"/><path d="M12 15.500c1 2.500 4 2.500 5 .5zM27 24 26.500 15h-2L24.600 24z"/><path d="M29.300 11.500h5l1.200 5.500h-7.400z" fill="#fff"/><circle cx="31.800" cy="17.800" r="1.200" fill="#fff"/>${blumen?'<path d="M29-3c0-3 7-4 8-.5-2-1.500-5-1.500-8 .5z" fill="#fff"/><circle cx="31" cy="-5" r="1.700" fill="#fff"/><circle cx="34.500" cy="-5.500" r="2" fill="#fff"/>':''}</g>`;
const senn=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><circle cx="8" cy="-3" r="3"/><path d="M4.800-4.200C5-8 11-8 11.200-4.200z"/><path d="M5 .5h6.500l1 10.500-1 .5 1.500 12.500h-3L8.300 14 6 24H3l1.500-12.500z"/><path d="M11 2l6 5-1 1.400-6-4z"/><path d="M16.500-1.500l1.300.2-1.300 25.300h-1.300z"/></g>`;
const chalet=(x,y,s)=>`<g transform="translate(${x} ${y}) scale(${s})"><path fill-rule="evenodd" d="M-4 0 24-15 52 0 50 3 46 1.200V22H2V1.200L-2 3ZM8 6v6h6V6zM18 6v6h6V6zM34 6v6h6V6zM26.500 22v-8h6v8zM24-8.800c-1.700-2-4.200.3 0 3.400 4.200-3.100 1.700-5.400 0-3.400z"/><path d="M36-9v-7h5v9.700z"/></g>`;
const SZENE = `<svg class="szene" viewBox="0 0 390 170" aria-hidden="true">
<path fill="#1f3139" d="M0 120 34 78 52 92 92 34 112 58 124 48 160 96 196 62 214 74 262 14 292 52 304 44 346 92 362 80 390 108V170H0z"/>
<path fill="#e9eff1" opacity=".9" d="M92 34 112 58 105 57 101 66 94 55 87 64 83 57 76 57zM262 14 284 42 277 41 271 52 263 38 254 49 250 40 241 40z"/>
<path fill="#294049" d="M0 138C40 112 80 118 120 128S200 104 250 108 340 128 390 104V170H0z"/>
<g fill="#d93a42"><path d="M0 146C50 134 90 146 150 143S260 128 320 134 370 142 390 138V170H0z"/>
${tanne(16,140,.9)}${tanne(38,137,1.150)}${tanne(60,138,.75)}${tanne(362,136,1.200)}${tanne(382,138,.85)}${tanne(340,134,.7)}
${chalet(270,111,1)}
${kuh(82,121,.95)}${kuh(126,119.500,.95)}${kuh(170,117.500,1,1)}${senn(218,113,.95)}</g></svg>`;
const leiste = (titel, links = '', rechts = '') => `<header class="leiste">${links || '<span></span>'}<span>${sicher(titel)}</span>${rechts || '<span></span>'}</header>`;
const zurueckKnopf = (text = 'Zrugg') => `<button class="symbol" data-tu="zurueck" aria-label="${text}">${symbol('zurueck')}</button>`;
const zeit = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const mische = liste => {
  const l = [...liste];
  for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
  return l;
};

let hinweisUhr;
function hinweis(text) {
  $('#hinweis').textContent = text;
  clearTimeout(hinweisUhr);
  hinweisUhr = setTimeout(() => { $('#hinweis').textContent = ''; }, 3000);
}

/** Baut eine Ansicht auf. «tu» ordnet den Knöpfen mit data-tu ihre Funktion zu. */
let ansicht = 0;
let weiterspielen = false; // Ton beim Wechsel der Ansicht nicht anhalten
function zeige(html, tu = {}) {
  ansicht++;
  if (!weiterspielen) stoppe();
  vorschauStopp();
  app.innerHTML = html;
  scrollTo(0, 0);
  app.onclick = e => {
    const knopf = e.target.closest('[data-tu]');
    if (knopf && !knopf.disabled) tu[knopf.dataset.tu]?.(knopf);
  };
}
/** Sperrt einen Knopf, solange etwas läuft, und zeigt Fehler an. */
async function arbeite(knopf, text, arbeit) {
  const vorher = knopf.textContent;
  knopf.disabled = true; knopf.textContent = text;
  try { return await arbeit(); }
  catch (e) { hinweis(e.message); }
  finally { knopf.disabled = false; knopf.textContent = vorher; }
}

/* ===== Abspielen ===== */
const spieler = new Audio();
let blobUrl = '';
function lege(blob) {
  stoppe();
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  spieler.src = blobUrl = URL.createObjectURL(blob);
}
function stoppe() { spieler.pause(); }
let hoechstens = 0; // Sekunden, 0 = ganzes Geräusch
let endeUhr;
spieler.addEventListener('playing', () => { clearTimeout(endeUhr); if (hoechstens) endeUhr = setTimeout(stoppe, hoechstens * 1000); });
spieler.addEventListener('pause', () => clearTimeout(endeUhr));
function umschalten(sekunden = 0) {
  if (!spieler.paused) return stoppe();
  hoechstens = sekunden || 0;
  spieler.currentTime = 0;
  spieler.play().catch(e => { if (e.name !== 'AbortError') hinweis(e.name === 'NotAllowedError' ? 'Bitte nomal aatippä.' : 'De Ton lat sich nöd abspielä.'); });
}
for (const was of ['play', 'pause', 'ended']) spieler.addEventListener(was, () => {
  const laeuft = !spieler.paused && !spieler.ended;
  app.classList.toggle('spielt', laeuft);
  const knopf = $('.abspielen');
  if (knopf) { knopf.innerHTML = symbol(laeuft ? 'stopp' : 'spiel'); knopf.setAttribute('aria-label', laeuft ? 'Stoppe' : 'Grüüsch abspielä'); }
});

/* ===== Login ===== */
function zeigeLogin() {
  zeige(`${welle()}<h1>Was tönt da?</h1><p class="motto">Schwiizer Soundquiz</p>
    <form class="karte">
      <h2>Aamäldä</h2>
      <label>Name<input name="name" autocomplete="username" autocapitalize="words" required></label>
      <label>Passwort<input name="passwort" type="password" autocomplete="current-password" required></label>
      <button class="knopf">Aamäldä</button>
    </form>`);
  $('form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    arbeite($('.knopf', f), 'Än Momänt …', async () => {
      const r = await server('anmelden', { name: f.name.value, passwort: f.passwort.value });
      ich = { ausweis: r.ausweis, name: r.name, admin: r.admin };
      merke.setze('ich', ich);
      await listeHolen();
      zeigeStart();
    });
  };
}

/* ===== Spielmodi ===== */
// art: wahl = vier Antworten, offen = Lösung aufdecken. gruppe: solo, duell, runde, teams, party
// Mit «versteckt: true» fehlt ein Modus auf der Startseite. Zum Einblenden diesen Eintrag löschen.
const VERGANGEN = ['70er', '80er', '90er', '2000er'];
const MODI = [
  { id: 'duell', name: 'Duell', text: 'Wer kännts zerscht?', art: 'wahl', gruppe: 'duell' },
  { id: 'runde', name: 'Losä und wietergäh', text: 'Eis Handy: Wer richtig ratet, stellt di nächschti Frag', art: 'offen', gruppe: 'runde', waehltAnzahl: true },
  { id: 'nostalgie', name: 'Nostalgierundi', text: 'Weisch no?', art: 'wahl', gruppe: 'solo', nur: t => VERGANGEN.includes(t.jahrzehnt) },
  { id: 'klassisch', name: 'Ällei spielä', text: 'Eis Grüüsch, vier Antwortä', art: 'wahl', gruppe: 'solo' },
  { id: 'frei', name: 'Freis Ratä', text: 'Losä, ratä, uufdeckä', art: 'offen', gruppe: 'solo', versteckt: true },
  { id: 'blitz', name: 'Blitzrundi', text: '10 Grüüsch, je 10 Sekundä', art: 'wahl', gruppe: 'solo', zeit: 10, versteckt: true },
  { id: 'team', name: 'Teamduell', text: '2 bis 6 Teams im Wächsel', art: 'wahl', gruppe: 'teams', versteckt: true },
  { id: 'experte', name: 'Expertemodus', text: 'Nu 3 Sekundä losä', art: 'wahl', gruppe: 'solo', kurz: 3, versteckt: true },
  { id: 'schwiiz', name: 'Schwiizer Rundi', text: 'Nu typisch Schwiiz', art: 'wahl', gruppe: 'solo', nur: t => t.schweiz, versteckt: true },
  { id: 'querbeet', name: 'Querbeet', text: 'Vo allem echli', art: 'wahl', gruppe: 'solo', alles: true, versteckt: true },
  { id: 'party', name: 'Alli zäme', text: 'Mitenand ratä, ohni Vorgabä', art: 'offen', gruppe: 'party', versteckt: true }
];
// In die Rangliste kommen Modi, in denen eine Person allein aus vier Antworten wählt.
const zaehlt = m => m.gruppe === 'solo' && m.art === 'wahl';
const GRUPPEN = {
  duell: { titel: 'Wer spielt?', wort: 'Spieler', von: 2, bis: 2 },
  runde: { titel: 'Wer spielt?', wort: 'Spieler', von: 2, bis: 6, hinweis: 'Di erscht Person fangt aa und hät s’Handy i dä Hand.' },
  teams: { titel: 'Weli Teams?', wort: 'Team', von: 2, bis: 6 },
  party: { titel: 'Wer ratet mit?', wort: 'Spieler', von: 2, bis: 8 }
};
const mitTon = () => toene.filter(t => t.ton);
/** Ohne Internet nur, was auf dem Gerät liegt. */
const spielbar = () => netzDa && navigator.onLine ? mitTon() : mitTon().filter(t => aufGeraet.has(tonAdresse(t)));
const kategorien = (liste = toene) => [...new Set(liste.map(t => t.kategorie))];

function zeigeStart() {
  const da = spielbar();
  zeige(`${leiste('Schwiizer Soundquiz', '', `<button class="symbol" data-tu="konto" aria-label="Konto">${symbol('konto')}</button>`)}
    ${welle()}<h1 class="gross">Was tönt da?</h1><p class="motto">Tina &amp; Stef's Party-App</p>
    ${SZENE}
    ${da.length ? `<div class="modi"><button class="modus breit" data-tu="live"><b>${HANDYS.name}</b><span class="leise">${HANDYS.text}</span></button>${MODI.filter(m => !m.versteckt).map(m => `<button class="modus" data-tu="modus" data-id="${m.id}"><b>${m.name}</b><span class="leise">${m.text}</span></button>`).join('')}</div>`
    : `<div class="karte"><h2>No kei Tön</h2><p class="leise">${!netzDa || !navigator.onLine ? 'Du bisch offline, und uf dem Grät sind no kei Tön gspeicherät.' : ich.admin ? 'Lad dis erschtä Grüüsch ufä, dänn chas losgah.' : 'Sobald Grüüsch da sind, chasch spielä.'}</p></div>`}
    <div class="wer" style="margin:0 0 14px"><button class="knopf still" data-tu="rang">Ranglischtä</button><button class="knopf still" data-tu="favoriten">Favoritä</button></div>
    ${ich.admin ? '<button class="knopf still" data-tu="verwalten">Grüüsch verwaltä</button>' : ''}`,
  { konto: zeigeKonto, live: zeigeLive, rang: zeigeRangliste, favoriten: zeigeFavoriten, verwalten: () => zeigeVerwaltung(), modus: k => zeigeAuswahl(MODI.find(m => m.id === k.dataset.id)) });
}

/* ===== Auswahl vor dem Spiel ===== */
function zeigeAuswahl(modus) {
  const wahl = { alter: 18, ohne: [], ohneStufe: [], zeiten: [], ...merke.hole('wahl', {}) };
  const da = spielbar().filter(modus.nur || (() => true));
  const gruppe = GRUPPEN[modus.gruppe];
  const gemerkt = merke.hole('namen.' + modus.gruppe, []);
  const zeiten = modus.id === 'nostalgie' ? VERGANGEN : JAHRZEHNTE;
  const ohne = new Set(wahl.ohne), ohneStufe = new Set(wahl.ohneStufe), nurZeiten = new Set(wahl.zeiten);

  zeige(`${leiste(modus.name, zurueckKnopf())}
    <form>
      <p class="mitte leise">${modus.text}</p>
      ${gruppe ? `<fieldset class="karte"><h2>${gruppe.titel}</h2>
        ${gruppe.bis > gruppe.von ? `<label>Aazahl<select name="anzahl">${Array.from({ length: gruppe.bis - gruppe.von + 1 }, (_, i) => i + gruppe.von).map(n => `<option ${n === gemerkt.length ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
        <div id="namen"></div>${gruppe.hinweis ? `<p class="leise">${gruppe.hinweis}</p>` : ''}</fieldset>` : ''}
      ${zaehlt(modus) || modus.gruppe === 'live' ? `<div class="karte"><label>${modus.gruppe === 'live' ? 'Din Name' : 'Wer spielt? <span class="leise">(für d Ranglischtä)</span>'}<input name="spieler" maxlength="20" autocomplete="off" value="${sicher(merke.hole('spieler', ich.name))}"></label></div>` : ''}
      <div class="karte">
        <label>Alter<select name="alter">${ALTER.map(a => `<option value="${a}" ${a === wahl.alter ? 'selected' : ''}>${a >= 18 ? 'Erwachseni' : `Alli ${alterText(a)}`}</option>`).join('')}</select></label>
        <fieldset><legend>Schwierigkeit</legend><div class="chips" id="stufen">${STUFEN.map((s, i) => `<label class="chip"><input type="checkbox" value="${i + 1}" ${ohneStufe.has(i + 1) ? '' : 'checked'}>${s}</label>`).join('')}</div></fieldset>
        <fieldset><legend>Generation <span class="leise">(nüt gwählt = alli)</span></legend><div class="chips" id="zeiten">${zeiten.map(z => `<label class="chip"><input type="checkbox" value="${z}" ${nurZeiten.has(z) ? 'checked' : ''}>${zeitText(z)}</label>`).join('')}</div></fieldset>
        ${favoriten.size ? `<label class="haken"><input type="checkbox" name="nurFavoriten">Nu mini Favoritä</label>` : ''}
      </div>
      ${modus.alles ? '' : '<fieldset class="karte"><div class="reihe"><h2>Kategorie</h2><button type="button" class="knopf still klein" data-tu="alle"></button></div><div id="kategorien"></div></fieldset>'}
      ${modus.waehltAnzahl ? `<div class="karte"><label>Wie viel Grüüsch?<select name="menge">${MENGEN.map(n => `<option value="${n}" ${n === merke.hole('menge', FRAGEN) ? 'selected' : ''}>${n || 'Alli'}</option>`).join('')}</select></label></div>` : ''}
      <button class="knopf" data-start></button>
    </form>`, {
    zurueck: modus.gruppe === 'live' ? zeigeLive : zeigeStart,
    alle: () => { const k = kategorien(da); k.some(x => ohne.has(x)) ? k.forEach(x => ohne.delete(x)) : k.forEach(x => ohne.add(x)); male(); }
  });

  const f = $('form');
  const gewaehlt = () => zeiten.filter(z => nurZeiten.has(z));
  const vorKategorie = () => {
    const z = gewaehlt();
    return da.filter(t => t.alter <= Number(f.alter.value) && !ohneStufe.has(t.stufe) && (!z.length || z.includes(t.jahrzehnt)) && (!f.nurFavoriten?.checked || favoriten.has(t.id)));
  };
  const passend = () => vorKategorie().filter(t => modus.alles || !ohne.has(t.kategorie));
  const namenZahl = () => gruppe ? Number(f.anzahl?.value || gruppe.von) : 1;
  /** Beim Teamduell bekommen alle Teams gleich viele Fragen. */
  const fragenZahl = () => {
    const n = passend().length;
    if (f.menge) return Math.min(Number(f.menge.value) || n, n);
    if (modus.gruppe !== 'teams') return Math.min(FRAGEN, n);
    const teams = namenZahl(), runden = Math.min(Math.ceil(FRAGEN / teams), Math.floor(n / teams));
    return runden * teams;
  };
  const zaehle = () => {
    const n = fragenZahl(), knopf = $('[data-start]');
    knopf.disabled = !n;
    knopf.textContent = n ? `Spiel startä (${n} ${n === 1 ? 'Frag' : 'Fragä'})`.replace('Spiel startä', modus.gruppe === 'live' ? 'Spiel eröffnä' : 'Spiel startä') : passend().length ? 'Z’wenig Grüüsch für so viel Teams' : 'Kei passendi Grüüsch';
  };
  const male = () => {
    if (!modus.alles) {
      const liste = vorKategorie(), alle = kategorien(da);
      $('#kategorien').innerHTML = alle.map(k => {
        const n = liste.filter(t => t.kategorie === k).length;
        return `<label class="kategorie ${n ? '' : 'leer'}"><input type="checkbox" value="${sicher(k)}" ${ohne.has(k) ? '' : 'checked'}><span>${sicher(k)}</span><span class="leise">${n}</span></label>`;
      }).join('') || '<p class="leise">Für dä Modus gits no kei Tön.</p>';
      const knopf = $('[data-tu=alle]');
      knopf.hidden = alle.length < 2;
      knopf.textContent = alle.some(k => ohne.has(k)) ? 'Alli' : 'Keini';
    }
    zaehle();
  };
  const namenLesen = () => $$('#namen input').map(x => x.value.trim());
  const maleNamen = () => {
    const bisher = $('#namen').children.length ? namenLesen() : gemerkt;
    $('#namen').innerHTML = Array.from({ length: namenZahl() }, (_, i) => `<input maxlength="20" autocomplete="off" aria-label="${gruppe.wort} ${i + 1}" placeholder="${gruppe.wort} ${i + 1}" value="${sicher(bisher[i] || '')}">`).join('');
    zaehle();
  };
  const umschalt = (menge, wert, an) => { an ? menge.add(wert) : menge.delete(wert); };
  f.alter.onchange = male;
  if (f.nurFavoriten) f.nurFavoriten.onchange = male;
  $('#stufen').onchange = e => { umschalt(ohneStufe, Number(e.target.value), !e.target.checked); male(); };
  $('#zeiten').onchange = e => { umschalt(nurZeiten, e.target.value, e.target.checked); male(); };
  if (!modus.alles) $('#kategorien').onchange = e => { umschalt(ohne, e.target.value, !e.target.checked); male(); };
  if (f.anzahl) f.anzahl.onchange = maleNamen;
  if (f.menge) f.menge.onchange = () => { merke.setze('menge', Number(f.menge.value)); zaehle(); };
  f.onsubmit = e => {
    e.preventDefault();
    let namen = null;
    if (gruppe) {
      const eingabe = namenLesen();
      merke.setze('namen.' + modus.gruppe, eingabe);
      namen = eingabe.map((n, i) => n || `${gruppe.wort} ${i + 1}`);
    }
    merke.setze('wahl', { alter: Number(f.alter.value), ohne: [...ohne], ohneStufe: [...ohneStufe], zeiten: [...nurZeiten] });
    const spieler = f.spieler ? f.spieler.value.trim() || ich.name.slice(0, 20) : '';
    if (spieler) merke.setze('spieler', spieler);
    const auswahl = { modus, spieler, liste: passend(), anzahl: fragenZahl(), alter: Number(f.alter.value), namen };
    if (modus.gruppe === 'live') arbeite($('[data-start]'), 'Än Momänt …', () => eroeffneLive(auswahl));
    else starteSpiel(auswahl);
  };
  if (gruppe) maleNamen();
  male();
}

/* ===== Spiel ===== */

/** Wählt zufällig. Geräusche, die auf diesem Gerät noch nicht dran waren, kommen zuerst. */
function ziehe(liste, anzahl) {
  const gehoert = new Set(merke.hole('gehoert', []));
  const neu = mische(liste.filter(t => !gehoert.has(t.id)));
  const alt = mische(liste.filter(t => gehoert.has(t.id)));
  if (neu.length <= anzahl) { // alle passenden waren dran: Zählung für diese Auswahl beginnt neu
    for (const t of liste) gehoert.delete(t.id);
    merke.setze('gehoert', [...gehoert]);
  }
  return mische([...neu, ...alt].slice(0, anzahl));
}

/** Drei falsche Antworten: zuerst die eigenen, dann dieselbe Kategorie, dann alle übrigen. */
function antwortenZu(t, alter) {
  const falsch = [];
  const nimm = name => {
    if (falsch.length < 3 && ![t.name, ...falsch].some(x => x.toLowerCase() === name.toLowerCase())) falsch.push(name);
  };
  mische(t.falsch).forEach(nimm);
  const passend = mische(toene.filter(x => x.alter <= alter));
  passend.filter(x => x.kategorie === t.kategorie).forEach(x => nimm(x.name));
  passend.forEach(x => nimm(x.name));
  mische(toene).forEach(x => nimm(x.name));
  return mische([t.name, ...falsch]);
}

function starteSpiel(auswahl) {
  const spiel = {
    ...auswahl,
    fragen: ziehe(auswahl.liste, auswahl.anzahl), nr: 0, geladen: new Map(),
    punkte: (auswahl.namen || ['']).map(() => 0) // solo hat genau einen Eintrag
  };
  if (spiel.modus.gruppe === 'runde') { spiel.fragt = 0; zeigeUebergabe(spiel); }
  else zeigeFrage(spiel);
}
function lade(spiel, t) {
  if (!spiel.geladen.has(t.id)) {
    const p = tonHolen(t);
    p.catch(() => spiel.geladen.delete(t.id));
    spiel.geladen.set(t.id, p);
  }
  return spiel.geladen.get(t.id);
}
const punkteText = spiel => spiel.namen
  ? `<div class="staende">${spiel.namen.map((n, i) => `<span class="marke ${spiel.modus.gruppe === 'teams' && i === spiel.nr % spiel.namen.length ? 'da' : ''}">${sicher(n)}: ${spiel.punkte[i]}</span>`).join('')}</div>` : '';

function zeigeFrage(spiel) {
  const { modus, namen } = spiel, t = spiel.fragen[spiel.nr], anzahl = spiel.fragen.length;
  const duell = modus.gruppe === 'duell', wahl = modus.art === 'wahl';
  const team = modus.gruppe === 'teams' ? spiel.nr % namen.length : 0;
  let wer = duell ? -1 : team, fertig = false, gehoert = false, uhr; // «wer» bekommt die Punkte

  zeige(`${leiste(modus.name, zurueckKnopf('Spiel beändä'))}${welle()}
    <div class="karte">
      <div class="reihe"><span>Frag ${spiel.nr + 1} vo ${anzahl}</span>${namen ? '' : `<span><span class="stern" aria-hidden="true">★</span> <span id="punkte">${spiel.punkte[0]}</span> Pünkt</span>`}</div>
      <div id="staende">${punkteText(spiel)}</div>
      <div class="fortschritt"><i style="width:${(spiel.nr + 1) / anzahl * 100}%"></i></div>
      ${modus.gruppe === 'teams' ? `<h2 class="mitte">${sicher(namen[team])} isch dra</h2>` : ''}
      <button class="abspielen" data-tu="spielen" aria-label="Grüüsch abspielä" disabled>${symbol('spiel')}</button>
      <p class="mitte leise" id="stand" aria-live="off">De Ton wird gladä …</p>
      ${modus.zeit ? '<div class="fortschritt zeit"><i style="width:100%"></i></div>' : ''}
      <button class="knopf still" data-tu="nochmals" hidden>Nomal ladä</button>
      <button class="knopf text" data-tu="ueberspringen" hidden>Frag überspringä</button>
      ${duell ? `<div class="buzzer">${namen.map((n, i) => `<button class="buzz b${i}" data-tu="buzz" data-wer="${i}" disabled>${sicher(n)}</button>`).join('')}</div>` : ''}
      <h2 class="mitte" id="frage">${duell ? 'Wärs kännt, druckt!' : 'Kännsch das Grüüsch?'}</h2>
      ${wahl ? `<div class="antworten" ${duell ? 'hidden' : ''}>${antwortenZu(t, spiel.alter).map((a, i) => `<button class="antwort" data-tu="antwort" disabled><b>${'ABCD'[i]}</b><span>${sicher(a)}</span><span></span></button>`).join('')}</div>` : ''}
      ${wahl && !duell ? '' : `<button class="knopf still" data-tu="aufdecken" disabled>${duell ? 'Niemer weisses' : 'Lösig uufdeckä'}</button>`}
      <div id="loesung" aria-live="polite"></div>
      <div id="urteil"></div>
      <button class="knopf" data-tu="weiter" hidden>${spiel.nr + 1 < anzahl ? 'Nächschti Frag' : 'Zum Ergebnis'}</button>
    </div>`, {
    zurueck: () => { if (confirm('Spiel beändä?')) zeigeStart(); },
    nochmals: bereite,
    ueberspringen: () => {
      spiel.fragen.splice(spiel.nr, 1);
      if (!spiel.fragen.length) { hinweis('Kein Ton hät chönä gladä werdä.'); return zeigeStart(); }
      spiel.nr < spiel.fragen.length ? zeigeFrage(spiel) : zeigeErgebnis(spiel);
    },
    stern: k => { sternSchalten(t); k.outerHTML = sternKnopf(t); },
    spielen: () => {
      if (!gehoert) {
        gehoert = true;
        $$('.antwort, .buzz, [data-tu=aufdecken]').forEach(k => { k.disabled = false; });
        if (modus.zeit) starteUhr();
      }
      umschalten(!fertig && modus.kurz);
    },
    buzz: k => {
      wer = Number(k.dataset.wer);
      stoppe();
      $$('.buzz').forEach(b => { b.disabled = true; });
      k.classList.add('dran');
      $('.antworten').hidden = false;
      $('[data-tu=aufdecken]').hidden = true;
      $('#frage').textContent = `${namen[wer]}, was isch es?`;
      $('.antworten').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    },
    antwort: k => werte(k),
    aufdecken: () => duell ? werte(null) : decke(),
    gewusst: k => vergib(k.dataset.wer === '' ? -1 : Number(k.dataset.wer)),
    weiter: () => { spiel.nr++; spiel.nr < anzahl ? zeigeFrage(spiel) : zeigeErgebnis(spiel); }
  });
  const meine = ansicht;

  async function bereite() {
    $('[data-tu=nochmals]').hidden = $('[data-tu=ueberspringen]').hidden = true;
    $('#stand').textContent = 'De Ton wird gladä …';
    try {
      const blob = await lade(spiel, t);
      if (ansicht !== meine) return;
      lege(blob);
      $('.abspielen').disabled = false;
      $('#stand').textContent = modus.kurz ? `Aatippä · nu ${modus.kurz} Sekundä` : modus.zeit ? `Aatippä, dänn lauft d Ziit: ${modus.zeit} Sekundä` : `Aatippä zum Losä · ${zeit(Math.round(t.dauer))}`;
      const naechste = spiel.fragen[spiel.nr + 1];
      if (naechste) lade(spiel, naechste).catch(() => {});
    } catch (e) {
      if (ansicht !== meine) return;
      $('#stand').textContent = e.message;
      $('[data-tu=nochmals]').hidden = $('[data-tu=ueberspringen]').hidden = false;
    }
  }
  function starteUhr() {
    const ende = Date.now() + modus.zeit * 1000, balken = $('.zeit i');
    uhr = setInterval(() => {
      if (ansicht !== meine || fertig) return clearInterval(uhr);
      const rest = Math.max(0, ende - Date.now());
      balken.style.width = `${rest / modus.zeit / 10}%`;
      $('#stand').textContent = `No ${Math.ceil(rest / 1000)} Sekundä`;
      if (!rest) werte(null);
    }, 100);
  }
  /** Vier Antworten auswerten. Ohne Knopf ist die Zeit um oder niemand weiss es. */
  function werte(knopf) {
    if (fertig) return;
    const stimmt = !!knopf && $('span', knopf).textContent === t.name;
    $$('.antwort').forEach(k => {
      k.disabled = true;
      const richtig = $('span', k).textContent === t.name;
      if (richtig) { k.classList.add('richtig'); k.lastElementChild.textContent = '✓'; }
      else if (k === knopf) { k.classList.add('falsch'); k.lastElementChild.textContent = '✗'; }
    });
    $('.antworten').hidden = false;
    $$('.buzz').forEach(b => { b.disabled = true; });
    if (duell) $('[data-tu=aufdecken]').hidden = true;
    let an = stimmt ? wer : -1, titel;
    if (duell && knopf && !stimmt) an = 1 - wer; // falsch geraten: Punkte an die andere Person
    if (an >= 0) spiel.punkte[an] += PUNKTE;
    const fuer = namen && an >= 0 ? ` für ${sicher(namen[an])}` : '';
    if (stimmt) titel = `Genau! +${PUNKTE} Pünkt${fuer}`;
    else titel = `${knopf ? 'Leider nei.' : modus.zeit ? 'D Ziit isch ume.' : ''} Richtig isch: ${sicher(t.name)}${fuer ? `<br>+${PUNKTE} Pünkt${fuer}` : ''}`;
    schliesse(titel);
  }
  /** Freies Raten und Party: Lösung zeigen, dann fragen, wer sie wusste. */
  function decke() {
    $('[data-tu=aufdecken]').hidden = true;
    $('#frage').hidden = true;
    zeigeLoesung(`Das isch gsi: ${sicher(t.name)}`);
    $('#urteil').innerHTML = namen
      ? `<h3 class="mitte">Wer häts gwüsst?</h3><div class="wer">${namen.map((n, i) => `<button class="knopf still" data-tu="gewusst" data-wer="${i}">${sicher(n)}</button>`).join('')}</div><button class="knopf text" data-tu="gewusst" data-wer="">Niemer</button>`
      : '<div class="wer"><button class="knopf" data-tu="gewusst" data-wer="0">Gwüsst</button><button class="knopf still" data-tu="gewusst" data-wer="">Nöd gwüsst</button></div>';
    $('#urteil').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function vergib(an) {
    if (fertig) return;
    if (an >= 0) spiel.punkte[an] += PUNKTE;
    $('#urteil').innerHTML = '';
    schliesse(`Das isch gsi: ${sicher(t.name)}${an >= 0 ? `<br>+${PUNKTE} Pünkt${namen ? ` für ${sicher(namen[an])}` : ''}` : ''}`);
  }
  function zeigeLoesung(titel) {
    $('#loesung').innerHTML = `<h3>${titel}</h3>${t.wissen ? `<p class="leise">${sicher(t.wissen)}</p>` : ''}`;
  }
  function schliesse(titel) {
    fertig = true;
    clearInterval(uhr);
    if (modus.zeit) $('#stand').textContent = 'Aatippä zum Nomallosä';
    if (modus.kurz) $('#stand').textContent = 'Aatippä für s ganze Grüüsch';
    zeigeLoesung(titel);
    $('#loesung').insertAdjacentHTML('beforeend', sternKnopf(t));
    if (namen) $('#staende').innerHTML = punkteText(spiel); else $('#punkte').textContent = spiel.punkte[0];
    merke.setze('gehoert', [...new Set([...merke.hole('gehoert', []), t.id])]);
    const weiter = $('[data-tu=weiter]');
    weiter.hidden = false;
    weiter.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  bereite();
}

/* ===== Losen und weitergeben =====
   Ein Handy, zwei bis sechs Personen: Wer es hält, sieht die Lösung. Wer richtig rät, bekommt es und stellt die nächste Frage. */
const rundeRahmen = (spiel, inhalt, tu) => zeige(`${leiste(spiel.modus.name, zurueckKnopf('Spiel beändä'))}${welle()}<div class="karte">
    <div class="reihe"><span>Frag ${spiel.nr + 1} vo ${spiel.fragen.length}</span></div>
    ${punkteText(spiel)}${inhalt}</div>`, { zurueck: () => { if (confirm('Spiel beändä?')) zeigeStart(); }, ...tu });

const raterVon = spiel => spiel.namen.map((n, i) => i).filter(i => i !== spiel.fragt);
/** Zwischenseite, damit beim Weitergeben niemand die nächste Lösung sieht. */
function zeigeUebergabe(spiel) {
  const wer = sicher(spiel.namen[spiel.fragt]), rater = raterVon(spiel);
  rundeRahmen(spiel, `<h2 class="mitte">${wer} hät s’Handy i dä Hand</h2>
    <p class="mitte leise">Uf de nächschtä Sietä staht d Lösig. ${rater.length === 1 ? `${sicher(spiel.namen[rater[0]])} dörf` : 'Di anderä dörfed'} nöd luegä!</p>
    <button class="knopf" data-tu="los">Ich bin ${wer}</button>`, { los: () => zeigeRunde(spiel) });
  lade(spiel, spiel.fragen[spiel.nr]).catch(() => {});
}
function zeigeRunde(spiel) {
  const t = spiel.fragen[spiel.nr], rater = raterVon(spiel), zuZweit = rater.length === 1, name = sicher(spiel.namen[rater[0]]);
  rundeRahmen(spiel, `<div class="geheim"><span class="leise">Nu für dich: d Lösig</span><b>${sicher(t.name)}</b></div>
    <button class="abspielen" data-tu="spielen" aria-label="Grüüsch abspielä" disabled>${symbol('spiel')}</button>
    <p class="mitte leise" id="stand"></p>
    <button class="knopf still" data-tu="nochmals" hidden>Nomal ladä</button>
    <button class="knopf text" data-tu="ueberspringen" hidden>Frag überspringä</button>
    <h2 class="mitte">${zuZweit ? `${name}, was isch es?` : 'Wer häts gwüsst?'}</h2>
    <p class="mitte leise">Falsch? Eifach wieter ratä.</p>
    ${zuZweit ? `<button class="knopf" data-tu="richtig" data-wer="${rater[0]}" disabled>Richtig!</button>`
    : `<div class="wer">${rater.map(i => `<button class="knopf" data-tu="richtig" data-wer="${i}" disabled>${sicher(spiel.namen[i])}</button>`).join('')}</div>`}
    <button class="knopf still" data-tu="aufgeben" disabled>${zuZweit ? `${name} weisses nöd` : 'Niemer weisses'}</button>`, {
    spielen: () => { $$('[data-tu=richtig], [data-tu=aufgeben]').forEach(k => { k.disabled = false; }); umschalten(); },
    richtig: k => zeigeRundeLoesung(spiel, Number(k.dataset.wer)),
    aufgeben: () => zeigeRundeLoesung(spiel, -1),
    nochmals: bereite,
    ueberspringen: () => {
      spiel.fragen.splice(spiel.nr, 1);
      if (!spiel.fragen.length) { hinweis('Kein Ton hät chönä gladä werdä.'); return zeigeStart(); }
      spiel.nr < spiel.fragen.length ? zeigeRunde(spiel) : zeigeErgebnis(spiel);
    }
  });
  const meine = ansicht;
  async function bereite() {
    $('[data-tu=nochmals]').hidden = $('[data-tu=ueberspringen]').hidden = true;
    $('#stand').textContent = 'De Ton wird gladä …';
    try {
      const blob = await lade(spiel, t);
      if (ansicht !== meine) return;
      lege(blob);
      $('.abspielen').disabled = false;
      $('#stand').textContent = `Aatippä zum Abspielä · ${zeit(Math.round(t.dauer))}`;
      const naechste = spiel.fragen[spiel.nr + 1];
      if (naechste) lade(spiel, naechste).catch(() => {});
    } catch (e) {
      if (ansicht !== meine) return;
      $('#stand').textContent = e.message;
      $('[data-tu=nochmals]').hidden = $('[data-tu=ueberspringen]').hidden = false;
    }
  }
  bereite();
}
/** Auflösung für alle. Wer richtig geraten hat, bekommt Punkte und das Handy (rater = -1: niemand). */
function zeigeRundeLoesung(spiel, rater) {
  const t = spiel.fragen[spiel.nr], richtig = rater >= 0;
  if (richtig) spiel.punkte[rater] += PUNKTE;
  merke.setze('gehoert', [...new Set([...merke.hole('gehoert', []), t.id])]);
  const letzte = spiel.nr + 1 >= spiel.fragen.length, name = sicher(spiel.namen[richtig ? rater : spiel.fragt]);
  rundeRahmen(spiel, `<h2 class="mitte">${richtig ? `Genau! +${PUNKTE} Pünkt für ${name}` : 'Schad!'}</h2>
    <div id="loesung"><h3>Das isch gsi: ${sicher(t.name)}</h3>${t.wissen ? `<p class="leise">${sicher(t.wissen)}</p>` : ''}${sternKnopf(t)}</div>
    <button class="knopf still" data-tu="spielen">Nomal losä</button>
    ${letzte ? '' : `<p class="mitte">${richtig ? `Gib s’Handy wieter: ${name} stellt di nächschti Frag.` : `${name} stellt nomal e Frag.`}</p>`}
    <button class="knopf" data-tu="weiter">${letzte ? 'Zum Ergebnis' : 'Nächschti Frag'}</button>`, {
    stern: k => { sternSchalten(t); k.outerHTML = sternKnopf(t); },
    spielen: () => umschalten(),
    weiter: () => {
      if (letzte) return zeigeErgebnis(spiel);
      if (richtig) spiel.fragt = rater;
      spiel.nr++;
      zeigeUebergabe(spiel);
    }
  });
}

function zeigeErgebnis(spiel) {
  const n = spiel.fragen.length;
  if (zaehlt(spiel.modus)) melde('spiel', { id: crypto.randomUUID(), datum: new Date().toISOString(), spieler: spiel.spieler, modus: spiel.modus.id, richtig: spiel.punkte[0] / PUNKTE, fragen: n });
  let inhalt;
  if (spiel.namen) {
    const rang = spiel.namen.map((name, i) => ({ name, punkte: spiel.punkte[i] })).sort((a, b) => b.punkte - a.punkte);
    const sieger = rang.filter(r => r.punkte === rang[0].punkte);
    const titel = !rang[0].punkte ? 'Das Mal leider kei Pünkt' : sieger.length > 1 ? 'Unentschiedä!' : `${sicher(rang[0].name)} günnt!`;
    inhalt = `<h2>${titel}</h2><div class="liste">${rang.map(r => `<div class="eintrag"><span>${1 + rang.filter(x => x.punkte > r.punkte).length}. ${sicher(r.name)}</span><b>${r.punkte}</b></div>`).join('')}</div>`;
  } else {
    const richtig = spiel.punkte[0] / PUNKTE, anteil = richtig / n;
    inhalt = `<h2>${anteil === 1 ? 'Alles richtig, bravo!' : anteil >= .7 ? 'Starch glöst!' : anteil >= .4 ? 'Gar nöd schlächt!' : 'Das isch schwierig gsi!'}</h2>
      <p class="ergebnis">${spiel.punkte[0]}</p><p class="leise">Pünkt · ${richtig} vo ${n} richtig</p>`;
  }
  zeige(`${leiste(spiel.modus.name)}${welle()}
    <div class="karte mitte">${inhalt}
      <button class="knopf" data-tu="nochmals">Nomal spielä</button>
      ${zaehlt(spiel.modus) ? '<button class="knopf still" data-tu="rang">Ranglischtä</button>' : ''}
      <button class="knopf still" data-tu="start">Zu de Spielmodi</button>
    </div>`, { nochmals: () => starteSpiel(spiel), start: zeigeStart, rang: zeigeRangliste });
}

/* ===== Spielen mit mehreren Handys =====
   Ein Handy leitet das Spiel und spielt die Töne ab. Alle holen sich den Stand laufend vom Server. */
const LIVE = { id: 'handys', name: 'Alli tippäd', text: 'Vier Antwortä. De Ton chunnt us dim Handy, alli tippäd uf ihrem eignä.', art: 'wahl', gruppe: 'live' };
const BUZZER = { id: 'buzzer', name: 'Buzzer', text: 'Wer zerscht druckt, seit d Antwort. Wer richtig liit, spielt s nächschti Grüüsch ab.', art: 'offen', gruppe: 'live', waehltAnzahl: true };
const HANDYS = { name: 'Mit mehrerä Handys', text: 'Eine eröffnet, di anderä trättäd mit em Code bii' };
const LIVE_ZEIT = 25, LIVE_GEDULD = 6; // Sekunden zum Antworten, danach Zugabe für langsames Netz
const LIVE_STAND = 5, BUZZER_STAND = 7;
let live = null;
function geraetId() {
  let id = merke.hole('geraet', '');
  if (!id) merke.setze('geraet', id = crypto.randomUUID());
  return id;
}
const warte = ms => new Promise(ja => setTimeout(ja, ms));

function zeigeLive() {
  const neu = ich.stand >= LIVE_STAND;
  const buzzer = ich.stand >= BUZZER_STAND;
  zeige(`${leiste(HANDYS.name, zurueckKnopf())}${welle()}
    ${buzzer ? '' : `<div class="karte"><p>${neu ? 'Für de Buzzer' : 'Für das Spiel'} bruuchts s neuä Google-Skript.</p></div>`}
    <div class="karte"><h2>Spiel eröffnä</h2><p class="leise">Dis Handy zeigt en Code für di anderä. Du spielsch sälber au mit.</p>
      <div class="arten">${[['neu', LIVE, neu], ['buzzer', BUZZER, buzzer]].map(([tu, m, geht]) => `<button type="button" class="modus" data-tu="${tu}" ${geht && spielbar().length ? '' : 'disabled'}><b>${m.name}</b><span class="leise">${m.text}</span></button>`).join('')}</div></div>
    <form class="karte"><h2>Biiträtä</h2>
      <label>Code<input name="code" class="codefeld" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="1234" required></label>
      <label>Din Name<input name="name" maxlength="20" autocomplete="off" value="${sicher(merke.hole('spieler', ich.name))}" required></label>
      <button class="knopf" ${neu ? '' : 'disabled'}>Mitspielä</button></form>`, {
    zurueck: zeigeStart, neu: () => zeigeAuswahl(LIVE), buzzer: () => zeigeAuswahl(BUZZER)
  });
  const f = $('form'), meine = ansicht;
  f.onsubmit = e => {
    e.preventDefault();
    const name = f.name.value.trim(), code = f.code.value.trim();
    arbeite($('.knopf', f), 'Än Momänt …', async () => {
      await server('liveBei', { code, geraet: geraetId(), name });
      if (meine !== ansicht) return;
      merke.setze('spieler', name);
      starteLive({ code });
    });
  };
}
/** Eröffnet ein Spiel mit der getroffenen Auswahl. */
async function eroeffneLive(auswahl) {
  const { code } = await server('liveNeu', { geraet: geraetId(), name: auswahl.spieler, art: auswahl.modus.id });
  starteLive({ code, spiel: { ...auswahl, geladen: new Map() } });
}

function starteLive({ code, spiel = null }) {
  const l = live = { code, spiel, leute: [], punkte: [], bild: '', zug: 0, v: '', stand: { phase: 'warten', art: spiel?.modus.id } };
  // Bildschirm wach halten, damit niemand mitten im Spiel herausfällt
  const wach = async () => { if (live === l && !document.hidden) l.wach = await navigator.wakeLock?.request('screen').catch(() => null); };
  l.sichtbar = wach;
  document.addEventListener('visibilitychange', wach);
  wach();
  maleLive(l);
  verfolge(l);
}
function beendeLive(l) {
  if (live === l) live = null;
  clearInterval(l.uhr);
  document.removeEventListener('visibilitychange', l.sichtbar);
  l.wach?.release().catch(() => {});
}
function verlasseLive(l) {
  if (l.stand.phase !== 'ende' && !confirm(l.spiel ? 'Spiel für alli beändä?' : 'Spiel verlaa?')) return;
  beendeLive(l);
  const basis = { code: l.code, geraet: geraetId() };
  (l.spiel ? server('liveSetze', { ...basis, zug: l.zug, stand: { phase: 'abbruch' } }) : server('liveWeg', basis)).catch(() => {});
  zeigeStart();
}

/** Holt laufend Neuigkeiten, bis das Spiel zu Ende oder verlassen ist. */
async function verfolge(l) {
  while (live === l) {
    try {
      const r = await server('liveStand', { code: l.code, geraet: geraetId(), v: l.v });
      if (live !== l) return;
      netzHinweis(false);
      if (r.gleich) { await warte(300); continue; }
      nimmStand(l, r);
    } catch (e) {
      if (live !== l) return;
      if (!e.netz && e.message === MELDUNGEN['Dieses Spiel gibt es nicht. Stimmt der Code?']) { beendeLive(l); hinweis('Das Spiel gits nümä.'); return zeigeStart(); }
      netzHinweis(true);
      await warte(2000);
    }
  }
}
function nimmStand(l, r) {
  if (r.rv < l.rv) return; // eine ältere Antwort hat eine neuere überholt
  l.v = r.v; l.rv = r.rv; l.leute = r.leute; l.ich = r.ich; l.wahl = r.wahl;
  const buzzer = r.stand.art === 'buzzer';
  if (!l.spiel || buzzer) {
    if (r.stand.phase === 'abbruch') { beendeLive(l); hinweis('S Spiel isch beändet wordä.'); return zeigeStart(); }
    l.stand = buzzer && r.stand.punkte ? { ...r.stand, punkte: r.stand.punkte.map(n => n * PUNKTE) } : r.stand;
    l.zug = r.zug; l.ton = r.ton; l.naechster = r.naechster;
    if (r.meine !== null) l.meine = { zug: r.zug, wahl: r.meine };
  }
  maleLive(l);
  if (l.spiel && !buzzer) pruefeAlle(l);
}
const netzHinweis = an => { const n = $('#netz'); if (n) n.hidden = !an; };

/** Die Leitung schickt allen den neuen Stand. */
async function setze(l, stand) {
  await server('liveSetze', { code: l.code, geraet: geraetId(), zug: l.zug, stand });
  l.stand = stand;
}
const leitung = l => l.leute[0]?.name || 'd Leitig';
const aktive = l => l.leute.map((p, i) => ({ ...p, i })).filter(p => !p.weg);
const meineWahl = l => l.meine?.zug === l.zug ? l.meine.wahl : null;

/** Zeichnet die passende Ansicht, oder frischt nur auf, was sich darin geändert hat. */
function maleLive(l) {
  const st = l.stand, buzzer = st.art === 'buzzer' && st.nr && st.phase !== 'ende';
  const bild = [st.phase, l.zug, ...buzzer ? [st.fragt, st.dran, st.raus] : []].join('-');
  if (l.bild !== bild) {
    l.bild = bild;
    clearInterval(l.uhr);
    if (buzzer) maleBuzzer(l);
    else ({ warten: liveWarten, bereit: liveBereit, frage: liveFrage, loesung: liveLoesung, ende: liveEnde })[st.phase]?.(l);
  }
  const leute = $('#leute');
  if (leute) leute.innerHTML = aktive(l).map(p => `<span class="marke ${p.i === l.ich ? 'da' : ''}">${sicher(p.name)}</span>`).join('') || '<span class="leise">Än Momänt …</span>';
  const los = $('[data-tu=los]');
  if (los) { los.disabled = aktive(l).length < 2; los.textContent = los.disabled ? 'Wartä uf Mitspielendi …' : `Spiel startä (${aktive(l).length} Lüüt)`; }
  const fertig = $('#fertig');
  if (fertig && l.leute.length) fertig.textContent = `${aktive(l).filter(p => p.fertig).length} vo ${aktive(l).length} händ gantwortet`;
}
const liveRahmen = (l, inhalt, tu = {}) => zeige(`${leiste(`Code ${l.code}`, zurueckKnopf('Spiel verlaa'))}${welle()}
  <p class="mitte leise" id="netz" hidden>Verbindig wird gsuecht …</p><div class="karte">${inhalt}</div>`, { zurueck: () => verlasseLive(l), ...tu });
const liveKopf = l => `<div class="reihe"><span>Frag ${l.stand.nr} vo ${l.stand.anzahl}</span><span><span class="stern" aria-hidden="true">★</span> ${l.stand.punkte?.[l.ich] || 0} Pünkt</span></div>
  <div class="fortschritt"><i style="width:${l.stand.nr / l.stand.anzahl * 100}%"></i></div>`;

function liveWarten(l) {
  liveRahmen(l, l.spiel
    ? `${l.stand.art === 'buzzer' ? '<p class="mitte leise">Buzzer</p>' : ''}<h2 class="mitte">De Code für di anderä</h2><p class="code">${l.code}</p><p class="mitte leise">Uf em anderä Handy: «${HANDYS.name}» → «Biiträtä»</p><div class="staende" id="leute"></div><button class="knopf" data-tu="los" disabled></button>`
    : '<h2 class="mitte">Du bisch debie!</h2><p class="mitte leise">Es gaht los, sobald alli da sind.</p><div class="staende" id="leute"></div>',
  { los: k => arbeite(k, 'Än Momänt …', () => starteRunde(l)) });
}
const starteRunde = l => { if (l.stand.art === 'buzzer') return starteBuzzer(l); neueRunde(l); return naechsteFrage(l); };
function neueRunde(l) {
  l.fragen = ziehe(l.spiel.liste, l.spiel.anzahl);
  l.nr = 0;
  l.punkte = l.leute.map(() => 0);
}
/** Leitung: nächste Frage ankündigen. Die Antworten gehen erst mit dem Abspielen hinaus. */
async function naechsteFrage(l) {
  l.zug++;
  try { await setze(l, { phase: 'bereit', nr: l.nr + 1, anzahl: l.fragen.length, punkte: l.punkte }); }
  catch (e) { l.zug--; throw e; }
  if (live === l) maleLive(l);
}
function liveBereit(l) {
  if (!l.spiel) return liveRahmen(l, `${liveKopf(l)}<h2 class="mitte">Ohrä spitzä!</h2><p class="mitte leise">${sicher(leitung(l))} spielt s Grüüsch grad ab.</p>`);
  const t = l.fragen[l.nr];
  liveRahmen(l, `${liveKopf(l)}
    <button class="abspielen" data-tu="spielen" aria-label="Grüüsch abspielä" disabled>${symbol('spiel')}</button>
    <p class="mitte leise" id="stand">De Ton wird gladä …</p>
    <button class="knopf still" data-tu="nochmals" hidden>Nomal ladä</button>
    <button class="knopf text" data-tu="ueberspringen" hidden>Frag überspringä</button>
    <h2 class="mitte">Sind alli parat?</h2>`, {
    nochmals: bereite,
    ueberspringen: k => arbeite(k, 'Än Momänt …', async () => {
      l.fragen.splice(l.nr, 1);
      await (l.nr < l.fragen.length ? naechsteFrage(l) : beendeRunde(l));
    }),
    spielen: async k => {
      if (l.sendet) return umschalten();
      l.sendet = true;
      umschalten(); // sofort, sonst verweigert das iPhone den Ton
      const antworten = antwortenZu(t, l.spiel.alter);
      try {
        await setze(l, { phase: 'frage', nr: l.nr + 1, anzahl: l.fragen.length, punkte: l.punkte, antworten });
        if (live === l) maleLive(l);
      } catch (e) { stoppe(); hinweis(e.message); }
      l.sendet = false;
    }
  });
  const meine = ansicht;
  async function bereite() {
    $('[data-tu=nochmals]').hidden = $('[data-tu=ueberspringen]').hidden = true;
    $('#stand').textContent = 'De Ton wird gladä …';
    try {
      const blob = await lade(l.spiel, t);
      if (ansicht !== meine) return;
      lege(blob);
      $('.abspielen').disabled = false;
      $('#stand').textContent = `Aatippä zum Losä · ${zeit(Math.round(t.dauer))}`;
      const naechste = l.fragen[l.nr + 1];
      if (naechste) lade(l.spiel, naechste).catch(() => {});
    } catch (e) {
      if (ansicht !== meine) return;
      $('#stand').textContent = e.message;
      $('[data-tu=nochmals]').hidden = $('[data-tu=ueberspringen]').hidden = false;
    }
  }
  bereite();
}

function liveFrage(l) {
  const lief = !spieler.paused; // der Ton soll beim Umbau der Seite weiterlaufen
  const schon = meineWahl(l);
  weiterspielen = l.spiel && lief;
  liveRahmen(l, `${liveKopf(l)}
    ${l.spiel ? `<button class="abspielen klein" data-tu="spielen" aria-label="Grüüsch abspielä">${symbol(lief ? 'stopp' : 'spiel')}</button>` : ''}
    <div class="fortschritt zeit"><i style="width:100%"></i></div>
    <h2 class="mitte">Kännsch das Grüüsch?</h2>
    <div class="antworten">${l.stand.antworten.map((a, i) => `<button class="antwort ${schon === i ? 'gwaehlt' : ''}" data-tu="antwort" data-nr="${i}" ${schon === null ? '' : 'disabled'}><b>${'ABCD'[i]}</b><span>${sicher(a)}</span><span></span></button>`).join('')}</div>
    <p class="mitte leise" id="stand"></p><p class="mitte leise" id="fertig"></p>
    ${l.spiel ? '<button class="knopf still" data-tu="aufloesen">Jetzt uuflösä</button>' : ''}`, {
    spielen: () => umschalten(),
    aufloesen: k => arbeite(k, 'Än Momänt …', () => loeseAuf(l)),
    antwort: async k => {
      const wahl = Number(k.dataset.nr), zug = l.zug;
      $$('.antwort').forEach(x => { x.disabled = true; });
      k.classList.add('gwaehlt');
      try {
        await server('liveAntwort', { code: l.code, geraet: geraetId(), zug, wahl });
        l.meine = { zug, wahl };
      } catch (e) {
        if (live !== l || l.zug !== zug || l.stand.phase !== 'frage') return;
        hinweis(e.message);
        if (e.netz) { k.classList.remove('gwaehlt'); $$('.antwort').forEach(x => { x.disabled = false; }); }
      }
    }
  });
  weiterspielen = false;
  const ende = Date.now() + LIVE_ZEIT * 1000, balken = $('.zeit i');
  l.uhr = setInterval(() => {
    const rest = ende - Date.now();
    balken.style.width = `${Math.max(0, rest) / LIVE_ZEIT / 10}%`;
    if (rest <= 0) {
      $('#stand').textContent = 'D Ziit isch ume.';
      $$('.antwort').forEach(x => { x.disabled = true; });
      if (!l.spiel) clearInterval(l.uhr);
      else if (rest < -LIVE_GEDULD * 1000) { clearInterval(l.uhr); loeseAuf(l).catch(e => hinweis(e.message)); }
    }
  }, 200);
}
/** Leitung: Haben alle geantwortet, kommt die Auflösung von selbst. */
function pruefeAlle(l) {
  if (l.stand.phase === 'frage' && l.wahl && aktive(l).length && aktive(l).every(p => l.wahl[p.i] !== null)) loeseAuf(l).catch(e => hinweis(e.message));
}
async function loeseAuf(l) {
  if (l.loest || l.stand.phase !== 'frage') return;
  l.loest = true;
  try {
    const t = l.fragen[l.nr], richtig = l.stand.antworten.indexOf(t.name);
    const punkte = l.leute.map((p, i) => (l.punkte[i] || 0) + (l.wahl?.[i] === richtig ? PUNKTE : 0));
    await setze(l, { ...l.stand, phase: 'loesung', punkte, richtig, wahl: l.leute.map((p, i) => l.wahl?.[i] ?? null), wissen: t.wissen });
    l.punkte = punkte;
    merke.setze('gehoert', [...new Set([...merke.hole('gehoert', []), t.id])]);
    if (live === l) maleLive(l);
  } finally { l.loest = false; }
}
function liveLoesung(l) {
  const st = l.stand, meine = st.wahl[l.ich], letzte = st.nr >= st.anzahl;
  const wer = i => l.leute.filter((p, n) => st.wahl[n] === i).map(p => `<span class="marke">${sicher(p.name)}</span>`).join('');
  liveRahmen(l, `${liveKopf(l)}
    <h2 class="mitte">${meine === st.richtig ? `Genau! +${PUNKTE} Pünkt` : meine === null || meine === undefined ? 'Kei Antwort' : 'Leider nei.'}</h2>
    <div class="antworten">${st.antworten.map((a, i) => `<div class="antwort ${i === st.richtig ? 'richtig' : i === meine ? 'falsch' : ''}"><b>${'ABCD'[i]}</b><span>${sicher(a)}${wer(i) ? `<span class="staende wer-was">${wer(i)}</span>` : ''}</span><span>${i === st.richtig ? '✓' : ''}</span></div>`).join('')}</div>
    ${st.wissen ? `<p class="leise">${sicher(st.wissen)}</p>` : ''}
    ${liveRang(l)}
    ${l.spiel ? `<button class="knopf still" data-tu="spielen">Nomal losä</button><button class="knopf" data-tu="weiter">${letzte ? 'Zum Ergebnis' : 'Nächschti Frag'}</button>` : `<p class="mitte leise">${sicher(leitung(l))} macht wieter.</p>`}`, {
    spielen: () => umschalten(),
    weiter: k => arbeite(k, 'Än Momänt …', async () => {
      if (letzte) return beendeRunde(l);
      l.nr++;
      try { await naechsteFrage(l); } catch (e) { l.nr--; throw e; }
    })
  });
}
function liveRang(l) {
  const rang = l.leute.map((p, i) => ({ name: p.name, weg: p.weg, punkte: l.stand.punkte[i] || 0 })).sort((a, b) => b.punkte - a.punkte);
  return `<div class="liste">${rang.map(p => `<div class="eintrag"><span>${1 + rang.filter(x => x.punkte > p.punkte).length}. ${sicher(p.name)}${p.weg ? ' <span class="leise">(isch gangä)</span>' : ''}</span><b>${p.punkte}</b></div>`).join('')}</div>`;
}
async function beendeRunde(l) {
  await setze(l, { phase: 'ende', punkte: l.punkte });
  if (live === l) maleLive(l);
}
function liveEnde(l) {
  const p = l.stand.punkte, hoch = Math.max(...p), sieger = l.leute.filter((x, i) => p[i] === hoch);
  liveRahmen(l, `<h2 class="mitte">${!hoch ? 'Das Mal leider kei Pünkt' : sieger.length > 1 ? 'Unentschiedä!' : `${sicher(sieger[0].name)} günnt!`}</h2>${liveRang(l)}
    ${l.spiel ? '<button class="knopf" data-tu="nochmals">Nomal spielä</button>' : `<p class="mitte leise">${sicher(leitung(l))} cha nomal e Rundi startä.</p>`}
    <button class="knopf still" data-tu="fertig">Zu de Spielmodi</button>`, {
    fertig: () => verlasseLive(l),
    nochmals: k => arbeite(k, 'Än Momänt …', () => starteRunde(l))
  });
}

/* Buzzer: Alle Handys zeigen den Stand vom Server. Wer den Ton abspielt, wechselt nach jeder richtigen Antwort. */
/** Schickt einen Spielzug und zeigt gleich den neuen Stand, ohne auf die nächste Abfrage zu warten. */
async function buzzZug(l, was, daten = {}) {
  const r = await server(was, { code: l.code, geraet: geraetId(), zug: l.zug, ...daten });
  if (live === l) nimmStand(l, r);
}
const starteBuzzer = l => buzzZug(l, 'liveBuzzStart', { fragen: ziehe(l.spiel.liste, l.spiel.anzahl).map(t => ({ id: t.id, name: t.name })) });
/** Das Geräusch zur laufenden Frage. Kennt dieses Handy es noch nicht, holt es die Liste neu. */
async function buzzTon(id) {
  if (!toene.some(t => t.id === id)) await listeHolen();
  const t = toene.find(x => x.id === id);
  if (!t) throw new Error(MELDUNGEN['Dieses Geräusch gibt es nicht mehr.']);
  return t;
}
function maleBuzzer(l) {
  const st = l.stand;
  if (l.naechster && l.vorgeladen !== l.naechster) { // jedes Handy könnte als nächstes abspielen
    l.vorgeladen = l.naechster;
    buzzTon(l.naechster).then(tonHolen).catch(() => {});
  }
  if (st.phase === 'loesung') buzzLoesung(l);
  else if (st.fragt === l.ich) buzzFrage(l);
  else buzzRate(l);
}
const buzzName = (l, i) => sicher(l.leute[i]?.name);
const buzzRaus = l => l.stand.raus.length ? `<p class="mitte leise">Falsch gratet: ${l.stand.raus.map(i => buzzName(l, i)).join(', ')}</p>` : '';

/** Das Handy, das den Ton abspielt und als einziges die Lösung zeigt. */
function buzzFrage(l) {
  const st = l.stand, zug = l.zug, dran = st.phase === 'dran', neu = l.liegt !== zug;
  if (neu) l.gehoert = false;
  const urteil = was => k => arbeite(k, 'Än Momänt …', () => buzzZug(l, 'liveUrteil', { urteil: was }));
  weiterspielen = !dran && !neu;
  liveRahmen(l, `${liveKopf(l)}
    <div class="geheim"><span class="leise">Nu für dich: d Lösig</span><b>${sicher(l.ton?.name)}</b></div>
    ${dran ? `<h2 class="mitte">${buzzName(l, st.dran)} isch dra!</h2><p class="mitte leise">Stimmt d Antwort?</p>
      <div class="wer"><button class="knopf gut" data-tu="richtig">Richtig</button><button class="knopf" data-tu="falsch">Falsch</button></div>
      ${l.gehoert ? '' : '<button class="knopf text" data-tu="frueh">Z’früeh druckt, wieter</button>'}`
    : `<button class="abspielen" data-tu="spielen" aria-label="Grüüsch abspielä" ${neu ? 'disabled' : ''}>${symbol(spieler.paused ? 'spiel' : 'stopp')}</button>
      <p class="mitte leise" id="stand">${neu ? 'De Ton wird gladä …' : 'Aatippä zum Abspielä'}</p>
      <button class="knopf still" data-tu="nochmals" hidden>Nomal ladä</button>
      ${buzzRaus(l)}<h2 class="mitte">Wer druckt zerscht?</h2>
      <button class="knopf still" data-tu="aufloesen">Niemer weisses</button>`}`, {
    spielen: () => { l.gehoert = true; umschalten(); },
    richtig: urteil('richtig'), falsch: urteil('falsch'), frueh: urteil('zurueck'), aufloesen: urteil('aufloesen'),
    nochmals: bereite
  });
  weiterspielen = false;
  const meine = ansicht;
  async function bereite() {
    if ($('[data-tu=nochmals]')) $('[data-tu=nochmals]').hidden = true;
    try {
      const t = await buzzTon(l.ton.id), blob = await tonHolen(t);
      if (live !== l || l.zug !== zug || l.stand.fragt !== l.ich) return;
      if (l.liegt !== zug) { lege(blob); l.liegt = zug; }
      if (!$('.abspielen')) return;
      $('.abspielen').disabled = false;
      $('#stand').textContent = `Aatippä zum Abspielä · ${zeit(Math.round(t.dauer))}`;
    } catch (e) {
      if (ansicht !== meine || !$('#stand')) return;
      $('#stand').textContent = e.message;
      $('[data-tu=nochmals]').hidden = false;
    }
  }
  if (neu) bereite();
}

/** Alle anderen: der Buzzer. */
function buzzRate(l) {
  const st = l.stand, dran = st.phase === 'dran', ich = st.dran === l.ich, raus = st.raus.includes(l.ich), wer = buzzName(l, st.fragt);
  liveRahmen(l, `${liveKopf(l)}
    <h2 class="mitte" aria-live="polite">${ich ? 'Du bisch dra!' : dran ? `${buzzName(l, st.dran)} isch dra` : raus ? 'Leider falsch' : 'Ohrä spitzä!'}</h2>
    <button class="druecker ${ich ? 'dran' : ''}" data-tu="druck" ${dran || raus ? 'disabled' : ''}>${ich ? 'Säg d Antwort luut!' : 'Druckä!'}</button>
    <p class="mitte leise">${ich ? `${wer} seit, öb s stimmt.` : dran ? 'Wartä, bis d Antwort da isch.' : raus ? 'Jetzt sind di anderä dra.' : `${wer} spielt s Grüüsch ab. Druck, sobald dus kännsch.`}</p>
    ${buzzRaus(l)}
    ${l.spiel && !dran ? `<button class="knopf text" data-tu="ueberspringen">${wer} isch nümä da? Überspringä</button>` : ''}`, {
    druck: async k => {
      k.disabled = true;
      k.textContent = 'Gsendet …';
      try { await buzzZug(l, 'liveBuzz'); }
      catch (e) { hinweis(e.message); }
      if (live === l && k.isConnected) { l.bild = ''; maleLive(l); }
    },
    ueberspringen: k => { if (confirm(`${l.leute[st.fragt].name} überspringä?`)) arbeite(k, 'Än Momänt …', () => buzzZug(l, 'liveUeberspringen', { wer: st.fragt })); }
  });
  if (ich) navigator.vibrate?.(200);
}

function buzzLoesung(l) {
  const st = l.stand, ich = st.fragt === l.ich, letzte = st.nr >= st.anzahl, t = toene.find(x => x.id === l.ton?.id);
  if (l.gemerkt !== l.zug && l.ton) {
    l.gemerkt = l.zug;
    merke.setze('gehoert', [...new Set([...merke.hole('gehoert', []), l.ton.id])]);
  }
  liveRahmen(l, `${liveKopf(l)}
    <h2 class="mitte">${st.gewinner < 0 ? 'Niemer häts gwüsst' : st.gewinner === l.ich ? `Genau! +${PUNKTE} Pünkt` : `${buzzName(l, st.gewinner)} häts gwüsst!`}</h2>
    <div id="loesung"><h3>Das isch gsi: ${sicher(l.ton?.name)}</h3>${t?.wissen ? `<p class="leise">${sicher(t.wissen)}</p>` : ''}${t ? sternKnopf(t) : ''}</div>
    ${liveRang(l)}
    ${l.liegt === l.zug ? '<button class="knopf still" data-tu="spielen">Nomal losä</button>' : ''}
    ${ich ? `${letzte ? '' : '<p class="mitte">Du spielsch s nächschti Grüüsch ab.</p>'}<button class="knopf" data-tu="weiter">${letzte ? 'Zum Ergebnis' : 'Nächschts Grüüsch'}</button>`
    : `<p class="mitte leise">${buzzName(l, st.fragt)} ${letzte ? 'macht wieter.' : 'spielt s nächschti Grüüsch ab.'}</p>`}
    ${l.spiel && !ich ? `<button class="knopf text" data-tu="ueberspringen">${buzzName(l, st.fragt)} isch nümä da? Überspringä</button>` : ''}`, {
    stern: k => { sternSchalten(t); k.outerHTML = sternKnopf(t); },
    spielen: () => umschalten(),
    weiter: k => arbeite(k, 'Än Momänt …', () => buzzZug(l, 'liveWeiter')),
    ueberspringen: k => { if (confirm(`${l.leute[st.fragt].name} überspringä?`)) arbeite(k, 'Än Momänt …', () => buzzZug(l, 'liveUeberspringen', { wer: st.fragt })); }
  });
}

/* ===== Favoriten ===== */
const sternKnopf = t => `<button type="button" class="knopf still klein fav ${favoriten.has(t.id) ? 'an' : ''}" data-tu="stern" data-id="${sicher(t.id)}" aria-pressed="${favoriten.has(t.id)}">${symbol('stern')}${favoriten.has(t.id) ? 'Favorit' : 'Als Favorit merkä'}</button>`;
function sternSchalten(t) {
  const an = !favoriten.has(t.id);
  an ? favoriten.add(t.id) : favoriten.delete(t.id);
  merke.setze('favoriten', [...favoriten]);
  melde('favorit', { id: t.id, an });
}
function zeigeFavoriten() {
  const liste = mitTon().filter(t => favoriten.has(t.id));
  const finde = k => toene.find(t => t.id === k.dataset.id);
  zeige(`${leiste('Favoritä', zurueckKnopf())}
    ${liste.length ? `<div class="karte"><p class="leise">Aatippä zum Losä. Bim Spielä chasch «Nu mini Favoritä» wählä.</p><div class="liste">${liste.map(t => `<div class="eintrag"><button class="hoer" data-tu="hoeren" data-id="${sicher(t.id)}">${sicher(t.name)}<br><span class="leise">${sicher(t.kategorie)}</span></button><button class="symbol fav an" data-tu="weg" data-id="${sicher(t.id)}" aria-label="${sicher(t.name)} us de Favoritä entfernä">${symbol('stern')}</button></div>`).join('')}</div></div>`
    : '<div class="karte"><h2>No kei Favoritä</h2><p class="leise">Nach jederä Uuflösig chasch es Grüüsch mit em Stern merkä.</p></div>'}`, {
    zurueck: zeigeStart,
    weg: k => { sternSchalten(finde(k)); zeigeFavoriten(); },
    hoeren: async k => {
      if (!spieler.paused) { stoppe(); if (laeuft === k.dataset.id) return; }
      const meine = ansicht, id = laeuft = k.dataset.id;
      try { const b = await tonHolen(finde(k)); if (meine === ansicht && laeuft === id) { lege(b); umschalten(); } }
      catch (e) { hinweis(e.message); }
    }
  });
  let laeuft = '';
}

/* ===== Rangliste ===== */
async function zeigeRangliste() {
  zeige(`${leiste('Ranglischtä', zurueckKnopf())}<div id="rang"><p class="mitte leise">Wird gladä …</p></div>`, { zurueck: zeigeStart });
  const meine = ansicht;
  let eintraege, alt = false;
  try {
    if (!(ich.stand >= STAND)) throw new Error('Für d Ranglischtä bruuchts s neuä Google-Skript.');
    await nachreichen();
    ({ eintraege } = await server('rangliste'));
    merke.setze('rangliste', eintraege);
  } catch (e) {
    eintraege = e.netz && merke.hole('rangliste', null); alt = true;
    if (meine === ansicht && !eintraege) $('#rang').innerHTML = `<div class="karte"><p>${sicher(e.message)}</p></div>`;
  }
  if (meine !== ansicht || !eintraege) return;
  if (!eintraege.length) { $('#rang').innerHTML = '<div class="karte"><h2>No kei Ergebnis</h2><p class="leise">Spiel e Rundi, zum Biespiel «Ällei spielä».</p></div>'; return; }
  const leute = new Map();
  for (const e of eintraege) {
    const k = e.spieler.toLowerCase(), p = leute.get(k) || { name: e.spieler, k, richtig: 0, fragen: 0, spiele: 0 };
    p.richtig += e.richtig; p.fragen += e.fragen; p.spiele += e.spiele;
    leute.set(k, p);
  }
  const rang = [...leute.values()].sort((a, b) => b.richtig - a.richtig || a.fragen - b.fragen);
  const besser = (a, b) => !b || a[0] / a[1] > b[0] / b[1] || (a[0] / a[1] === b[0] / b[1] && a[1] > b[1]);
  $('#rang').innerHTML = `${alt ? '<p class="mitte leise">Du bisch offline. Das isch de letschti bekannti Stand.</p>' : ''}
    <div class="karte"><h2>Familieranglischtä</h2><div class="liste">${rang.map(p => `<div class="eintrag"><span>${1 + rang.filter(x => x.richtig > p.richtig).length}. ${sicher(p.name)}<br><span class="leise">${p.spiele} ${p.spiele === 1 ? 'Spiel' : 'Spiel'} · ${Math.round(p.richtig / p.fragen * 100)} % richtig</span></span><b>${p.richtig * PUNKTE}</b></div>`).join('')}</div></div>
    <div class="karte"><h2>Rekord</h2><label>Aazeigä<select id="wessen"><option value="">Ganzi Familie</option>${rang.map(p => `<option value="${sicher(p.k)}">${sicher(p.name)}</option>`).join('')}</select></label><div class="liste" id="rekorde"></div><p class="leise">Es zelled Spiel mit mindeschtens 5 Fragä.</p></div>`;
  const male = () => {
    const wer = $('#wessen').value;
    $('#rekorde').innerHTML = MODI.filter(m => zaehlt(m) && (!m.versteckt || eintraege.some(e => e.modus === m.id))).map(m => {
      let best = null;
      for (const e of eintraege) if (e.modus === m.id && e.best && (!wer || e.spieler.toLowerCase() === wer) && besser(e.best, best?.best)) best = e;
      return `<div class="eintrag"><span>${m.name}${best && !wer ? `<br><span class="leise">${sicher(best.spieler)}</span>` : ''}</span><b>${best ? `${best.best[0]} vo ${best.best[1]}` : '–'}</b></div>`;
    }).join('');
  };
  $('#wessen').onchange = male;
  male();
}

/* ===== Verwaltung ===== */
function zeigeVerwaltung(suche = '', filter = 'alle') {
  if (!ich.admin) return zeigeStart();
  zeige(`${leiste('Grüüsch', zurueckKnopf())}
    <button class="knopf" data-tu="neu">Neus Grüüsch</button>
    <div class="karte" style="margin-top:14px">
      <label>Suechä<input id="suche" type="search" value="${sicher(suche)}" placeholder="z. B. Alphorn"></label>
      <label>Aazeigä<select id="filter"><option value="alle">Alli</option><option value="ohne">Ohni Ton</option><option value="mit">Mit Ton</option></select></label>
      <p class="leise">${mitTon().length} vo ${toene.length} Grüüsch händ en Ton.</p>
    </div>
    <div id="liste"></div>`, {
    zurueck: zeigeStart,
    neu: () => zeigeFormular(null, zurueck),
    oeffnen: k => zeigeFormular(toene.find(t => t.id === k.dataset.id), zurueck)
  });
  const zurueck = () => zeigeVerwaltung(suche, filter);
  const male = () => {
    suche = $('#suche').value; filter = $('#filter').value;
    const s = suche.trim().toLowerCase();
    const treffer = toene.filter(t => (!s || t.name.toLowerCase().includes(s)) && (filter === 'alle' || (filter === 'mit') === !!t.ton));
    $('#liste').innerHTML = kategorien(treffer).map(k => `<section class="karte"><h2>${sicher(k)}</h2><div class="liste">${treffer.filter(t => t.kategorie === k).map(t =>
      `<button class="eintrag" data-tu="oeffnen" data-id="${sicher(t.id)}"><span>${sicher(t.name)}<br><span class="leise">${alterText(t.alter)} · ${STUFEN[t.stufe - 1]}</span></span><span class="marke ${t.ton ? 'da' : ''}">${t.ton ? 'Ton da' : 'ohni Ton'}</span></button>`).join('')}</div></section>`).join('')
      || '<p class="mitte leise">Nüt gfundä.</p>';
  };
  $('#filter').value = filter;
  $('#suche').oninput = male; $('#filter').onchange = male;
  male();
}

function zeigeFormular(t, fertig) {
  const w = t || { name: '', kategorie: '', alter: 10, stufe: 2, jahrzehnt: '', schweiz: false, falsch: [], wissen: '' };
  const alter = [...new Set([...ALTER, w.alter])].sort((a, b) => a - b);
  zeige(`${leiste(t ? 'Grüüsch bearbeitä' : 'Neus Grüüsch', zurueckKnopf())}
    <form>
      <div class="karte">
        <h2>Ton</h2>
        ${t?.ton ? '<button type="button" class="knopf still" data-tu="hoeren">Gspeicherätä Ton aalosä</button>' : ''}
        <label>${t?.ton ? 'Ton ersetzä' : 'Audiodatei wählä'} <span class="leise">(MP3, M4A oder WAV)</span><input type="file" name="datei" accept="audio/*,.mp3,.m4a,.wav"></label>
        <div id="schnitt" hidden>
          <label>Aafang: <output id="beginnText"></output><input type="range" name="beginn" min="0" step="0.1" value="0"></label>
          <label>Längi: <output id="laengeText"></output><input type="range" name="laenge" min="1" step="0.5" value="10"></label>
          <button type="button" class="knopf still" data-tu="vorschau">Usschnitt aalosä</button>
        </div>
      </div>
      <div class="karte">
        <h2>Aagabä</h2>
        <label>Lösig<input name="name" maxlength="80" required value="${sicher(w.name)}"></label>
        <label>Kategorie<select name="kategorie">${kategorien().map(k => `<option ${k === w.kategorie ? 'selected' : ''}>${sicher(k)}</option>`).join('')}<option value="+">Neui Kategorie …</option></select></label>
        <label id="neueKategorie" hidden>Name vo de neuä Kategorie<input name="kategorieNeu" maxlength="40"></label>
        <label>Geeignet<select name="alter">${alter.map(a => `<option value="${a}" ${a === w.alter ? 'selected' : ''}>${a >= 18 ? 'nu Erwachseni' : alterText(a)}</option>`).join('')}</select></label>
        <details>
          <summary>Wieteri Aagabä</summary>
          <label>Schwierigkeit<select name="stufe">${STUFEN.map((s, i) => `<option value="${i + 1}" ${i + 1 === w.stufe ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
          <label>Jahrzäht<select name="jahrzehnt"><option value="">keis</option>${JAHRZEHNTE.map(j => `<option value="${j}" ${j === w.jahrzehnt ? 'selected' : ''}>${zeitText(j)}</option>`).join('')}</select></label>
          <label class="haken"><input type="checkbox" name="schweiz" ${w.schweiz ? 'checked' : ''}>Typisch Schwiiz</label>
          <fieldset><legend>Falschi Antwortä <span class="leise">(suscht wählt d App sälber)</span></legend>${[0, 1, 2].map(i => `<input name="falsch" maxlength="80" aria-label="Falschi Antwort ${i + 1}" value="${sicher(w.falsch[i] || '')}">`).join('')}</fieldset>
          <label>Guet z’wüssä<textarea name="wissen" maxlength="500">${sicher(w.wissen)}</textarea></label>
        </details>
      </div>
      <button class="knopf" data-speichern>Speicherä</button>
      ${t ? '<button type="button" class="knopf text" data-tu="loeschen">Grüüsch löschä</button>' : ''}
    </form>`, {
    zurueck: fertig,
    hoeren: k => { if (!spieler.paused) return stoppe(); arbeite(k, 'Wird gladä …', async () => { const m = ansicht, b = await tonHolen(t); if (m === ansicht) { vorschauStopp(); lege(b); umschalten(); } }); },
    vorschau: () => { stoppe(); vorschau(aufnahme, +f.beginn.value, +f.laenge.value); },
    loeschen: k => {
      if (!confirm(`«${t.name}» mitsamt em Ton löschä?`)) return;
      arbeite(k, 'Wird glöscht …', async () => {
        await server('loeschen', { id: t.id });
        toene = toene.filter(x => x.id !== t.id); merke.setze('toene', toene);
        hinweis('Glöscht.'); fertig();
      });
    }
  });

  const f = $('form'), meine = ansicht;
  let aufnahme = null;
  const kategorieWahl = () => { const neu = f.kategorie.value === '+'; $('#neueKategorie').hidden = !neu; f.kategorieNeu.required = neu; };
  f.kategorie.onchange = kategorieWahl; kategorieWahl();

  const schnitt = () => {
    const beginn = +f.beginn.value;
    f.laenge.max = Math.max(1, Math.min(MAX_SEKUNDEN, Math.ceil((aufnahme.duration - beginn) * 2) / 2));
    $('#beginnText').textContent = `${zeit(beginn)}.${Math.floor(beginn * 10 % 10)}`;
    $('#laengeText').textContent = `${String(+f.laenge.value).replace('.', ',')} Sekundä`;
  };
  f.beginn.oninput = f.laenge.oninput = () => { vorschauStopp(); schnitt(); };
  f.datei.onchange = async () => {
    const datei = f.datei.files[0];
    vorschauStopp(); aufnahme = null; $('#schnitt').hidden = true;
    if (!datei) return;
    const speichern = $('[data-speichern]');
    speichern.disabled = true;
    try {
      if (datei.size > 60e6) throw new Error('Die Datei isch z’gross. Möglich sind höchschtens 60 MB.');
      const gelesen = await dekodiere(datei);
      if (meine !== ansicht) return;
      aufnahme = gelesen;
      f.beginn.max = Math.max(0, Math.floor((aufnahme.duration - 1) * 10) / 10);
      f.beginn.value = 0; f.laenge.max = MAX_SEKUNDEN; f.laenge.value = Math.min(10, Math.ceil(aufnahme.duration * 2) / 2);
      schnitt();
      $('#schnitt').hidden = false;
      if (!t && !f.name.value) f.name.value = datei.name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').slice(0, 80);
    } catch (e) {
      f.datei.value = '';
      hinweis(e.message);
    } finally { speichern.disabled = false; }
  };

  f.onsubmit = e => {
    e.preventDefault();
    vorschauStopp(); stoppe();
    const name = f.name.value.trim();
    const doppelt = !t && toene.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (doppelt) return hinweis(`«${doppelt.name}» gits scho i de Lischtä. Gang detä uf de Iitrag und lad de Ton ufä.`);
    arbeite($('[data-speichern]'), aufnahme ? 'De Ton wird gspeicherät …' : 'Wird gspeicherät …', async () => {
      const daten = {
        id: t?.id, name, kategorie: f.kategorie.value === '+' ? f.kategorieNeu.value : f.kategorie.value, alter: +f.alter.value,
        stufe: +f.stufe.value, jahrzehnt: f.jahrzehnt.value, schweiz: f.schweiz.checked, falsch: $$('[name=falsch]', f).map(x => x.value), wissen: f.wissen.value
      };
      if (aufnahme) {
        const mp3 = await alsMp3(aufnahme, +f.beginn.value, +f.laenge.value);
        daten.daten = mp3.daten; daten.dauer = mp3.dauer;
      }
      const { ton } = await server('speichern', daten);
      const i = toene.findIndex(x => x.id === ton.id);
      if (i < 0) toene.push(ton); else toene[i] = ton;
      merke.setze('toene', toene);
      if (meine !== ansicht) return;
      hinweis(`«${ton.name}» isch gspeicherät.`);
      fertig();
    });
  };
}

/* ===== Ton zuschneiden ===== */
let audio, quelle;
const audioKontext = () => audio ||= new (window.AudioContext || window.webkitAudioContext)();
async function dekodiere(datei) {
  try { return await audioKontext().decodeAudioData(await datei.arrayBuffer()); }
  catch { throw new Error('Die Datei lat sich nöd läsä. Am beschtä klappät MP3.'); }
}
function vorschauStopp() { try { quelle?.stop(); } catch { /* lief nicht */ } quelle = null; }
function vorschau(aufnahme, beginn, laenge) {
  const lief = !!quelle;
  vorschauStopp();
  if (lief || !aufnahme) return;
  const k = audioKontext();
  k.resume();
  const q = quelle = k.createBufferSource();
  q.buffer = aufnahme; q.connect(k.destination); q.start(0, beginn, laenge);
  q.onended = () => { if (quelle === q) quelle = null; };
}

/** Schneidet aus, bringt auf gleiche Lautstärke, blendet kurz ein und aus und macht ein MP3 daraus. */
async function alsMp3(aufnahme, beginn, laenge) {
  await ladeMp3Teil();
  const rate = 44100, dauer = Math.min(laenge, aufnahme.duration - beginn);
  const offline = new OfflineAudioContext(1, Math.max(1, Math.round(dauer * rate)), rate);
  const q = offline.createBufferSource();
  q.buffer = aufnahme; q.connect(offline.destination); q.start(0, beginn, dauer);
  const werte = (await offline.startRendering()).getChannelData(0);
  let spitze = 0;
  for (const v of werte) spitze = Math.max(spitze, Math.abs(v));
  if (spitze < 0.001) throw new Error('I dem Usschnitt ghört mer nüt.');
  const faktor = Math.min(0.9 / spitze, 8), blende = Math.min(rate * 0.02, werte.length / 2);
  const pcm = Int16Array.from(werte, (v, i) => v * faktor * Math.min(1, i / blende, (werte.length - i) / blende) * 32767);
  const kodierer = new lamejs.Mp3Encoder(1, rate, 128), teile = [];
  for (let i = 0; i < pcm.length; i += 1152) teile.push(new Uint8Array(kodierer.encodeBuffer(pcm.subarray(i, i + 1152))));
  teile.push(new Uint8Array(kodierer.flush()));
  const url = await new Promise((ja, nein) => { const l = new FileReader(); l.onload = () => ja(l.result); l.onerror = nein; l.readAsDataURL(new Blob(teile)); });
  return { daten: url.slice(url.indexOf(',') + 1), dauer };
}
let mp3Teil;
const ladeMp3Teil = () => mp3Teil ||= new Promise((ja, nein) => {
  const s = document.createElement('script');
  s.src = 'mp3.js'; s.onload = ja;
  s.onerror = () => { mp3Teil = null; nein(new Error('En Teil vo de App fählt. Bitte s Internet prüefä.')); };
  document.head.append(s);
});

/* ===== Konto ===== */

/** Entfernt Töne, die inzwischen gelöscht oder ersetzt wurden. */
async function vorratAufraeumen() {
  await vorratLesen();
  const gueltig = new Set(mitTon().map(tonAdresse)), vorrat = await tonVorrat();
  for (const a of [...aufGeraet]) if (!gueltig.has(a)) { await vorrat.delete(a); aufGeraet.delete(a); }
}
function zeigeKonto() {
  zeige(`${leiste('Konto', zurueckKnopf())}
    <div class="karte"><h2>${sicher(ich.name)}</h2><p class="leise">${ich.admin ? 'Du verwaltisch Grüüsch und Logins.' : 'Viel Spass bim Spielä!'}</p>
      <button class="knopf still" data-tu="raus">Abmäldä</button></div>
    ${ich.admin && !(ich.stand >= BUZZER_STAND) ? '<div class="karte"><h2>Google-Skript aktualisierä</h2><p>De Buzzer gaht erscht, wänn i Apps Script de neu Code bereitgstellt isch.</p></div>' : ''}
    <div class="karte"><h2>Tön uf dem Grät</h2><p class="leise" id="offlineStand">Wird prüeft …</p>
      <button class="knopf still" data-tu="alleLaden" hidden>Alli Tön ladä</button>
      <button class="knopf text" data-tu="toeneWeg" hidden>Tön vom Grät entfernä</button></div>
    ${ich.admin ? `<div class="karte"><h2>Familie</h2><div class="liste" id="logins"><p class="leise">Wird gladä …</p></div></div>
    <form class="karte" id="neu"><h2>Neus Login</h2>
      <label>Name<input name="name" maxlength="30" autocomplete="off" required></label>
      <label>Passwort <span class="leise">(mindeschtens 8 Zeichä)</span><input name="passwort" minlength="8" autocomplete="off" autocapitalize="none" required></label>
      <button class="knopf">Login erstellä</button></form>` : ''}
    <form class="karte" id="passwort"><h2>Mis Passwort änderä</h2>
      <label>Bisherigs Passwort<input name="alt" type="password" autocomplete="current-password" required></label>
      <label>Neus Passwort <span class="leise">(mindeschtens 8 Zeichä)</span><input name="neu" type="password" minlength="8" autocomplete="new-password" required></label>
      <button class="knopf still">Passwort änderä</button></form>`, {
    zurueck: zeigeStart,
    raus: () => { if (!offen().length || confirm('Es paar Ergebnis sind nonig überträit. Si bliibed uf dem Grät, bis di wieder aamäldisch. Trotzdem abmäldä?')) abmelden(); },
    toeneWeg: async () => {
      if (!confirm('Alli Tön vo dem Grät entfernä? Im Google Drive bliibed si. Zum Spielä werded si wieder gladä, defür bruuchts Internet.')) return;
      if (window.caches) await caches.delete('wtd-toene');
      aufGeraet.clear();
      if (meine !== ansicht) return;
      offlineStand();
      hinweis('D Tön sind entfernt.');
    },
    alleLaden: async k => {
      k.disabled = true;
      navigator.storage?.persist?.().catch(() => {});
      const warten = mitTon().filter(t => !aufGeraet.has(tonAdresse(t)));
      let fehler = null;
      await Promise.all([1, 2, 3].map(async () => {
        while (warten.length && !fehler) {
          try { await tonHolen(warten.shift()); } catch (e) { fehler = e; }
          if (meine === ansicht) offlineStand();
        }
      }));
      if (meine !== ansicht) return;
      k.disabled = false;
      hinweis(fehler ? fehler.message : 'Alli Tön sind uf dem Grät.');
    },
    sperren: k => arbeite(k, '…', async () => { await server('loginAktiv', { name: k.dataset.name, aktiv: k.dataset.aktiv !== 'ja' }); await logins(); }),
    neuesPasswort: k => {
      const passwort = prompt(`Neus Passwort für ${k.dataset.name} (mindeschtens 8 Zeichä):`);
      if (passwort) arbeite(k, '…', async () => { await server('loginPasswort', { name: k.dataset.name, passwort }); hinweis('Passwort gänderet.'); });
    }
  });
  const meine = ansicht;
  async function offlineStand() {
    const alle = mitTon(), da = alle.filter(t => aufGeraet.has(tonAdresse(t))).length;
    $('[data-tu=alleLaden]').hidden = da === alle.length;
    $('[data-tu=toeneWeg]').hidden = !da;
    const mb = (await belegt() / 1e6).toFixed(1).replace('.', ',');
    if (meine !== ansicht) return;
    $('#offlineStand').innerHTML = !alle.length ? 'Es git no kei Tön.' : `<b>${da} vo ${alle.length} Tön · ${mb} MB</b><br>${da === alle.length ? 'Du chasch ohni Internet spielä.' : 'Lad alli, solang WLAN häsch, dänn chasch au ohni Internet spielä.'}`;
  }
  vorratAufraeumen().then(() => { if (meine === ansicht) offlineStand(); });
  async function logins() {
    const r = await server('logins');
    if (meine !== ansicht) return;
    $('#logins').innerHTML = r.logins.filter(l => l.name !== ich.name).map(l => `<div class="eintrag" style="flex-wrap:wrap"><span>${sicher(l.name)}${l.aktiv ? '' : ' <span class="leise">(gsperrt)</span>'}</span>
      <button class="knopf still klein" data-tu="neuesPasswort" data-name="${sicher(l.name)}">Passwort</button><button class="knopf still klein" data-tu="sperren" data-name="${sicher(l.name)}" data-aktiv="${l.aktiv ? 'ja' : ''}">${l.aktiv ? 'Sperrä' : 'Freigä'}</button></div>`).join('')
      || '<p class="leise">No kei wieteri Logins.</p>';
  }
  if (ich.admin) {
    logins().catch(e => { if (meine === ansicht) $('#logins').innerHTML = `<p class="leise">${sicher(e.message)}</p>`; });
    $('#neu').onsubmit = e => {
      e.preventDefault();
      const f = e.target;
      arbeite($('.knopf', f), 'Än Momänt …', async () => { await server('loginNeu', { name: f.name.value, passwort: f.passwort.value }); f.reset(); hinweis('Login erstellt.'); await logins(); });
    };
  }
  $('#passwort').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    arbeite($('.knopf', f), 'Än Momänt …', async () => {
      const r = await server('passwort', { alt: f.alt.value, neu: f.neu.value });
      ich = { ...ich, ausweis: r.ausweis }; merke.setze('ich', ich);
      f.reset(); hinweis('Passwort gänderet.');
    });
  };
}

/* ===== Los ===== */
if (!/^https?:\/\/.+/.test(SERVER)) {
  zeige(`${welle()}<h1>Was tönt da?</h1><div class="karte" style="margin-top:20px"><h2>Fascht fertig</h2><p>I de Datei «config.js» fählt no d Web-App-URL us Google Apps Script.</p></div>`);
} else if (!ich) {
  zeigeLogin();
} else {
  vorratLesen().catch(() => {}).then(() => {
    zeigeStart();
    const anfang = ansicht, vorher = JSON.stringify([toene, ich]);
    listeHolen().then(() => { if (ansicht === anfang && JSON.stringify([toene, ich]) !== vorher) zeigeStart(); })
      .catch(e => { if (e.netz && ansicht === anfang) zeigeStart(); });
  });
}
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
