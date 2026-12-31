// Gli indicatori del giorno: ricorrenze, anniversario storico, stagione, lutto o grave crisi nazionale.
// Il motore li scrive nell'edizione; è il sito a decidere quale vince e che cosa disegnare.
// Il compleanno e le abitudini di chi legge non passano da qui: restano sul suo telefono.

const fs = require('fs');
const path = require('path');
const leggi = nome => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, nome), 'utf8')); } catch (err) { console.warn(`${nome} non letto: ${err.message}`); return null; } };

const G = 86400000;
const utc = (a, m, g) => Date.UTC(a, m - 1, g);
const iso = ms => new Date(ms).toISOString().slice(0, 10);

// Pasqua gregoriana (algoritmo di Meeus/Jones/Butcher)
function pasqua(a) {
  const x = a % 19, b = Math.floor(a / 100), c = a % 100, d = b >> 2, e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * x + b - d - g + 15) % 30, i = c >> 2, k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((x + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return utc(a, Math.floor(n / 31), (n % 31) + 1);
}

// ---------- Ricorrenze: calendario-<nazione>.json ----------
// tipo: memoria (sobria, niente disegni), festa, civile, curiosa. La prima della lista è quella che conta:
// una curiosa viene sempre dopo le altre e sparisce nei giorni di lutto.
const PRECEDENZA = ['memoria', 'festa', 'civile', 'curiosa'];
function ricorrenze(dataISO, nazione = 'it') {
  const c = leggi(`calendario-${nazione}.json`);
  return ((c && c.ricorrenze) || []).filter(x => (x.date ? x.date.includes(dataISO) : x.data === dataISO.slice(5)))
    .sort((a, b) => PRECEDENZA.indexOf(a.tipo) - PRECEDENZA.indexOf(b.tipo) || !!b.date - !!a.date)
    .map(({ titolo, tipo, tema, motivo, fonte }) => ({ nome: titolo, tipo, tema, motivo, fonte }));
}

// ---------- Anniversario storico, per i giorni senza ricorrenze: anniversari-<nazione>.json ----------
// I fatti sono scelti e controllati prima, mai scritti dall'AI. Preferisce gli anniversari tondi e un tema diverso da ieri.
// "escluso" serve per Accadde oggi: un fatto diverso dall'anniversario del giorno
function anniversario(dataISO, { nazione = 'it', temaIeri = '', gia = [], escluso = '' } = {}) {
  const f = leggi(`anniversari-${nazione}.json`), anno = Number(dataISO.slice(0, 4));
  const lista = (f && f.giorni[dataISO.slice(5)]) || [];
  const punti = (x, i) => {
    const n = anno - x.anno;
    return (n % 100 === 0 ? 6 : n % 50 === 0 ? 5 : n % 25 === 0 ? 4 : n % 10 === 0 ? 2 : 0) - i * 0.8 - (x.tema === temaIeri ? 2 : 0) - (gia.includes(x.motivo) ? 3 : 0);
  };
  const scelto = lista.map((x, i) => [punti(x, i), x]).filter(([, x]) => x.anno < anno && x.motivo !== escluso).sort((a, b) => b[0] - a[0])[0];
  if (!scelto) return null;
  const { voce, fonte, ...x } = scelto[1];
  return { ...x, anni: anno - x.anno, voce, fonte: { nome: 'Wikipedia', url: fonte, licenza: 'CC BY-SA 4.0', licenza_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it', modifiche: 'testo adattato' }, discesa: [{ livello: 'spiegazione', testo: x.motivo, generato: false }] };
}

// Stagione astronomica: formula di Meeus per equinozi e solstizi (2000-3000), errore di pochi minuti
const STAGIONI = [
  ['primavera', [2451623.80984, 365242.37404, 0.05169, -0.00411, -0.00057]], ['estate', [2451716.56767, 365241.62603, 0.00325, 0.00888, -0.0003]],
  ['autunno', [2451810.21715, 365242.01767, -0.11575, 0.00337, 0.00078]], ['inverno', [2451900.05952, 365242.74049, -0.06223, -0.00823, 0.00032]],
];
const giornoRoma = ms => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', dateStyle: 'short' }).format(new Date(ms));
function iniziStagioni(a) {
  const y = (a - 2000) / 1000;
  return STAGIONI.map(([nome, c]) => [nome, giornoRoma((c.reduce((s, k, i) => s + k * y ** i, 0) - 2440587.5) * G - 70000)]);
}
function stagione(dataISO) {
  let ora = ['inverno', ''];
  for (const s of iniziStagioni(Number(dataISO.slice(0, 4)))) if (s[1] <= dataISO) ora = s;
  return { nome: ora[0], ...(ora[1] === dataISO ? { primo_giorno: true } : {}) };
}

// ---------- Lutto o grave crisi nazionale ----------
// Prudente per scelta: un falso lutto è peggio di un lutto mancato. Tutte le condizioni devono valere insieme.
const TESTATE_MINIME = 3, MORTI_MINIMI = 10;
const ESTERO = /(?<![\p{L}])(afghan|albania|algeria|argentin|austria|belg|brasil|bulgari|canad|cile|cina|cines|colombia|congo|corea|cuba|croazi|crans|dubai|egitt|filippin|franc|gaza|german|giappon|grecia|greco|hong kong|india|indonesi|inghilterra|iran|iraq|irland|israel|kenya|kiev|kyiv|leban|liban|libia|londra|madrid|marocc|messic|mosca|myanmar|nepal|nigeri|olanda|pakistan|parigi|perù|poloni|portogall|regno unito|romania|russ|serbi|siri[aî]|somali|spagn|stati uniti|sudan|svezia|svizzer|thailand|tunisi|turchi|ucrain|ungheri|usa|venezuel|vietnam|yemen)/iu;
// Ricordi, processi, statistiche e modi di dire non sono la notizia del giorno
const NON_OGGI = /(anniversari|anni fa|anni dopo|commemora|ricord[aoi]|memoria|process[oi]|sentenz|condann|assolt|appello|risarciment|inchiesta sul|film|serie tv|documentari|libro|esercitazion|simulazion|rischi|ipotesi|allarme|se ci fosse|come un|bilancio dell'anno|nel 20\d\d|sul lavoro|sulle strade|stradali|calcio|squadra|tifosi|niente|nessun|non (è|ci sarà|sarà)|chied|chiest|propo|polemic|fake|bufala)/iu;
const LUTTO = /(?<![\p{L}])lutto nazionale(?![\p{L}])/iu;
const ISTITUZIONI = /(consiglio dei ministri|palazzo chigi|governo|premier|quirinale|presidente della repubblica|in italia|mezz'asta)/iu;
const DISASTRO = /(?<![\p{L}])(strage|terremoto|sisma|attentat[oi]|alluvione|crollo|crollat[oa]|esplosione|deraglia\p{L}*|naufragio|valanga|incendio|disastro)(?![\p{L}])/iu;
const vittime = t => { const m = t.match(/(?<![\p{L}\d.,])(\d{1,3}(?:\.\d{3})?|decine di|centinaia di)\s+(?:i\s+)?(?:mort[ie]|vittime)(?![\p{L}])/iu); return !m ? 0 : /decine/i.test(m[1]) ? 20 : /centinaia/i.test(m[1]) ? 200 : Number(m[1].replace('.', '')); };

const pulito = i => ({ ...i, title: String(i.title || '').replace(/[’`]/g, "'") });
const testate = l => new Set(l.map(i => String(i.nome || '').toLowerCase().replace(/^www\.|\.(it|com)$/g, '').trim()).filter(Boolean)).size;
const fonti = l => l.slice(0, 4).map(i => ({ nome: i.nome, url: i.link }));

// prima = titoli di prima pagina; italia = titoli della sezione Italia; stessaNotizia(a, b) confronta due titoli
function lutto(prima, italia, stessaNotizia, quante = 10) {
  const buoni = l => (l || []).map(pulito).filter(i => !ESTERO.test(i.title) && !NON_OGGI.test(i.title));
  const p = buoni(prima), it = buoni(italia);
  const tutti = [...p, ...it.filter(x => !p.some(y => y.link === x.link))];

  const dichiarato = tutti.filter(i => LUTTO.test(i.title));
  // almeno 3 testate, almeno una in prima pagina, almeno un titolo che nomina le istituzioni italiane
  if (testate(dichiarato) >= TESTATE_MINIME && p.some(i => LUTTO.test(i.title)) && dichiarato.some(i => ISTITUZIONI.test(i.title)))
    return { tipo: 'lutto', motivo: 'Lutto nazionale', fonti: fonti(dichiarato) };

  // una tragedia in Italia: tra le prime 10 notizie, anche nella sezione Italia, 10 o più vittime confermate da 3 testate
  const gravi = tutti.filter(i => DISASTRO.test(i.title) && vittime(i.title) >= MORTI_MINIMI);
  for (const capo of (prima || []).slice(0, quante).map(pulito).filter(i => gravi.some(g => g.link === i.link))) {
    const gruppo = gravi.filter(i => i.link === capo.link || stessaNotizia(capo.title, i.title));
    if (testate(gruppo) >= TESTATE_MINIME && gruppo.some(i => it.some(x => x.link === i.link || stessaNotizia(x.title, i.title))) && it.some(x => x.link === capo.link || stessaNotizia(x.title, capo.title)))
      return { tipo: 'crisi', motivo: 'Una tragedia colpisce il Paese', fonti: fonti(gruppo) };
  }
  return null;
}

// Comando a mano, dalla variabile LUTTO di GitHub: "no" lo spegne; una data, seguita se vuoi da una frase, lo accende solo quel giorno.
function comando(dataISO, valore) {
  const v = String(valore || '').trim();
  if (v.toLowerCase() === 'no') return { deciso: true, valore: null };
  if (v.startsWith(dataISO)) return { deciso: true, valore: { tipo: 'lutto', motivo: v.slice(10).replace(/^[\s:,–-]+/, '').slice(0, 140) || 'Giorno di lutto', manuale: true } };
  return { deciso: false };
}

function indicatori(dataISO, segnale) {
  const r = ricorrenze(dataISO).filter(x => !segnale || x.tipo !== 'curiosa');
  return { ...(r.length ? { ricorrenze: r } : {}), stagione: stagione(dataISO), ...(segnale ? { lutto: segnale } : {}) };
}

module.exports = { pasqua, ricorrenze, anniversario, iniziStagioni, stagione, lutto, comando, indicatori };
