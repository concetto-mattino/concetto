// ============================================================
// Concètto — Controlli di qualità (usato da generate-concetto.js e generate-mercato.js)
// ============================================================
// 1. Sanità: scarta le notizie sanitarie di attualità.
// 2. Frase: il modello scrive UNA frase intera e, a parte, elenca i ritagli. È questo file
//    a tagliare la frase: così un ritaglio non può più finire appeso in fondo.
// 3. Verifica: se la risposta non va bene, si richiede al modello spiegando che cosa correggere.
// ============================================================

// Firma degli aforismi. Sono scritti dall'IA: niente autori inventati.
const FIRMA_AFORISMI = 'Concètto';

const TENTATIVI_QUALITA = 4;       // due stesure per ogni fatto, due fatti diversi; una sezione mancata si riprova una seconda volta alla fine
const G = require('./giudice.js');

// Lunghezza accettata per la frase (un po' più larga di quella chiesta al modello)
const LUNGHEZZA = {
  it: { min: 8, max: 20, ideale: 16 }, fr: { min: 20, max: 50 }, en: { min: 20, max: 50 },
  de: { min: 18, max: 46 }, ko: { min: 12, max: 36 }, ja: { min: 45, max: 150, caratteri: true },
};

// Parole con cui una frase non può finire: segno che è rimasta a metà
const FINALI_SOSPESE = {
  it: 'di a da in con su per tra fra e o ma che il lo la i gli le un uno una del della dei delle al alla ai alle dal dalla nel nella sul sulla mentre come se',
  fr: 'de à en dans par pour sur avec et ou mais que qui le la les un une des du au aux tandis comme si',
  en: 'of to in on at by for with and or but that which the a an as while if from',
  de: 'von zu in auf mit für und oder aber dass der die das ein eine den dem des während als wenn',
};

const TIPI = ['unusual', 'date', 'name', 'deepdive'];
// I sei temi colorati delle discese, in stile Trivial
const TEMI = ['geografia', 'storia', 'scienza', 'arte', 'parole', 'societa'];
const TEMA_PER_TIPO = { name: 'societa', date: 'storia', unusual: 'parole', deepdive: 'societa' };
const SEGNAPOSTO = /\b(deep\s?dive|unusual|plain)\b/i;     // etichette tecniche finite nel testo

// ---------- Notizie sanitarie di attualità: escluse da tutte le sezioni ----------
// Vale per i titoli in arrivo e per il testo finale. La storia della medicina resta possibile nel livello "storia" e nelle voci.
// Alcune parole hanno un doppio senso e passano: virus informatico, influenza di un Paese, febbre dell'oro.
const SANITA = new RegExp([
  'sanit(?:à|ari[aeio]|arie)(?![\\p{L}])', 'salute(?![\\p{L}])', 'malatti[ae]', 'malat[oaie](?![\\p{L}])', 'ammalat', 'medic[oi](?![\\p{L}])', 'farmac', 'vaccin', 'epidemi', 'pandemi', 'covid', 'contagi', 'focolai',
  'tumor', 'cancro', 'oncolog', 'infart', 'ictus', 'diabet', 'alzheimer', 'infezion', 'batteri(?:o|ci|che)?(?![\\p{L}])', 'sintom', 'terapi[ae]', 'chemioterapi', 'pronto soccorso', 'ricoverat', 'ospedalier', 'pazienti(?![\\p{L}])',
  'staminal', 'trapiant', 'midollo', 'donator[ie]\\s+di\\s+(?:sangue|organi)', 'in\\s+coma', 'prognosi',
  'virus(?!\\s+informatic)', 'influenza\\s+(?:e\\s+covid|aviaria|stagional|suina|k(?![\\p{L}]))', '(?:picco|casi|epidemia|vaccino)\\s+(?:di|d.)\\s*influenza', 'febbre\\s+(?:alta|gialla|emorragica)', 'dengue', 'morbillo', 'chirurg', 'leucemi', 'cure\\s+(?:palliativ|più|mediche|per)', 'miasteni', 'demenza', 'tachicardi',
  // titoli esteri: inglese, francese, tedesco, giapponese, coreano
  'health(?:care)?(?![\\p{L}])', 'diseases?(?![\\p{L}])', 'cancer', 'measles', 'outbreak', 'patients(?![\\p{L}])', 'santé(?![\\p{L}])', 'maladie', 'sanitaire', 'gesundheit', 'krankheit', 'krebs(?![\\p{L}])', 'impfung',
].map(x => `(?<![\\p{L}])${x}`).concat('医療|感染|健康|病気|病院|ワクチン|건강|의료|질병|감염|백신').join('|'), 'iu');
const sanitaria = t => SANITA.test(String(t || '').replace(/’/g, '\''));

// ---------- Minori riconoscibili ----------
// Le notizie su un singolo bambino o ragazzo non entrano in nessuna parte dell'edizione: nome, età e luogo insieme bastano a riconoscerlo.
// "Bambini" al plurale, "stop di 15 anni" o "14 anni fa" passano.
const MINORE = new RegExp([
  '(?:bimb[oa]|neonat[oa]|minorenne|ragazzin[oa]|figliolett[oa]|fratellin[oa]|sorellin[oa]|baby[- ](?!gang|pension|sitter))(?![\\p{L}])', 'bambin[oa](?!\\s+ges)(?![\\p{L}])', '(?:1[0-7]|[1-9])\\s?enn[ei](?![\\p{L}])',
  '(?:quattordic|quindic|sedic|diciassett|tredic|dodic|undic)enn[ei]', '(?:ragazz[oa]|student[a-z]*|figli[oa]|giovane|vittima|mort[oa]|muore|alunn[oa])[^.:;]{0,30}(?<!\\d)(?:1[0-7]|[1-9])\\s+(?:anni|mesi)(?!\\s+(?:fa|dopo|di|dalla|più))',
].map(x => `(?<![\\p{L}\\d])${x}`).join('|'), 'iu');
const PICCOLO = /(?<![\p{L}])(?:[Ii]l|[Ll]a|[Dd]el|[Dd]ella|[Aa]l|[Aa]lla)\s+piccol[oa]\s+\p{Lu}\p{Ll}+/u;      // "il piccolo Andrea"
const minore = t => MINORE.test(String(t || '')) || PICCOLO.test(String(t || ''));
// Il suicidio non si racconta: ci leggono anche le scuole. I titoli che ne parlano si scartano, il resto del fatto può restare.
const SUICIDIO = /(?<![\p{L}])(?:suicid(?!a(?![\p{L}]))|(?:mort[oa]|aggressore|omicida|si)[- ]suicida|(?:si|essersi)\s+(?:è\s+|e'\s+|sarebbe\s+)?(?:tolt[oa]|toglie|tolse)\s+la\s+vita|toglier(?:si|le|gli)?\s+la\s+vita|tolt[oa]si\s+la\s+vita)/iu;
const suicidio = t => SUICIDIO.test(String(t || ''));
// Tutto ciò che non entra mai: salute, minori, suicidi
const esclusa = t => sanitaria(t) || minore(t) || suicidio(t);

// ---------- Parole che non hanno bisogno di spiegazioni ----------
const OVVIE = new Set('capodanno natale pasqua vittoria sconfitta record primato autobus treno aereo auto macchina strada incassi incasso feriti ferito morti morte presidente governo ministro guerra pace anno mese giorno notte città paese comune festa film cinema teatro musica canzone libro attore attrice cantante artista regista premio gara partita squadra campione polizia soldi prezzo prezzi lavoro scuola studenti famiglia famiglie bambini donna uomo persone casa chiesa mare montagna neve pioggia messaggio discorso successo pubblico storia mondo italia italiano italiani italiana giornale notizia ritorno inizio fine nuovo telo'.split(' '));
const PAROLINE = new Set('un uno una il lo la i gli le l d dell dall nell sull all di del dello della dei degli delle al alla ai alle da dal dalla in nel nella su sul sulla con per e'.split(' '));
const ovvia = t => { const p = piana(t).split(/[^\p{L}\p{N}]+/u).filter(w => w && !PAROLINE.has(w)); return p.every(w => OVVIE.has(w)); };

// Maiuscole dei nomi più comuni, sbagliate a volte dalle AI
const ortografia = t => pulisci(t).replace(/(?<![\p{L}])regno Unito/gu, 'Regno Unito').replace(/(?<![\p{L}])stati Uniti/gu, 'Stati Uniti').replace(/(?<![\p{L}])unione [Ee]uropea/gu, 'Unione europea').replace(/\u2011/g, '-');

// ---------- Frase e ritagli ----------
const piana = s => String(s || '').replace(/[’‘]/g, '\'').toLowerCase();
const pulisci = s => String(s || '').replace(/\s+/g, ' ').trim();
const contaParole = s => pulisci(s).split(' ').filter(Boolean).length;

// Taglia la frase nei punti indicati dai ritagli. La somma dei pezzi è sempre la frase, identica.
function tagliaFrase(frase, ritagli, { lang = 'it', maxParole = 3, maxCaratteri = 60 } = {}) {
  const base = piana(frase);
  const senzaSpazi = lang === 'ja';
  const presi = [];
  for (const r of Array.isArray(ritagli) ? ritagli : []) {
    const testo = piana(pulisci(r && r.text)).replace(/^[\s.,;:!?]+|[\s.,;:!?]+$/g, '');
    const detail = pulisci(r && r.detail), daWiki = r && r.type === 'name' && pulisci(r.voce);
    if (!testo || !(detail || daWiki) || !TIPI.includes(r.type) || SEGNAPOSTO.test(testo)) continue;
    for (let da = base.indexOf(testo); da !== -1; da = base.indexOf(testo, da + 1)) {
      let inizio = da, fine = da + testo.length;
      if (!senzaSpazi) {
        if (/[\p{L}\p{N}]/u.test(base[inizio - 1] || '') || (lang !== 'ko' && /[\p{L}\p{N}]/u.test(base[fine] || ''))) continue;
        while (inizio > 0 && !/\s/.test(base[inizio - 1])) inizio--;      // "Inter" diventa "dell'Inter"
        while (fine < base.length && !/\s/.test(base[fine])) fine++;
        while (fine > inizio && /[.,;:!?)]/.test(base[fine - 1])) fine--;  // la punteggiatura resta fuori
      }
      const pezzo = frase.slice(inizio, fine);
      if ((!senzaSpazi && contaParole(pezzo) > maxParole) || pezzo.length > maxCaratteri) break;
      if (presi.some(p => inizio < p.fine && fine > p.inizio)) continue;
      const contesto = pulisci(r.contesto), voce = pulisci(r.voce);
      const discesa = [{ livello: 'spiegazione', testo: detail, generato: true }];
      if (contesto) discesa.push({ livello: 'contesto', testo: contesto, generato: true });
      presi.push({ inizio, fine, type: r.type, detail, tema: TEMI.includes(r.tema) ? r.tema : TEMA_PER_TIPO[r.type], discesa, ...(voce ? { wiki: voce } : {}) });
      break;
    }
    if (presi.length >= 6) break;
  }
  presi.sort((a, b) => a.inizio - b.inizio);
  const segments = [];
  let pos = 0;
  for (const p of presi) {
    if (p.inizio > pos) segments.push({ text: frase.slice(pos, p.inizio), type: 'plain' });
    segments.push({ text: frase.slice(p.inizio, p.fine), type: p.type, detail: p.detail, tema: p.tema, discesa: p.discesa, ...(p.wiki ? { wiki: p.wiki } : {}) });
    pos = p.fine;
  }
  if (pos < frase.length) segments.push({ text: frase.slice(pos), type: 'plain' });
  return segments;
}

// ---------- Numeri: ogni cifra scritta deve comparire nei titoli (o nella data di oggi) ----------
const numeri = s => (String(s || '').match(/\d+(?:[.,]\d+)*/g) || []).map(n => n.replace(/[.,]/g, ''));
function numeriInventati(testo, ammessi) {
  return numeri(testo).filter(n => !ammessi.has(n) && !ammessi.has(n.replace(/(000)+$/, '')));
}

// Controlla la risposta. Restituisce { out, gravi, lievi }: con motivi gravi non si pubblica.
function esamina(raw, items, { lang = 'it', maxCaratteri = 60, oggi = '' } = {}) {
  let p;
  try { p = G.leggiJson(raw); } catch (err) { return { out: null, gravi: [`JSON non valido (${err.message})`], lievi: [] }; }
  const gravi = [], lievi = [];

  let frase = ortografia(p.frase);
  if (!frase) return { out: null, gravi: ['manca il campo "frase"'], lievi };
  if (!/[.!?…。！？][»”"')]*$/.test(frase)) frase += lang === 'ja' ? '。' : '.';

  const L = LUNGHEZZA[lang] || LUNGHEZZA.it;
  const n = L.caratteri ? frase.length : contaParole(frase);
  if (n < L.min || n > L.max) gravi.push(`"frase" è lunga ${n} ${L.caratteri ? 'caratteri' : 'parole'}: deve stare tra ${L.min} e ${L.max}`);
  else if (L.ideale && n > L.ideale) lievi.push(`"frase" ha ${n} parole: accorciala a ${L.ideale} al massimo e sposta il resto in "approfondimento"`);

  const ultima = piana(frase).replace(/[^\p{L}\p{N}']+$/u, '').split(/[\s']+/).pop();
  if ((FINALI_SOSPESE[lang] || '').split(' ').includes(ultima)) gravi.push(`"frase" si interrompe su "${ultima}"`);

  // due frasi invece di una (le sigle come "U.S." e le abbreviazioni corte non contano)
  const interna = lang === 'ja' ? /。(?=.)/ : /[\p{L}\p{N}]{4,}[»”"')]*[.!?…]\s+[«“"']?\p{Lu}/u;
  if (interna.test(frase)) gravi.push('"frase" contiene più di una frase');

  let aforisma = ortografia(p.aforisma).replace(/^[«“"]+|[»”"]+$/g, '');
  const approfondimento = ortografia(p.approfondimento);
  if (!approfondimento) gravi.push('manca "approfondimento"');
  if ([frase, aforisma, approfondimento].some(t => SEGNAPOSTO.test(t))) gravi.push('nel testo sono finite etichette tecniche (deepdive, unusual, plain)');

  if ([frase, aforisma, approfondimento, p.gancio].some(sanitaria)) gravi.push('il testo parla di salute o sanità di attualità: scegli un\'altra notizia dell\'elenco');

  if ([frase, aforisma, approfondimento, p.gancio].some(minore)) gravi.push('il testo parla di un bambino o ragazzo riconoscibile: scegli un altro fatto');

  if ([frase, aforisma, approfondimento, p.gancio].some(suicidio)) gravi.push('il testo racconta un suicidio: toglilo del tutto');
  // Bloccante: un testo troppo simile a un titolo non esce
  for (const [nome, t] of [['frase', frase], ['aforisma', aforisma], ['approfondimento', approfondimento]])
    if (copiata(t, items)) gravi.push(`"${nome}" ricopia un titolo: riscrivi con parole e ordine tuoi`);

  const ammessi = new Set([...items.flatMap(i => numeri(i.title)), ...numeri(oggi.replace(/-/g, ' ')), ...numeri(oggi.replace(/-0?/g, ' '))]);
  const spiegaGancio = numeriInventati(p.gancio, ammessi).length || copiata(p.gancio, items) ? '' : pulisci(p.gancio);
  const inventati = [...numeriInventati(frase, ammessi), ...numeriInventati(approfondimento, ammessi)];
  if (inventati.length) gravi.push(`numeri che non compaiono nei titoli: ${[...new Set(inventati)].join(', ')}`);

  let fonti = (Array.isArray(p.fonti) ? p.fonti : []).map(Number).filter(x => Number.isInteger(x) && x >= 1 && x <= items.length);
  if (/(?:alcuni|nei|dai|i|secondo i) titoli(?![\p{L}])|(?<![\p{L}])(?:i media|i giornali|la stampa|le testate)(?![\p{L}])/iu.test(`${frase} ${approfondimento}`)) gravi.push('il testo parla dei "titoli": racconta il fatto, non i giornali');
  if (!fonti.length) gravi.push('"fonti" non indica nessun titolo valido dell\'elenco');
  // Titoli di due gruppi: vale il gruppo più citato. Il controllo confronta il testo solo con quello, quindi una vera mescolanza viene bocciata lì.
  const conta = f => fonti.filter(n => items[n - 1].fatto === f).length, primo = fonti.map(n => items[n - 1].fatto).sort((a, b) => conta(b) - conta(a))[0];
  fonti = fonti.filter(n => items[n - 1].fatto === primo);

  // Un ritaglio con cifre inventate nella spiegazione resta testo normale
  const ritagli = (Array.isArray(p.ritagli) ? p.ritagli : []).filter(r => r && r.type !== 'date' && !ovvia(r.text) && !copiata(r.detail, items) && !numeriInventati(`${r.detail} ${r.contesto || ''}`, ammessi).length)
    .map(r => (sanitaria(r.contesto) || copiata(r.contesto, items) || /(?:dell'|nell'|l'|un )articolo(?! \d)|nei titoli|i titoli/i.test(piana(r.contesto)) ? { ...r, contesto: '' } : r));
  // Un nome senza voce si cerca con il suo stesso testo. Se l'AI non ha scelto parole valide, si prendono i nomi propri della frase.
  const nudo = t => pulisci(t).replace(/^(?:[a-z]{1,4}['’]|(?:il|lo|la|i|gli|le|un|una|di|del|della|dei|degli|delle|a|al|alla|in|nel|nella|da|dal|dalla)\s+)/iu, '');
  const conVoce = ritagli.map(r => (r.type === 'name' && !pulisci(r.voce) ? { ...r, voce: nudo(r.text) } : r));
  let segments = tagliaFrase(frase, conVoce, { lang, maxCaratteri });
  if (lang === 'it' && !segments.some(s => s.type !== 'plain')) {
    const nomi = [...frase.matchAll(/(?<=[\s'’])\p{Lu}[\p{L}-]+(?:\s\p{Lu}[\p{L}-]+){0,2}/gu)].map(m => m[0]).filter(t => !ovvia(t)).slice(0, 3);
    segments = tagliaFrase(frase, nomi.map(text => ({ text, type: 'name', voce: text, detail: '', tema: 'geografia' })), { lang, maxCaratteri });
  }
  if (!segments.some(s => s.type !== 'plain')) lievi.push('nessun "ritaglio" valido: vanno copiati identici dalla frase, massimo tre parole, con "detail"');

  if (lang === 'it' && aforisma && ripete(aforisma, frase)) aforisma = '';      // un aforisma che ridice la notizia non serve
  if (lang === 'it' && aforisma && !gancio(aforisma, segments, frase)) lievi.push('"aforisma" non richiama nessuna parola della frase: deve aiutare a ricordare il fatto');

  return { out: { frase, segments, ...(aforisma ? { aforisma, autore: FIRMA_AFORISMI } : {}), ...(aforisma && spiegaGancio ? { gancio: spiegaGancio } : {}), approfondimento, fonti, foto: p.foto }, gravi, lievi };
}

// Vero se nel testo ci sono sette o più parole di fila uguali a quelle di un titolo, oppure un titolo corto (4-6 parole) per intero.
// "Tregua di Capodanno tra Russia e Ucraina" non è una copia: servono almeno tre parole vere, oltre a nomi propri e paroline.
function copiata(frase, items, quante = 7) {
  const p = t => String(t || '').replace(/[’‘]/g, '\'').split(/[^\p{L}\p{N}]+/u).filter(Boolean), f = p(piana(frase));
  for (const i of items) {
    const o = p(i.title), t = ` ${o.join(' ').toLowerCase()} `, n = o.length;
    const maiuscole = o.filter(w => /^\p{Lu}/u.test(w)).length > n / 2;      // titolo tutto maiuscolo: non si riconoscono i nomi
    const vere = new Set(o.filter((w, k) => w.length >= 4 && (maiuscole || k === 0 || !/^\p{Lu}/u.test(w))).map(w => w.toLowerCase()));
    const conta = l => l.filter(w => vere.has(w)).length;
    if (n >= 4 && n < quante && ` ${f.join(' ')} `.includes(t) && conta(o.map(w => w.toLowerCase())) >= 2) return true;
    for (let k = 0; k + quante <= f.length; k++) { const s = f.slice(k, k + quante); if (t.includes(` ${s.join(' ')} `) && conta(s) >= 3) return true; }
  }
  return false;
}

// ---------- Nomi propri: chi è, che cos'è ----------
// L'AI a memoria sbagliava cariche e luoghi: si parte sempre dalla voce di Wikipedia, che deve avere una parola in comune con il nome.
const riassunti = new Map();
async function riassunto(voce, lang = 'it') {
  const k = `${lang}/${voce}`;
  if (riassunti.has(k)) return riassunti.get(k);
  let d = null;
  await new Promise(r => setTimeout(r, 500));
  try {
    // Wikipedia limita chi chiama troppo in fretta: si aspetta e si riprova, al massimo tre volte
    for (let t = 0; t < 3; t++) {
      const res = await fetch(`https://${lang}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(voce.replace(/ /g, '_'))}`,
        { headers: { 'User-Agent': process.env.GITHUB_REPOSITORY ? `Concetto/1.0 (+https://github.com/${process.env.GITHUB_REPOSITORY})` : 'Concetto/1.0' }, signal: AbortSignal.timeout(10000) });
      if (res.status === 429) { await new Promise(r => setTimeout(r, 4000 * (t + 1))); continue; }
      if (res.ok) d = await res.json();
      break;
    }
  } catch (_) { /* si fa a meno */ }
  riassunti.set(k, d);
  return d;
}
const spiegate = new Map();     // spiegazioni già scritte in questo lancio: non si richiedono due volte
const normale = s => { s.type = 'plain'; for (const k of ['detail', 'tema', 'discesa', 'wiki', 'fonte', 'base', 'senza']) delete s[k]; };
// Vera se il titolo della voce e la parola colorata hanno una radice in comune
const stessa = (voce, parola, nome) => {
  const p = t => piana(t).normalize('NFD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3 && !/^(?:del|dei|dell|della|delle|degli|the|san|gli|nel|nella|sul|sulla)$/.test(w)), v = p(voce);
  const pari = (a, b) => a === b || (a.length > 4 && b.length > 4 && a.slice(0, Math.max(4, a.length - 2)) === b.slice(0, Math.max(4, a.length - 2))), q = p(parola);
  if (nome) return q.some(a => v.some(b => pari(a, b)));
  return q.length > 0 && v.length > 0 && (q.every(a => v.some(b => pari(a, b))) || v.every(b => q.some(a => pari(a, b))));      // "gruppo etnico" non spiega "ristorante etnico"
};
// Spiegazioni delle parole colorate: l'AI le riscrive in parole semplici partendo dall'inizio della voce di Wikipedia, non a memoria.
// Se non riesce: per i nomi vale la descrizione breve di Wikidata, per le altre parole la spiegazione già scritta. Un nome senza fonte resta testo normale.
async function spiegaParole(segments, frase, chiama) {
  const l = [];
  for (const s of segments.filter(x => x.type !== 'plain')) {
    const d = s.wiki && await riassunto(s.wiki), url = d && d.content_urls && d.content_urls.desktop && d.content_urls.desktop.page;
    const buona = d && d.type === 'standard' && url && stessa(d.title, s.text, s.type === 'name'), breve = buona ? pulisci(d.description) : '', testo = buona ? pulisci(d.extract).slice(0, 700) : '';
    if (testo && !sanitaria(testo)) l.push({ s, testo, url });
    if (s.type !== 'name') continue;
    if (!breve || sanitaria(breve)) { s.senza = true; continue; }
    s.detail = `${breve[0].toUpperCase()}${breve.slice(1)}${/[.!?]$/.test(breve) ? '' : '.'}`;
    s.base = testo || breve;
    s.fonte = { nome: 'Wikidata', url, licenza: 'CC0', licenza_url: 'https://creativecommons.org/publicdomain/zero/1.0/deed.it' };
  }
  const metti = (v, t) => {
    v.s.detail = t; v.s.base = v.testo; delete v.s.senza;
    v.s.fonte = { nome: 'Wikipedia', url: v.url, licenza: 'CC BY-SA 4.0', licenza_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it', modifiche: 'testo rielaborato' };
  };
  for (let i = l.length - 1; i >= 0; i--) if (spiegate.has(l[i].url)) { metti(l[i], spiegate.get(l[i].url)); l.splice(i, 1); }
  if (l.length && chiama) try {
    const r = G.leggiJson(await chiama(`Scrivi piccole spiegazioni per un quotidiano italiano che insegna qualcosa a chi legge, dai 14 anni in su.
Le parole vengono da questa frase: "${frase}"

${l.map((x, i) => `${i + 1}. ${x.s.text}\nDa Wikipedia: ${x.testo}`).join('\n\n')}

Per ogni parola scrivi una frase sola, da 10 a 24 parole, con parole tue. Prima di' che cos'è o chi è, poi aggiungi il particolare più curioso o utile da ricordare tra quelli scritti lì. Usa solo ciò che dice il testo di Wikipedia, senza ricopiarlo. Italiano semplice e corretto, tono sobrio. Se il testo di Wikipedia parla di una cosa diversa da quella della frase (la frase parla della bomba Moab, Wikipedia della regione antica di Moab), scrivi NO al posto della spiegazione. Niente origini delle parole o dei nomi: è facile sbagliarle. Niente dati che cambiano, come la squadra di oggi o il numero di abitanti. L'intelligenza artificiale non pensa e non migliora da sola: la addestrano le persone. Non parlare della notizia di oggi. Se il testo non riguarda quella parola, salta il numero.
Esempio per "Turchia": "Paese a cavallo tra Europa e Asia: la sua città più grande, Istanbul, sta su due continenti."
Rispondi solo con questo JSON:
{"spiegazioni": [{"numero": 1, "testo": "..."}]}`));
    for (const x of r.spiegazioni || []) {
      const v = l[Number(x && x.numero) - 1];
      let t = pulisci(x && x.testo);
      if (!v || !t) continue;
      if (/^no[.!]?$/i.test(t)) { if (v.s.type === 'name') v.s.senza = true; continue; }      // Wikipedia parla d'altro
      if (!/[.!?]$/.test(t)) t += '.';
      if (contaParole(t) < 6 || contaParole(t) > 30 || sanitaria(t) || SEGNAPOSTO.test(t) || numeriInventati(t, new Set(numeri(v.testo))).length || copiata(t, [{ title: v.testo }], 8)) continue;
      metti(v, t); spiegate.set(v.url, t);
    }
  } catch (err) { console.warn(`  ⚠ spiegazioni: ${err.message}`); }
  for (const s of segments) if (s.type !== 'plain') {
    // "Comune italiano." non insegna niente: meglio nessuna spiegazione
    if (s.senza || !s.detail || contaParole(s.detail) < 5) normale(s);
    else if (s.discesa) s.discesa[0] = { livello: 'spiegazione', testo: s.detail, generato: !(s.fonte && s.fonte.nome === 'Wikidata') };
  }
  unisci(segments);
}
// I pezzi normali vicini tornano uno solo
function unisci(l) { for (let i = l.length - 1; i > 0; i--) if (l[i].type === 'plain' && l[i - 1].type === 'plain') { l[i - 1].text += l[i].text; l.splice(i, 1); } }

const persi = {};      // fatti già bocciati due volte, per sezione
const bozze = {};      // bozze scartate di ogni sezione, con il motivo: si leggono nel riepilogo del lancio
// Un fatto con morti, violenze o disastri non ha aforisma: il gancio per ricordare lo dà un'altra sezione.
const TRAGEDIA = /(?<![\p{L}])(?:mort[eoia](?![\p{L}])|muoi?r|uccis|uccid|omicid|femminicid|strag[ei]|vittim|cadaver|funeral|lutto|decess|decedut|stupr|violenz|pestagg|accoltell|sparator|attentat|bomb[ae]|bombard|raid|guerr[ae]|feriti|naufrag|valang|terremot|suicid|disastr|tragedi|martellat|rogo|missil)/iu;
const tragedia = titoli => titoli.filter(t => TRAGEDIA.test(t)).length >= Math.max(1, titoli.length * 0.4);

// Chiede la sezione al modello, la ricontrolla con le regole e poi la fa rileggere a un'altra AI (giudice.js).
// Frase o approfondimento bocciati: riscrive un'altra AI. Bocciati due volte: quel fatto si lascia e se ne prende un altro.
// Aforisma, gancio o spiegazioni bocciati: si tolgono. prompt(esclusi) scrive la domanda senza i fatti già lasciati.
async function generaTesto(chiama, prompt, items, opzioni) {
  let ripiego = null, motivi = [], prima = '', ultimo;
  const id = opzioni.id || '', tutti = [...new Set(items.map(i => i.fatto))], gia = [...(persi[id] || [])].filter(f => tutti.includes(f));
  // al secondo passaggio non si riparte dai fatti già bocciati, se ce ne sono altri
  const storia = bozze[id] = [], no = new Map(gia.length < tutti.length ? gia.map(f => [f, 2]) : []), esclusi = () => new Set([...no].filter(([, n]) => n >= 2).map(([f]) => f)), quanti = new Set(items.map(i => i.fatto)).size;
  const chiudi = o => { o.segments.forEach(s => { delete s.base; delete s.senza; }); return o; };
  for (let t = 1; t <= (require('./ai.js').risparmio() ? 2 : TENTATIVI_QUALITA); t++) {
    const via = esclusi();
    if (via.size >= quanti) break;
    // la riscrittura riceve solo i titoli del suo fatto: domanda più corta e meno distrazioni
    const daRifare = t % 2 === 0 && ultimo !== undefined && !via.has(ultimo) ? new Set(items.map(i => i.fatto).filter(f => f !== ultimo)) : via;
    const visti = items.filter(i => !daRifare.has(i.fatto));
    const testo = prompt(daRifare) + (motivi.length ? `\n\nUna prima stesura è stata scartata${prima ? `: "${prima}"` : ''}. Motivi:\n- ${motivi.join('\n- ')}\nNon ripetere questi errori.` : '');
    let raw;
    try { raw = await chiama(testo, t); } catch (err) { if (ripiego) return chiudi(ripiego); throw err; }
    const chi = require('./ai.js').autore(), { out, gravi, lievi } = esamina(raw, visti, opzioni);
    if (out) out.fonti = out.fonti.map(n => items.indexOf(visti[n - 1]) + 1);      // dai numeri mostrati a quelli di tutta la sezione
    const fatto = out && out.fonti.length ? items[out.fonti[0] - 1].fatto : undefined;
    if (via.has(fatto)) gravi.push('hai scelto un fatto che non è nell\'elenco');
    ultimo = fatto;
    motivi = [...gravi, ...lievi]; prima = out ? out.frase : '';
    let giusto = false;
    if (out && !gravi.length) {
      const titoli = items.filter(i => i.fatto === fatto).map(i => i.title);
      if (tragedia(titoli)) { delete out.aforisma; delete out.autore; delete out.gancio; }
      await spiegaParole(out.segments, out.frase, chiama);
      let e;
      try { e = await G.sezione(out, titoli, chi); } catch (err) { if (ripiego) return chiudi(ripiego); throw err; }
      out.scritto_da = chi; out.controllato_da = require('./ai.js').controllore();
      motivi.push(...e.motivi);
      e.parole.forEach(s => s.fonte && spiegate.delete(s.fonte.url));
      if (!e.frase && !e.approfondimento) {
        giusto = true;
        e.parole.forEach(normale);
        unisci(out.segments);
        if (e.aforisma) { delete out.aforisma; delete out.autore; }
        if (e.aforisma || e.gancio) delete out.gancio;
        const parole = out.segments.some(s => s.type !== 'plain');
        if (parole) return chiudi(out);        // un aforisma bocciato si toglie e basta: rifare tutto costerebbe il doppio
        if (!ripiego || (parole && !ripiego.segments.some(s => s.type !== 'plain'))) ripiego = out;
        if (no.get('completa')) return chiudi(ripiego);        // il testo è giusto: una sola occasione per completarlo
        no.set('completa', 1);
        if (!parole) motivi.push('servono almeno due "ritagli" spiegati bene');
      }
    }
    storia.push(`${t}) ${chi}: ${motivi.join('; ').slice(0, 260)}.`);
    console.warn(`  ⚠ qualità, tentativo ${t}/${TENTATIVI_QUALITA}, ${chi}: ${motivi.join('; ')}`);
    if (!giusto && fatto !== undefined) {
      no.set(fatto, (no.get(fatto) || 0) + 1);
      if (no.get(fatto) >= 2) { motivi = []; prima = ''; }       // si cambia notizia: si riparte puliti
    }
  }
  persi[id] = esclusi();
  if (ripiego) return chiudi(ripiego);
  throw new Error(`Testo scartato dai controlli ${storia.length} volte. ${storia.join(' ')}`);
}

// ---------- Aforisma come gancio di memoria ----------
// Vero se l'aforisma è quasi tutto fatto con le parole della frase, o se riporta cifre
function ripete(aforisma, frase) {
  const a = [...new Set(radici(aforisma))], f = radici(frase);
  return /\d/.test(aforisma) || (a.length > 0 && a.filter(x => f.some(y => x.startsWith(y) || y.startsWith(x))).length / a.length > 0.6);
}
const radici = t => piana(t).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 4).map(w => w.slice(0, Math.max(4, w.length - 2)));
// Restituisce il ritaglio (o la parola della frase) richiamato dall'aforisma, altrimenti null
function gancio(aforisma, segments, frase) {
  const a = radici(aforisma);
  const tocca = t => radici(t).some(x => a.some(y => x.startsWith(y) || y.startsWith(x)));
  const r = segments.find(s => s.type !== 'plain' && tocca(s.text));
  if (r) return r.text;
  return pulisci(frase).split(' ').map(w => w.replace(/[^\p{L}\p{N}'’]+/gu, '')).find(w => w.length >= 5 && tocca(w)) || null;
}

// Con le discese in stand-by ogni parola colorata tiene solo la spiegazione breve (detail) e il tema
function senzaDiscese(segments) {
  for (const s of segments) { delete s.discesa; delete s.wiki; }
}

// ---------- Discese: storia (Wikipedia) e collegamenti (archivio) ----------
// La storia non la scrive l'IA: è l'inizio della voce di Wikipedia, con il link. Se la voce manca o è ambigua, il livello non c'è.
async function aggiungiStoria(segments, lang = 'it') {
  for (const s of segments) {
    if (!s.wiki) continue;
    const voce = s.wiki;
    delete s.wiki;
    try {
      const d = await riassunto(voce, lang);
      if (!d) continue;
      const url = d.content_urls && d.content_urls.desktop && d.content_urls.desktop.page;
      if (d.type !== 'standard' || !d.extract || !url) continue;
      const frasi = pulisci(d.extract).split(/(?<=[\p{L}\p{N})»"]{3}\.)\s+(?=\p{Lu})/u);
      let testo = frasi[0];
      if (frasi[1] && (testo + frasi[1]).length < 380) testo += ' ' + frasi[1];
      s.discesa.push({ livello: 'storia', testo, generato: false, fonte: { nome: 'Wikipedia', url, licenza: 'CC BY-SA 4.0', licenza_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it', modifiche: 'testo ridotto' } });
    } catch (_) { /* la discesa resta senza questo livello */ }
  }
}

// Collega ogni parola alla stessa parola in un'edizione passata o in un'altra sezione; se non c'è, a una parola dello stesso tema.
const chiave = t => piana(t).replace(/^.*'(?=\p{L}{3})/u, '').replace(/[^\p{L}\p{N} ]/gu, '').trim();
function aggiungiCollegamenti(categorie, dataISO, passate = []) {
  const voci = ed => Object.entries(ed.categorie || {}).filter(([, c]) => !c.stale).flatMap(([sezione, c]) =>
    (c.segments || []).filter(s => s.type !== 'plain').map(s => ({ data: ed.data, sezione, label: c.label, s })));
  const oggi = voci({ data: dataISO, categorie }), prima = passate.flatMap(voci);
  for (const x of oggi) {
    const k = chiave(x.s.text);
    const altre = oggi.filter(y => y.sezione !== x.sezione);
    const uguale = prima.find(y => chiave(y.s.text) === k) || altre.find(y => chiave(y.s.text) === k);
    const y = uguale || altre.find(y => y.s.tema === x.s.tema);
    x.s.discesa = (x.s.discesa || []).filter(l => l.livello !== 'collegamento');
    if (!y) continue;
    const dove = y.data === dataISO ? `oggi in ${y.label}` : `nell'edizione del ${y.data.split('-').reverse().join('/')}, in ${y.label}`;
    x.s.discesa.push({
      livello: 'collegamento', generato: false, verso: { data: y.data, sezione: y.sezione, parola: y.s.text },
      testo: uguale ? `La ritrovi ${dove}.` : `Stesso tema: «${y.s.text}», ${dove}.`,
    });
  }
}

// ---------- Voci scritte e controllate a mano (edizioni/<nazione>/voci.json) ----------
// Se una parola colorata ha già la sua voce, vale quella al posto della discesa generata.
// [[id|parola]] dentro un testo porta a un'altra voce: si prendono anche quelle collegate.
// Il livello "contesto" di una voce parla del giorno in cui è stata scritta: si sostituisce con quello di oggi,
// oppure si toglie. Resta solo se nella raccolta è segnato "stabile": true.
// precedenti: le voci già usate nell'edizione salvata, per le sezioni che non vengono rifatte.
function usaVoci(categorie, raccolta, precedenti) {
  const usate = {};
  const tutte = raccolta || {}, prima = precedenti || {};
  const indice = new Map(Object.entries(tutte).map(([id, v]) => [chiave(v.parola), id]));
  const prendi = id => {
    if (usate[id] || !(tutte[id] || prima[id])) return;
    const v = tutte[id] || prima[id];
    usate[id] = { ...v, discesa: (v.discesa || []).filter(l => l.livello !== 'contesto' || l.stabile) };
    collegate(usate[id].discesa);
  };
  const collegate = discesa => { for (const m of JSON.stringify(discesa).matchAll(/\[\[([^|\]]+)\|/g)) prendi(m[1]); };
  const parole = Object.values(categorie).flatMap(c => (c.segments || []).filter(s => s.type !== 'plain'));
  const nuove = [];
  for (const s of parole.filter(s => !s.voce)) {
    const id = indice.get(chiave(s.text));
    if (!id) continue;
    nuove.push([id, (s.discesa || []).find(l => l.livello === 'contesto')]);
    s.voce = id;
    s.tema = tutte[id].tema || s.tema;
    delete s.discesa;
  }
  // prima quelle con il contesto di oggi, poi quelle già salvate, infine le collegate
  nuove.sort((a, b) => !a[1] - !b[1]);
  const daCollegare = [];
  for (const [id, contesto] of nuove) if (!usate[id]) {
    const v = tutte[id];
    const discesa = (v.discesa || []).filter(l => l.livello !== 'contesto' || (l.stabile && !contesto));
    if (contesto) discesa.splice(1, 0, contesto);
    usate[id] = { ...v, discesa };
    daCollegare.push(discesa);
  }
  for (const s of parole.filter(s => s.voce)) {
    delete s.discesa;
    if (!usate[s.voce] && prima[s.voce]) { usate[s.voce] = prima[s.voce]; daCollegare.push(prima[s.voce].discesa || []); }
  }
  daCollegare.forEach(collegate);
  return usate;
}

// ---------- Colore del giorno ----------
// Le ricorrenze stanno in indicatori.js. Compleanno e situazione personale li aggiunge il sito, sul dispositivo di chi legge.
const { ricorrenze } = require('./indicatori.js');
function coloreDelGiorno(dataISO, parola) {
  const [g] = ricorrenze(dataISO);
  if (g) return { tema: g.tema, motivo: g.nome };
  return parola ? { tema: parola.tema || 'societa', motivo: `La parola che apre l'edizione: ${parola.text}` } : null;
}

// ---------- Foto pertinenti ----------
// Pexels descrive ogni foto in "alt": si tengono solo quelle la cui descrizione nomina il soggetto cercato.
const FOTO_SEZIONE = {
  italia: 'rome street', esteri: 'world flags', economia: 'stock exchange', tecnologia: 'circuit board', sport: 'sports stadium',
  cultura: 'theatre stage', gossip: 'red carpet', ambiente: 'forest landscape', moda: 'fashion runway', concettoplus: 'italy landscape',
};
const radice = w => w.replace(/(ies|es|s)$/, '').slice(0, 6);
function scegliFoto(foto, query, seme = 0) {
  const parole = String(query).toLowerCase().split(/[\s-]+/).filter(w => w.length > 2).map(radice);
  if (!parole.length) return null;
  const punti = (foto || [])
    .filter(p => p && p.alt && p.src && String(p.src.large || '').startsWith('https://images.pexels.com/'))
    .map(p => {
      const alt = p.alt.toLowerCase().split(/[^a-z]+/);
      return { p, n: parole.filter(r => alt.some(a => a.startsWith(r))).length };
    });
  const massimo = Math.max(0, ...punti.map(x => x.n));
  if (massimo < Math.ceil(parole.length / 2)) return null;
  const buone = punti.filter(x => x.n === massimo).slice(0, 5);   // le più vicine alla ricerca; varia da un giorno all'altro
  return buone[seme % buone.length].p;
}

// ---------- Le notizie più importanti del giorno ----------
// La misura è l'ordine dei fatti in notizie.js: quante testate, soprattutto nazionali, ne parlano. L'AI non c'entra.
const simili = (a, b) => {
  const x = new Set(radici(a)), y = new Set(radici(b));
  const comuni = [...x].filter(w => y.has(w)).length;
  return comuni >= 3 || (comuni >= 2 && comuni / Math.min(x.size, y.size) >= 0.4);
};
const posizione = (titolo, prima) => prima.findIndex(p => simili(p.title, titolo));
// Da 1 a 100: alta se la notizia della sezione è in prima pagina, bassa se non c'è. Italia ed Esteri partono più avanti.
function importanza(titoliUsati, prima, id) {
  const p = titoliUsati.map(t => posizione(t, prima)).filter(i => i >= 0);
  const base = ['italia', 'esteri'].includes(id) ? 45 : 10;
  return p.length ? Math.max(base, 20, 100 - Math.min(...p) * 4) : base;
}
// ---------- Apertura, core, ripasso, cassettino, discesa: nessuna richiesta in più al modello ----------
const APERTURE = ['italia', 'esteri', 'economia', 'cultura', 'ambiente', 'tecnologia'];
const CORE = 5;

// Domanda di ripasso ricavata dai ritagli della stessa frase: la risposta è una spiegazione già scritta, niente di nuovo.
function creaRipasso(c, seme) {
  const r = (c.segments || []).filter(s => s.type !== 'plain' && s.detail);
  const diversi = r.filter((s, i) => r.findIndex(x => x.detail === s.detail) === i);
  if (diversi.length < 3) return null;
  const scelto = diversi.find(s => s.type === 'unusual') || diversi.find(s => s.type === 'deepdive') || diversi[0];
  const opzioni = diversi.filter(s => s !== scelto).slice(0, 2).map(s => s.detail);
  const giusta = seme % 3;
  opzioni.splice(giusta, 0, scelto.detail);
  return { domanda: `Quale spiegazione corrisponde a «${scelto.text}»?`, opzioni, giusta, spiegazione: scelto.detail };
}

// citazioni e discese: raccolte facoltative, scritte e controllate a mano (citazioni.json e discese.json accanto a oggi.json).
// Se ci sono, il motore pesca da lì quella adatta alla sezione di apertura; se non ci sono, ne fa a meno.
function pesca(raccolta, sezione, giorno) {
  if (!Array.isArray(raccolta)) return null;
  const adatte = raccolta.filter(x => x && (x.sezione === sezione || (x.temi || []).includes(sezione)));
  return adatte.length ? adatte[giorno % adatte.length] : null;
}

function apertura(categorie, dataISO, { citazioni, discese } = {}) {
  const giorno = Math.floor(Date.parse(dataISO + 'T00:00:00Z') / 86400000);
  const peso = id => categorie[id].importanza || 0;
  const ordine = id => APERTURE.indexOf(id) + 1 || 99;
  // apre la notizia più importante; a parità, l'ordine di APERTURE. Lo sport non entra mai nel CORE.
  const candidate = Object.keys(categorie).filter(x => x !== 'sport' && !categorie[x].stale && !categorie[x].ritirato).sort((a, b) => peso(b) - peso(a) || ordine(a) - ordine(b));
  const id = candidate.find(x => APERTURE.includes(x)) || candidate[0] || Object.keys(categorie).find(x => x !== 'sport' && !categorie[x].ritirato);
  if (!id) return {};
  const core = [id, ...candidate.filter(x => x !== id)].slice(0, CORE);
  core.forEach((x, i) => {
    const r = creaRipasso(categorie[x], giorno + i);
    if (r) categorie[x].ripasso = r;
  });
  const c = categorie[id];
  // la parola del giorno e il suo colore non vengono da guerre e tragedie: si prende la prima sezione del CORE che non ne parla
  const casa = tragedia([c.frase || '']) ? core.find(x => (categorie[x].segments || []).some(y => y.type !== 'plain') && !tragedia([categorie[x].frase || ''])) || id : id;
  const s = categorie[casa].segments || [];
  // se l'aforisma della sezione d'apertura è stato bocciato, vale quello di un'altra sezione del CORE
  const ida = core.find(x => categorie[x].aforisma && categorie[x].del_giorno) || core.find(x => categorie[x].aforisma), ca = categorie[ida] || {};
  const agg = ca.aforisma ? gancio(ca.aforisma, ca.segments || [], ca.frase || '') : null;
  const parola = s.find(x => x.type !== 'plain' && x.text === agg) || s.find(x => x.type === 'unusual') || s.find(x => x.type === 'deepdive') || s.find(x => x.type !== 'plain');
  const cit = pesca(citazioni, id, giorno);
  const discesa = pesca(discese, id, giorno);
  return {
    apertura: id,
    core,
    colore: coloreDelGiorno(dataISO, parola || core.flatMap(x => categorie[x].segments || []).find(x => x.type !== 'plain')),
    ...(cit || ca.aforisma ? { aforisma: cit
      ? { testo: cit.testo, autore: cit.autore, opera: cit.opera, url: cit.url, generato: false }
      : { testo: ca.aforisma, firma: ca.autore, generato: true, ...(agg ? { aggancio: { parola: agg, sezione: ida, ...(ca.gancio ? { testo: ca.gancio } : {}) } } : {}) } } : {}),
    ...(parola ? { cassettino: { parola: parola.text, spiegazione: parola.detail, sezione: casa } } : {}),
    ...(discesa ? { discesa: { ...discesa, sezione: id } } : {}),
  };
}

module.exports = { riassunto, persi, radici, ripete, bozze, minore, esclusa, ortografia, copiata, senzaDiscese, sanitaria, posizione, simili, importanza, usaVoci, aggiungiStoria, aggiungiCollegamenti, FOTO_SEZIONE, scegliFoto, apertura, FIRMA_AFORISMI, tagliaFrase, esamina, spiegaParole, tragedia, generaTesto };
