'use strict';
/* Was tönt da? Schwiizer Soundquiz – App, Stufe 3: Rangliste, Favoriten, offline */

const $ = (auswahl, in_ = document) => in_.querySelector(auswahl);
const $$ = (auswahl, in_ = document) => [...in_.querySelectorAll(auswahl)];
const app = $('#app');
const STAND = 3; // so viel muss das Google-Skript können
const FRAGEN = 10, PUNKTE = 100, MAX_SEKUNDEN = 30;
const ALTER = [6, 8, 10, 12, 14, 16, 18];
const STUFEN = ['einfach', 'mittel', 'schwierig'];
const JAHRZEHNTE = ['70er', '80er', '90er', '2000er', 'heute'];
const alterText = a => a >= 18 ? 'Erwachsene' : `ab ${a} Jahren`;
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
let netzDa = navigator.onLine; // auch falsch, wenn zwar Empfang da ist, aber nichts ankommt
async function server(was, daten = {}) {
  let antwort;
  const abbruch = new AbortController(), uhr = setTimeout(() => abbruch.abort(), 60000);
  try {
    const r = await fetch(SERVER, { method: 'POST', body: JSON.stringify({ ...daten, was, ausweis: ich?.ausweis }), signal: abbruch.signal });
    antwort = await r.json();
    netzDa = true;
  } catch {
    const e = new Error(navigator.onLine ? 'Der Server antwortet nicht. Bitte nochmals versuchen.' : 'Du bist gerade offline.');
    e.netz = true;
    netzDa = false;
    throw e;
  } finally { clearTimeout(uhr); }
  if (antwort.ok) return antwort;
  if (antwort.abgemeldet && ich) abmelden();
  throw new Error(antwort.meldung || 'Etwas hat nicht geklappt.');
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
const HOEHEN = [18, 90, 48, 72, 58, 42, 52, 22, 18, 20, 38, 42, 40, 84, 38, 66, 100, 62, 66, 68, 40, 52, 32, 18, 28, 44, 34, 62, 36, 88, 18];
const welle = () => `<div class="welle" aria-hidden="true">${HOEHEN.map((h, i) => `<i class="${i > 11 && i < 20 ? 'w' : ''}" style="--h:${h};--n:${i % 9}"></i>`).join('')}</div>`;
const leiste = (titel, links = '', rechts = '') => `<header class="leiste">${links || '<span></span>'}<span>${sicher(titel)}</span>${rechts || '<span></span>'}</header>`;
const zurueckKnopf = (text = 'Zurück') => `<button class="symbol" data-tu="zurueck" aria-label="${text}">${symbol('zurueck')}</button>`;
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
function zeige(html, tu = {}) {
  ansicht++;
  stoppe(); vorschauStopp();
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
  spieler.play().catch(e => { if (e.name !== 'AbortError') hinweis(e.name === 'NotAllowedError' ? 'Bitte nochmals antippen.' : 'Der Ton lässt sich nicht abspielen.'); });
}
for (const was of ['play', 'pause', 'ended']) spieler.addEventListener(was, () => {
  const laeuft = !spieler.paused && !spieler.ended;
  app.classList.toggle('spielt', laeuft);
  const knopf = $('.abspielen');
  if (knopf) { knopf.innerHTML = symbol(laeuft ? 'stopp' : 'spiel'); knopf.setAttribute('aria-label', laeuft ? 'Stoppen' : 'Geräusch abspielen'); }
});

/* ===== Login ===== */
function zeigeLogin() {
  zeige(`${welle()}<h1>Was tönt da?</h1><p class="motto">Schwiizer Soundquiz</p>
    <form class="karte">
      <h2>Anmelden</h2>
      <label>Name<input name="name" autocomplete="username" autocapitalize="words" required></label>
      <label>Passwort<input name="passwort" type="password" autocomplete="current-password" required></label>
      <button class="knopf">Anmelden</button>
    </form>`);
  $('form').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    arbeite($('.knopf', f), 'Einen Moment …', async () => {
      const r = await server('anmelden', { name: f.name.value, passwort: f.passwort.value });
      ich = { ausweis: r.ausweis, name: r.name, admin: r.admin };
      merke.setze('ich', ich);
      await listeHolen();
      zeigeStart();
    });
  };
}

/* ===== Spielmodi ===== */
// art: wahl = vier Antworten, offen = Lösung aufdecken. gruppe: solo, duell, teams, party
const VERGANGEN = ['70er', '80er', '90er', '2000er'];
const MODI = [
  { id: 'klassisch', name: 'Klassisch', text: 'Ein Geräusch und vier Antworten', art: 'wahl', gruppe: 'solo' },
  { id: 'frei', name: 'Freies Raten', text: 'Anhören, raten und Lösung aufdecken', art: 'offen', gruppe: 'solo' },
  { id: 'blitz', name: 'Blitzrunde', text: '10 Geräusche, je 10 Sekunden Zeit', art: 'wahl', gruppe: 'solo', zeit: 10 },
  { id: 'duell', name: 'Duell', text: 'Zu zweit: Wer erkennt es zuerst?', art: 'wahl', gruppe: 'duell' },
  { id: 'team', name: 'Teamduell', text: '2 bis 6 Teams raten abwechselnd', art: 'wahl', gruppe: 'teams' },
  { id: 'experte', name: 'Expertenmodus', text: 'Du hörst nur 3 Sekunden', art: 'wahl', gruppe: 'solo', kurz: 3 },
  { id: 'nostalgie', name: 'Nostalgierunde', text: 'Nur Geräusche vergangener Jahrzehnte', art: 'wahl', gruppe: 'solo', nur: t => VERGANGEN.includes(t.jahrzehnt) },
  { id: 'schwiiz', name: 'Schwiizer Runde', text: 'Nur typisch schweizerische Geräusche', art: 'wahl', gruppe: 'solo', nur: t => t.schweiz },
  { id: 'querbeet', name: 'Querbeet', text: 'Bunt gemischt aus allen Kategorien', art: 'wahl', gruppe: 'solo', alles: true },
  { id: 'party', name: 'Party-Modus', text: 'Alle raten gemeinsam, ohne Vorgaben', art: 'offen', gruppe: 'party' }
];
// In die Rangliste kommen Modi, in denen eine Person allein aus vier Antworten wählt.
const zaehlt = m => m.gruppe === 'solo' && m.art === 'wahl';
const GRUPPEN = {
  duell: { titel: 'Wer spielt?', wort: 'Spieler', von: 2, bis: 2 },
  teams: { titel: 'Welche Teams?', wort: 'Team', von: 2, bis: 6 },
  party: { titel: 'Wer rät mit?', wort: 'Spieler', von: 2, bis: 8 }
};
const mitTon = () => toene.filter(t => t.ton);
/** Ohne Internet nur, was auf dem Gerät liegt. */
const spielbar = () => netzDa && navigator.onLine ? mitTon() : mitTon().filter(t => aufGeraet.has(tonAdresse(t)));
const kategorien = (liste = toene) => [...new Set(liste.map(t => t.kategorie))];

function zeigeStart() {
  const da = spielbar();
  zeige(`${leiste('Schwiizer Soundquiz', '', `<button class="symbol" data-tu="konto" aria-label="Konto">${symbol('konto')}</button>`)}
    ${welle()}<h1>Was tönt da?</h1><p class="motto">Lose. Rate. Staune.</p>
    ${da.length ? `<div class="modi">${MODI.map(m => `<button class="modus" data-tu="modus" data-id="${m.id}"><b>${m.name}</b><span class="leise">${m.text}</span></button>`).join('')}</div>`
    : `<div class="karte"><h2>Noch keine Töne</h2><p class="leise">${!netzDa || !navigator.onLine ? 'Du bist offline, und auf diesem Gerät sind noch keine Töne gespeichert.' : ich.admin ? 'Lade dein erstes Geräusch hoch, dann kann es losgehen.' : 'Sobald Geräusche hochgeladen sind, kannst du spielen.'}</p></div>`}
    <div class="wer" style="margin:0 0 14px"><button class="knopf still" data-tu="rang">Rangliste</button><button class="knopf still" data-tu="favoriten">Favoriten</button></div>
    ${ich.admin ? '<button class="knopf still" data-tu="verwalten">Geräusche verwalten</button>' : ''}`,
  { konto: zeigeKonto, rang: zeigeRangliste, favoriten: zeigeFavoriten, verwalten: () => zeigeVerwaltung(), modus: k => zeigeAuswahl(MODI.find(m => m.id === k.dataset.id)) });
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
        ${gruppe.bis > gruppe.von ? `<label>Anzahl<select name="anzahl">${Array.from({ length: gruppe.bis - gruppe.von + 1 }, (_, i) => i + gruppe.von).map(n => `<option ${n === gemerkt.length ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
        <div id="namen"></div></fieldset>` : ''}
      ${zaehlt(modus) ? `<div class="karte"><label>Wer spielt? <span class="leise">(für die Rangliste)</span><input name="spieler" maxlength="20" autocomplete="off" value="${sicher(merke.hole('spieler', ich.name))}"></label></div>` : ''}
      <div class="karte">
        <label>Alter<select name="alter">${ALTER.map(a => `<option value="${a}" ${a === wahl.alter ? 'selected' : ''}>${a >= 18 ? 'Erwachsene' : `Alle ${alterText(a)}`}</option>`).join('')}</select></label>
        <fieldset><legend>Schwierigkeit</legend><div class="chips" id="stufen">${STUFEN.map((s, i) => `<label class="chip"><input type="checkbox" value="${i + 1}" ${ohneStufe.has(i + 1) ? '' : 'checked'}>${s}</label>`).join('')}</div></fieldset>
        <fieldset><legend>Generation <span class="leise">(nichts gewählt = alle)</span></legend><div class="chips" id="zeiten">${zeiten.map(z => `<label class="chip"><input type="checkbox" value="${z}" ${nurZeiten.has(z) ? 'checked' : ''}>${z}</label>`).join('')}</div></fieldset>
        ${favoriten.size ? `<label class="haken"><input type="checkbox" name="nurFavoriten">Nur meine Favoriten</label>` : ''}
      </div>
      ${modus.alles ? '' : '<fieldset class="karte"><div class="reihe"><h2>Kategorien</h2><button type="button" class="knopf still klein" data-tu="alle"></button></div><div id="kategorien"></div></fieldset>'}
      <button class="knopf" data-start></button>
    </form>`, {
    zurueck: zeigeStart,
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
    if (modus.gruppe !== 'teams') return Math.min(FRAGEN, n);
    const teams = namenZahl(), runden = Math.min(Math.ceil(FRAGEN / teams), Math.floor(n / teams));
    return runden * teams;
  };
  const zaehle = () => {
    const n = fragenZahl(), knopf = $('[data-start]');
    knopf.disabled = !n;
    knopf.textContent = n ? `Spiel starten (${n} ${n === 1 ? 'Frage' : 'Fragen'})` : passend().length ? 'Zu wenige Geräusche für so viele Teams' : 'Keine passenden Geräusche';
  };
  const male = () => {
    if (!modus.alles) {
      const liste = vorKategorie(), alle = kategorien(da);
      $('#kategorien').innerHTML = alle.map(k => {
        const n = liste.filter(t => t.kategorie === k).length;
        return `<label class="kategorie ${n ? '' : 'leer'}"><input type="checkbox" value="${sicher(k)}" ${ohne.has(k) ? '' : 'checked'}><span>${sicher(k)}</span><span class="leise">${n}</span></label>`;
      }).join('') || '<p class="leise">Für diesen Modus gibt es noch keine Töne.</p>';
      const knopf = $('[data-tu=alle]');
      knopf.hidden = alle.length < 2;
      knopf.textContent = alle.some(k => ohne.has(k)) ? 'Alle' : 'Keine';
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
    starteSpiel({ modus, spieler, liste: passend(), anzahl: fragenZahl(), alter: Number(f.alter.value), namen });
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
  zeigeFrage({
    ...auswahl,
    fragen: ziehe(auswahl.liste, auswahl.anzahl), nr: 0, geladen: new Map(),
    punkte: (auswahl.namen || ['']).map(() => 0) // solo hat genau einen Eintrag
  });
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

  zeige(`${leiste(modus.name, zurueckKnopf('Spiel beenden'))}${welle()}
    <div class="karte">
      <div class="reihe"><span>Frage ${spiel.nr + 1} von ${anzahl}</span>${namen ? '' : `<span><span class="stern" aria-hidden="true">★</span> <span id="punkte">${spiel.punkte[0]}</span> Punkte</span>`}</div>
      <div id="staende">${punkteText(spiel)}</div>
      <div class="fortschritt"><i style="width:${(spiel.nr + 1) / anzahl * 100}%"></i></div>
      ${modus.gruppe === 'teams' ? `<h2 class="mitte">${sicher(namen[team])} ist dran</h2>` : ''}
      <button class="abspielen" data-tu="spielen" aria-label="Geräusch abspielen" disabled>${symbol('spiel')}</button>
      <p class="mitte leise" id="stand" aria-live="off">Ton wird geladen …</p>
      ${modus.zeit ? '<div class="fortschritt zeit"><i style="width:100%"></i></div>' : ''}
      <button class="knopf still" data-tu="nochmals" hidden>Nochmals laden</button>
      <button class="knopf text" data-tu="ueberspringen" hidden>Frage überspringen</button>
      ${duell ? `<div class="buzzer">${namen.map((n, i) => `<button class="buzz b${i}" data-tu="buzz" data-wer="${i}" disabled>${sicher(n)}</button>`).join('')}</div>` : ''}
      <h2 class="mitte" id="frage">${duell ? 'Wer es erkennt, drückt!' : 'Erkennst du das Geräusch?'}</h2>
      ${wahl ? `<div class="antworten" ${duell ? 'hidden' : ''}>${antwortenZu(t, spiel.alter).map((a, i) => `<button class="antwort" data-tu="antwort" disabled><b>${'ABCD'[i]}</b><span>${sicher(a)}</span><span></span></button>`).join('')}</div>` : ''}
      ${wahl && !duell ? '' : `<button class="knopf still" data-tu="aufdecken" disabled>${duell ? 'Niemand weiss es' : 'Lösung aufdecken'}</button>`}
      <div id="loesung" aria-live="polite"></div>
      <div id="urteil"></div>
      <button class="knopf" data-tu="weiter" hidden>${spiel.nr + 1 < anzahl ? 'Nächste Frage' : 'Zum Ergebnis'}</button>
    </div>`, {
    zurueck: () => { if (confirm('Spiel beenden?')) zeigeStart(); },
    nochmals: bereite,
    ueberspringen: () => {
      spiel.fragen.splice(spiel.nr, 1);
      if (!spiel.fragen.length) { hinweis('Kein Ton konnte geladen werden.'); return zeigeStart(); }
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
      $('#frage').textContent = `${namen[wer]}, was ist es?`;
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
    $('#stand').textContent = 'Ton wird geladen …';
    try {
      const blob = await lade(spiel, t);
      if (ansicht !== meine) return;
      lege(blob);
      $('.abspielen').disabled = false;
      $('#stand').textContent = modus.kurz ? `Antippen · nur ${modus.kurz} Sekunden` : modus.zeit ? `Antippen, dann läuft die Zeit: ${modus.zeit} Sekunden` : `Antippen zum Abspielen · ${zeit(Math.round(t.dauer))}`;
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
      $('#stand').textContent = `Noch ${Math.ceil(rest / 1000)} Sekunden`;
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
    if (stimmt) titel = `Richtig! +${PUNKTE} Punkte${fuer}`;
    else titel = `${knopf ? 'Leider nein.' : modus.zeit ? 'Zeit abgelaufen.' : ''} Richtig ist: ${sicher(t.name)}${fuer ? `<br>+${PUNKTE} Punkte${fuer}` : ''}`;
    schliesse(titel);
  }
  /** Freies Raten und Party: Lösung zeigen, dann fragen, wer sie wusste. */
  function decke() {
    $('[data-tu=aufdecken]').hidden = true;
    $('#frage').hidden = true;
    zeigeLoesung(`Das war: ${sicher(t.name)}`);
    $('#urteil').innerHTML = namen
      ? `<h3 class="mitte">Wer hat es gewusst?</h3><div class="wer">${namen.map((n, i) => `<button class="knopf still" data-tu="gewusst" data-wer="${i}">${sicher(n)}</button>`).join('')}</div><button class="knopf text" data-tu="gewusst" data-wer="">Niemand</button>`
      : '<div class="wer"><button class="knopf" data-tu="gewusst" data-wer="0">Gewusst</button><button class="knopf still" data-tu="gewusst" data-wer="">Nicht gewusst</button></div>';
    $('#urteil').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  function vergib(an) {
    if (fertig) return;
    if (an >= 0) spiel.punkte[an] += PUNKTE;
    $('#urteil').innerHTML = '';
    schliesse(`Das war: ${sicher(t.name)}${an >= 0 ? `<br>+${PUNKTE} Punkte${namen ? ` für ${sicher(namen[an])}` : ''}` : ''}`);
  }
  function zeigeLoesung(titel) {
    $('#loesung').innerHTML = `<h3>${titel}</h3>${t.wissen ? `<p class="leise">${sicher(t.wissen)}</p>` : ''}`;
  }
  function schliesse(titel) {
    fertig = true;
    clearInterval(uhr);
    if (modus.zeit) $('#stand').textContent = 'Antippen zum Nachhören';
    if (modus.kurz) $('#stand').textContent = 'Antippen für das ganze Geräusch';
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

function zeigeErgebnis(spiel) {
  const n = spiel.fragen.length;
  if (zaehlt(spiel.modus)) melde('spiel', { id: crypto.randomUUID(), datum: new Date().toISOString(), spieler: spiel.spieler, modus: spiel.modus.id, richtig: spiel.punkte[0] / PUNKTE, fragen: n });
  let inhalt;
  if (spiel.namen) {
    const rang = spiel.namen.map((name, i) => ({ name, punkte: spiel.punkte[i] })).sort((a, b) => b.punkte - a.punkte);
    const sieger = rang.filter(r => r.punkte === rang[0].punkte);
    const titel = !rang[0].punkte ? 'Diesmal keine Punkte' : sieger.length > 1 ? 'Unentschieden!' : `${sicher(rang[0].name)} gewinnt!`;
    inhalt = `<h2>${titel}</h2><div class="liste">${rang.map(r => `<div class="eintrag"><span>${1 + rang.filter(x => x.punkte > r.punkte).length}. ${sicher(r.name)}</span><b>${r.punkte}</b></div>`).join('')}</div>`;
  } else {
    const richtig = spiel.punkte[0] / PUNKTE, anteil = richtig / n;
    inhalt = `<h2>${anteil === 1 ? 'Alles richtig!' : anteil >= .7 ? 'Stark gehört!' : anteil >= .4 ? 'Gar nicht schlecht!' : 'Das war knifflig!'}</h2>
      <p class="ergebnis">${spiel.punkte[0]}</p><p class="leise">Punkte · ${richtig} von ${n} richtig</p>`;
  }
  zeige(`${leiste(spiel.modus.name)}${welle()}
    <div class="karte mitte">${inhalt}
      <button class="knopf" data-tu="nochmals">Nochmals spielen</button>
      ${zaehlt(spiel.modus) ? '<button class="knopf still" data-tu="rang">Rangliste</button>' : ''}
      <button class="knopf still" data-tu="start">Zu den Spielmodi</button>
    </div>`, { nochmals: () => starteSpiel(spiel), start: zeigeStart, rang: zeigeRangliste });
}

/* ===== Favoriten ===== */
const sternKnopf = t => `<button type="button" class="knopf still klein fav ${favoriten.has(t.id) ? 'an' : ''}" data-tu="stern" data-id="${sicher(t.id)}" aria-pressed="${favoriten.has(t.id)}">${symbol('stern')}${favoriten.has(t.id) ? 'Favorit' : 'Als Favorit merken'}</button>`;
function sternSchalten(t) {
  const an = !favoriten.has(t.id);
  an ? favoriten.add(t.id) : favoriten.delete(t.id);
  merke.setze('favoriten', [...favoriten]);
  melde('favorit', { id: t.id, an });
}
function zeigeFavoriten() {
  const liste = mitTon().filter(t => favoriten.has(t.id));
  const finde = k => toene.find(t => t.id === k.dataset.id);
  zeige(`${leiste('Favoriten', zurueckKnopf())}
    ${liste.length ? `<div class="karte"><p class="leise">Antippen zum Anhören. Beim Spielen kannst du «Nur meine Favoriten» wählen.</p><div class="liste">${liste.map(t => `<div class="eintrag"><button class="hoer" data-tu="hoeren" data-id="${sicher(t.id)}">${sicher(t.name)}<br><span class="leise">${sicher(t.kategorie)}</span></button><button class="symbol fav an" data-tu="weg" data-id="${sicher(t.id)}" aria-label="${sicher(t.name)} aus den Favoriten entfernen">${symbol('stern')}</button></div>`).join('')}</div></div>`
    : '<div class="karte"><h2>Noch keine Favoriten</h2><p class="leise">Nach jeder Auflösung kannst du ein Geräusch mit dem Stern merken.</p></div>'}`, {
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
  zeige(`${leiste('Rangliste', zurueckKnopf())}<div id="rang"><p class="mitte leise">Wird geladen …</p></div>`, { zurueck: zeigeStart });
  const meine = ansicht;
  let eintraege, alt = false;
  try {
    if (!(ich.stand >= STAND)) throw new Error('Für die Rangliste braucht es das neue Google-Skript.');
    await nachreichen();
    ({ eintraege } = await server('rangliste'));
    merke.setze('rangliste', eintraege);
  } catch (e) {
    eintraege = e.netz && merke.hole('rangliste', null); alt = true;
    if (meine === ansicht && !eintraege) $('#rang').innerHTML = `<div class="karte"><p>${sicher(e.message)}</p></div>`;
  }
  if (meine !== ansicht || !eintraege) return;
  if (!eintraege.length) { $('#rang').innerHTML = '<div class="karte"><h2>Noch keine Ergebnisse</h2><p class="leise">Spiele eine Runde, zum Beispiel Klassisch.</p></div>'; return; }
  const leute = new Map();
  for (const e of eintraege) {
    const k = e.spieler.toLowerCase(), p = leute.get(k) || { name: e.spieler, k, richtig: 0, fragen: 0, spiele: 0 };
    p.richtig += e.richtig; p.fragen += e.fragen; p.spiele += e.spiele;
    leute.set(k, p);
  }
  const rang = [...leute.values()].sort((a, b) => b.richtig - a.richtig || a.fragen - b.fragen);
  const besser = (a, b) => !b || a[0] / a[1] > b[0] / b[1] || (a[0] / a[1] === b[0] / b[1] && a[1] > b[1]);
  $('#rang').innerHTML = `${alt ? '<p class="mitte leise">Du bist offline. Das ist der letzte bekannte Stand.</p>' : ''}
    <div class="karte"><h2>Familienrangliste</h2><div class="liste">${rang.map(p => `<div class="eintrag"><span>${1 + rang.filter(x => x.richtig > p.richtig).length}. ${sicher(p.name)}<br><span class="leise">${p.spiele} ${p.spiele === 1 ? 'Spiel' : 'Spiele'} · ${Math.round(p.richtig / p.fragen * 100)} % richtig</span></span><b>${p.richtig * PUNKTE}</b></div>`).join('')}</div></div>
    <div class="karte"><h2>Rekorde</h2><label>Anzeigen<select id="wessen"><option value="">Ganze Familie</option>${rang.map(p => `<option value="${sicher(p.k)}">${sicher(p.name)}</option>`).join('')}</select></label><div class="liste" id="rekorde"></div><p class="leise">Es zählen Spiele mit mindestens 5 Fragen.</p></div>`;
  const male = () => {
    const wer = $('#wessen').value;
    $('#rekorde').innerHTML = MODI.filter(zaehlt).map(m => {
      let best = null;
      for (const e of eintraege) if (e.modus === m.id && e.best && (!wer || e.spieler.toLowerCase() === wer) && besser(e.best, best?.best)) best = e;
      return `<div class="eintrag"><span>${m.name}${best && !wer ? `<br><span class="leise">${sicher(best.spieler)}</span>` : ''}</span><b>${best ? `${best.best[0]} von ${best.best[1]}` : '–'}</b></div>`;
    }).join('');
  };
  $('#wessen').onchange = male;
  male();
}

/* ===== Verwaltung ===== */
function zeigeVerwaltung(suche = '', filter = 'alle') {
  if (!ich.admin) return zeigeStart();
  zeige(`${leiste('Geräusche', zurueckKnopf())}
    <button class="knopf" data-tu="neu">Neues Geräusch</button>
    <div class="karte" style="margin-top:14px">
      <label>Suchen<input id="suche" type="search" value="${sicher(suche)}" placeholder="z. B. Alphorn"></label>
      <label>Anzeigen<select id="filter"><option value="alle">Alle</option><option value="ohne">Ohne Ton</option><option value="mit">Mit Ton</option></select></label>
      <p class="leise">${mitTon().length} von ${toene.length} Geräuschen haben einen Ton.</p>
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
      `<button class="eintrag" data-tu="oeffnen" data-id="${sicher(t.id)}"><span>${sicher(t.name)}<br><span class="leise">${alterText(t.alter)} · ${STUFEN[t.stufe - 1]}</span></span><span class="marke ${t.ton ? 'da' : ''}">${t.ton ? 'Ton da' : 'ohne Ton'}</span></button>`).join('')}</div></section>`).join('')
      || '<p class="mitte leise">Nichts gefunden.</p>';
  };
  $('#filter').value = filter;
  $('#suche').oninput = male; $('#filter').onchange = male;
  male();
}

function zeigeFormular(t, fertig) {
  const w = t || { name: '', kategorie: '', alter: 10, stufe: 2, jahrzehnt: '', schweiz: false, falsch: [], wissen: '' };
  const alter = [...new Set([...ALTER, w.alter])].sort((a, b) => a - b);
  zeige(`${leiste(t ? 'Geräusch bearbeiten' : 'Neues Geräusch', zurueckKnopf())}
    <form>
      <div class="karte">
        <h2>Ton</h2>
        ${t?.ton ? '<button type="button" class="knopf still" data-tu="hoeren">Gespeicherten Ton anhören</button>' : ''}
        <label>${t?.ton ? 'Ton ersetzen' : 'Audiodatei wählen'} <span class="leise">(MP3, M4A oder WAV)</span><input type="file" name="datei" accept="audio/*,.mp3,.m4a,.wav"></label>
        <div id="schnitt" hidden>
          <label>Beginn: <output id="beginnText"></output><input type="range" name="beginn" min="0" step="0.1" value="0"></label>
          <label>Länge: <output id="laengeText"></output><input type="range" name="laenge" min="1" step="0.5" value="10"></label>
          <button type="button" class="knopf still" data-tu="vorschau">Ausschnitt anhören</button>
        </div>
      </div>
      <div class="karte">
        <h2>Angaben</h2>
        <label>Lösung<input name="name" maxlength="80" required value="${sicher(w.name)}"></label>
        <label>Kategorie<select name="kategorie">${kategorien().map(k => `<option ${k === w.kategorie ? 'selected' : ''}>${sicher(k)}</option>`).join('')}<option value="+">Neue Kategorie …</option></select></label>
        <label id="neueKategorie" hidden>Name der neuen Kategorie<input name="kategorieNeu" maxlength="40"></label>
        <label>Geeignet<select name="alter">${alter.map(a => `<option value="${a}" ${a === w.alter ? 'selected' : ''}>${a >= 18 ? 'nur Erwachsene' : alterText(a)}</option>`).join('')}</select></label>
        <details>
          <summary>Weitere Angaben</summary>
          <label>Schwierigkeit<select name="stufe">${STUFEN.map((s, i) => `<option value="${i + 1}" ${i + 1 === w.stufe ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
          <label>Jahrzehnt<select name="jahrzehnt"><option value="">keines</option>${JAHRZEHNTE.map(j => `<option ${j === w.jahrzehnt ? 'selected' : ''}>${j}</option>`).join('')}</select></label>
          <label class="haken"><input type="checkbox" name="schweiz" ${w.schweiz ? 'checked' : ''}>Typisch schweizerisch</label>
          <fieldset><legend>Falsche Antworten <span class="leise">(sonst wählt die App selbst)</span></legend>${[0, 1, 2].map(i => `<input name="falsch" maxlength="80" aria-label="Falsche Antwort ${i + 1}" value="${sicher(w.falsch[i] || '')}">`).join('')}</fieldset>
          <label>Wissenswertes<textarea name="wissen" maxlength="500">${sicher(w.wissen)}</textarea></label>
        </details>
      </div>
      <button class="knopf" data-speichern>Speichern</button>
      ${t ? '<button type="button" class="knopf text" data-tu="loeschen">Geräusch löschen</button>' : ''}
    </form>`, {
    zurueck: fertig,
    hoeren: k => { if (!spieler.paused) return stoppe(); arbeite(k, 'Wird geladen …', async () => { const m = ansicht, b = await tonHolen(t); if (m === ansicht) { vorschauStopp(); lege(b); umschalten(); } }); },
    vorschau: () => { stoppe(); vorschau(aufnahme, +f.beginn.value, +f.laenge.value); },
    loeschen: k => {
      if (!confirm(`«${t.name}» samt Ton löschen?`)) return;
      arbeite(k, 'Wird gelöscht …', async () => {
        await server('loeschen', { id: t.id });
        toene = toene.filter(x => x.id !== t.id); merke.setze('toene', toene);
        hinweis('Gelöscht.'); fertig();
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
    $('#laengeText').textContent = `${String(+f.laenge.value).replace('.', ',')} Sekunden`;
  };
  f.beginn.oninput = f.laenge.oninput = () => { vorschauStopp(); schnitt(); };
  f.datei.onchange = async () => {
    const datei = f.datei.files[0];
    vorschauStopp(); aufnahme = null; $('#schnitt').hidden = true;
    if (!datei) return;
    const speichern = $('[data-speichern]');
    speichern.disabled = true;
    try {
      if (datei.size > 60e6) throw new Error('Diese Datei ist zu gross. Möglich sind höchstens 60 MB.');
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
    if (doppelt) return hinweis(`«${doppelt.name}» gibt es schon in der Liste. Öffne dort den Eintrag und lade den Ton hoch.`);
    arbeite($('[data-speichern]'), aufnahme ? 'Ton wird gespeichert …' : 'Wird gespeichert …', async () => {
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
      hinweis(`«${ton.name}» ist gespeichert.`);
      fertig();
    });
  };
}

/* ===== Ton zuschneiden ===== */
let audio, quelle;
const audioKontext = () => audio ||= new (window.AudioContext || window.webkitAudioContext)();
async function dekodiere(datei) {
  try { return await audioKontext().decodeAudioData(await datei.arrayBuffer()); }
  catch { throw new Error('Diese Datei lässt sich nicht lesen. Am besten klappt MP3.'); }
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
  if (spitze < 0.001) throw new Error('In diesem Ausschnitt ist nichts zu hören.');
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
  s.onerror = () => { mp3Teil = null; nein(new Error('Ein Teil der App fehlt. Bitte Internet prüfen.')); };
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
    <div class="karte"><h2>${sicher(ich.name)}</h2><p class="leise">${ich.admin ? 'Du verwaltest Geräusche und Logins.' : 'Viel Spass beim Spielen!'}</p>
      <button class="knopf still" data-tu="raus">Abmelden</button></div>
    ${ich.admin && !(ich.stand >= STAND) ? '<div class="karte"><h2>Google-Skript aktualisieren</h2><p>Rangliste und Favoriten werden erst gespeichert, wenn in Apps Script der neue Code bereitgestellt ist.</p></div>' : ''}
    <div class="karte"><h2>Ohne Internet spielen</h2><p class="leise" id="offlineStand">Wird geprüft …</p>
      <button class="knopf still" data-tu="alleLaden" hidden>Alle Töne laden</button></div>
    ${ich.admin ? `<div class="karte"><h2>Familie</h2><div class="liste" id="logins"><p class="leise">Wird geladen …</p></div></div>
    <form class="karte" id="neu"><h2>Neues Login</h2>
      <label>Name<input name="name" maxlength="30" autocomplete="off" required></label>
      <label>Passwort <span class="leise">(mindestens 8 Zeichen)</span><input name="passwort" minlength="8" autocomplete="off" autocapitalize="none" required></label>
      <button class="knopf">Login erstellen</button></form>` : ''}
    <form class="karte" id="passwort"><h2>Mein Passwort ändern</h2>
      <label>Bisheriges Passwort<input name="alt" type="password" autocomplete="current-password" required></label>
      <label>Neues Passwort <span class="leise">(mindestens 8 Zeichen)</span><input name="neu" type="password" minlength="8" autocomplete="new-password" required></label>
      <button class="knopf still">Passwort ändern</button></form>`, {
    zurueck: zeigeStart,
    raus: () => { if (!offen().length || confirm('Einige Ergebnisse sind noch nicht übertragen. Sie bleiben auf diesem Gerät, bis du dich wieder anmeldest. Trotzdem abmelden?')) abmelden(); },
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
      hinweis(fehler ? fehler.message : 'Alle Töne sind auf diesem Gerät.');
    },
    sperren: k => arbeite(k, '…', async () => { await server('loginAktiv', { name: k.dataset.name, aktiv: k.dataset.aktiv !== 'ja' }); await logins(); }),
    neuesPasswort: k => {
      const passwort = prompt(`Neues Passwort für ${k.dataset.name} (mindestens 8 Zeichen):`);
      if (passwort) arbeite(k, '…', async () => { await server('loginPasswort', { name: k.dataset.name, passwort }); hinweis('Passwort geändert.'); });
    }
  });
  const meine = ansicht;
  function offlineStand() {
    const alle = mitTon(), da = alle.filter(t => aufGeraet.has(tonAdresse(t))).length;
    $('#offlineStand').textContent = !alle.length ? 'Es gibt noch keine Töne.' : da === alle.length ? `Alle ${da} Töne sind auf diesem Gerät. Du kannst ohne Internet spielen.` : `${da} von ${alle.length} Tönen sind auf diesem Gerät. Lade die übrigen, solange du WLAN hast.`;
    $('[data-tu=alleLaden]').hidden = da === alle.length;
  }
  vorratAufraeumen().then(() => { if (meine === ansicht) offlineStand(); });
  async function logins() {
    const r = await server('logins');
    if (meine !== ansicht) return;
    $('#logins').innerHTML = r.logins.filter(l => l.name !== ich.name).map(l => `<div class="eintrag" style="flex-wrap:wrap"><span>${sicher(l.name)}${l.aktiv ? '' : ' <span class="leise">(gesperrt)</span>'}</span>
      <button class="knopf still klein" data-tu="neuesPasswort" data-name="${sicher(l.name)}">Passwort</button><button class="knopf still klein" data-tu="sperren" data-name="${sicher(l.name)}" data-aktiv="${l.aktiv ? 'ja' : ''}">${l.aktiv ? 'Sperren' : 'Freigeben'}</button></div>`).join('')
      || '<p class="leise">Noch keine weiteren Logins.</p>';
  }
  if (ich.admin) {
    logins().catch(e => { if (meine === ansicht) $('#logins').innerHTML = `<p class="leise">${sicher(e.message)}</p>`; });
    $('#neu').onsubmit = e => {
      e.preventDefault();
      const f = e.target;
      arbeite($('.knopf', f), 'Einen Moment …', async () => { await server('loginNeu', { name: f.name.value, passwort: f.passwort.value }); f.reset(); hinweis('Login erstellt.'); await logins(); });
    };
  }
  $('#passwort').onsubmit = e => {
    e.preventDefault();
    const f = e.target;
    arbeite($('.knopf', f), 'Einen Moment …', async () => {
      const r = await server('passwort', { alt: f.alt.value, neu: f.neu.value });
      ich = { ...ich, ausweis: r.ausweis }; merke.setze('ich', ich);
      f.reset(); hinweis('Passwort geändert.');
    });
  };
}

/* ===== Los ===== */
if (!/^https?:\/\/.+/.test(SERVER)) {
  zeige(`${welle()}<h1>Was tönt da?</h1><div class="karte" style="margin-top:20px"><h2>Fast fertig</h2><p>In der Datei «config.js» fehlt noch die Web-App-URL aus Google Apps Script.</p></div>`);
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
