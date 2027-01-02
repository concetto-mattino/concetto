// ============================================================
// Concètto — Le notizie del giorno da GDELT (www.gdeltproject.org)
// ============================================================
// GDELT pubblica ogni 15 minuti un elenco dei fatti riportati dai giornali di tutto il mondo. Si può usare anche a fini commerciali,
// citando GDELT con un link. I titoli dei giornali restano dei giornali: qui servono solo a capire il fatto, in memoria, e non si salvano.
// 1. Scarica le ultime 24 ore e tiene i titoli in italiano (e, per Concètto+, quelli esteri che parlano dell'Italia).
// 2. Mette insieme i titoli che raccontano lo stesso fatto e conta quanti gruppi editoriali ne parlano: è la misura dell'importanza.
// 3. Assegna ogni fatto a una sezione guardando l'indirizzo degli articoli e le parole del titolo.
// ============================================================
const zlib = require('zlib');
const Q = require('./qualita.js');

const BASE = 'https://storage.googleapis.com/data.gdeltproject.org/gdeltv2/';
const CREDITO = { nome: 'GDELT Project', url: 'https://www.gdeltproject.org/' };
const ORE = 24, INSIEME = 6;

// ANSA vieta l'estrazione automatica e i link senza accordo. Altre testate si aggiungono con la variabile TESTATE_ESCLUSE.
// Controllo del 31 dicembre 2026 sulle 100 testate più citate: motivi e link in diritto-autore/testate-divieti.csv
const SEMPRE_ESCLUSE = ['ansa.it',
  // vietano la lettura automatica o si riservano l'estrazione di testi e dati
  'ilsole24ore.com', 'adnkronos.com', 'teleborsa.it', 'ilfattoquotidiano.it', 'milanofinanza.it', 'italiaoggi.it', 'calciomercato.com', 'ilmessaggero.it', 'ilgazzettino.it', 'corriereadriatico.it',
  // per prudenza: limitano uso o rielaborazione, oppure sono dello stesso editore del Messaggero
  'quotidiano.net', 'ilgiorno.it', 'ilrestodelcarlino.it', 'lanazione.it', 'borsaitaliana.it', 'ilpost.it', 'ilmattino.it', 'leggo.it', 'quotidianodipuglia.it',
  // agenzie di stampa: l'avvocato chiede di non usarle senza contratto (31 dicembre 2026)
  'reuters.com', 'apnews.com', 'afp.com', 'bloomberg.com', 'upi.com', 'agi.it', 'lapresse.it', 'italpress.com', 'askanews.it', 'dire.it', 'agenzianova.com', 'agensir.it', '9colonne.it', 'dpa.com', 'efe.com'];
// Notizie d'agenzia riprese da altri siti, per esempio ilgiornale.it/news/adnkronos/... Il testo può comunque venire da un'agenzia senza che l'indirizzo lo dica: questo non si vede da qui.
const RIPRESA = /(?<![\p{L}\d])l?(?:reuters|ansa|adnkronos|italpress|lapresse|askanews|radiocor|agenzia[-_ ]?dire|afp)(?![\p{L}\d])/iu;
// Siti che non sono giornali o che pubblicano soprattutto cruciverba, offerte, oroscopi, comunicati
const NON_GIORNALI = /zazoom|dagospia|tecnoandroid|definizione|cruciverb|comingsoon|laleggepertutti|spotandweb|informazione\.it|oroscop|offert|youtube|facebook|blogspot|wordpress|vietnam|businessonline|joyfreepress/i;
const NON_NOTIZIE = new RegExp([
  'oroscop', 'cruciverb', 'definizione', 'soluzion[ei] ', 'anticipazioni', 'puntat[ae] ', 'replica', 'streaming', 'dove (?:vederl|vedere)', 'in tv', 'guida tv', 'programmi tv', 'meteo', 'previsioni', 'necrolog', 'farmacie di turno',
  'offert[ae]', 'scont[oi](?![\\p{L}])', 'black friday', 'coupon', 'lotto(?![\\p{L}])', 'superenalotto', 'estrazion', 'agenda(?![\\p{L}])', 'rassegna stampa', 'prime pagine', 'prima pagina', 'video(?![\\p{L}])', 'foto(?![\\p{L}])', 'fotogallery', 'gallery', 'diretta',
  'in edicola', '«la lettura»', 'newsletter', 'abbonat[ie]', 'abbonament[oi] (?:a|digitale)', 'in regalo con', 'nuovo numero di',
  'auguri', 'frasi ', 'come (?:fare|scegliere|funziona|guidare)', 'guida pratica', 'quanto (?:costa|guadagna)', 'editoriale', 'opinion', 'lettera al direttore', 'sponsorizzat', 'comunicato', 'probabili formazioni', 'pagelle', 'pronostic', 'quote ', 'dove si', 'cosa sapere', 'tutto quello che', 'ecco (?:chi|come|perché|cosa|quando)', 'i migliori', 'le migliori', 'classifica dei', 'curiosità', 'test ', '(?:le|i|gli) \\d+ (?:cose|auto|modi|consigli|regole|trucchi|errori)', 'ascolti tv', 'botti(?![\\p{L}])', 'le news di',
].map(x => `(?<![\\p{L}])${x}`).join('|'), 'iu');

const GRUPPI = [
  [/today\.it$|prima\.it$|notizie\.it$|oggi\.it$|reporter?\.it$|ilpescara|ilpiacenza|veronasera|baritoday/, 'citynews'],
  [/^(www\.)?(quotidiano\.net|ilgiorno\.it|ilrestodelcarlino\.it|lanazione\.it)$/, 'monrif'],
  [/ilmessaggero|ilgazzettino|ilmattino|corriereadriatico|quotidianodipuglia|leggo\.it/, 'caltagirone'],
  [/corriere\.it$|gazzetta\.it$/, 'rcs'], [/repubblica\.it$|lastampa\.it$|huffingtonpost/, 'gedi'],
  [/ilsole24ore|radio24/, 'sole'], [/ilgiornale\.it$|liberoquotidiano|iltempo/, 'angelucci'], [/tgcom24|mediaset/, 'mediaset'],
  [/targatocn|savonanews|sanremonews|torinoggi|valledaostaglocal|varesenoi|quotidianopiemontese/, 'morenews'],
];
const NAZIONALI = /^(?:www\.)?(?:corriere|repubblica|lastampa|ilpost|ilfattoquotidiano|ilgiornale|ilmessaggero|avvenire|huffingtonpost|open|rainews|agi|quotidiano|internazionale|liberoquotidiano|iltempo|ilfoglio|ilmanifesto|domani|today|fanpage)\.(?:it|online|net)$|ilsole24ore|adnkronos|tg24\.sky|lapresse\.it|euronews|tgcom24|tg\.la7|gazzetta\.it|corrieredellosport|tuttosport|askanews|editorialedomani/;
const gruppo = d => (GRUPPI.find(([r]) => r.test(d)) || [, d])[1];

// ---------- Sezioni ----------
// Prima l'indirizzo (/sport/, /economia/...), poi la testata specializzata, poi le parole del titolo
const C = l => new RegExp(`(?:^|/)(?:${l})`);     // l'inizio di una cartella dell'indirizzo
const PER_INDIRIZZO = [
  ['gossip', C('gossip|vip(?:$|/|-)|spettegol|celebrit|royal|people(?:$|/)')],
  ['sport', C('sport|calcio|serie-?[abcd](?:$|/)|motogp|formula-?1|f1(?:$|/)|tennis|basket|volley|ciclismo|juventus|milan(?:$|/)|inter(?:$|/)|champions|sci(?:$|/)')],
  ['moda', C('moda(?:$|/|-)|lifestyle|life-style|stile|beauty|design|fashion|tendenze|bellezza')],
  ['ambiente', C('ambiente|clima|green|sostenib|ecologia|natura(?:$|/)|energia|animali')],
  ['tecnologia', C('tecnolog|tech|hi-?tech|scienz|innovazione|digital|intelligenza-artificiale|spazio|internet|software|gaming|smartphone')],
  ['economia', C('economia|finanza|business|borsa|mercati|radiocor|lavoro|impres|fisco|risparmio|industria')],
  ['cultura', C('cultur|spettacol|cinema|musica|libri|arte(?:$|/|-)|teatro|televisione|mostre|film|media-tv|letteratura|archeologia')],
  ['esteri', C('esteri|estero|mondo|internazional|medio-oriente|ucraina|world')],
  ['italia', C('politica|cronac|italia|attualita|primo-?piano|interni')],
];
const PER_TESTATA = [
  ['sport', /tuttomercatoweb|calciomercato|calcionapoli|tuttonapoli|milannews|gazzetta\.it|corrieredellosport|tuttosport|sportface|fantacalcio|oasport|tuttojuve|firenzeviola|lalaziosiamonoi|sportitalia|motorsport|formulapassion|bicisport|ciclismo/],
  ['economia', /teleborsa|borsaitaliana|soldionline|finanza|milanofinanza|wallstreetitalia|italiaoggi|money\.it|firstonline/],
  ['tecnologia', /punto-informatico|hwupgrade|tuttoandroid|hdblog|wired|tomshw|smartworld|dday\.it|astronautinews|media\.inaf|focus\.it|galileonet/],
  ['ambiente', /greenreport|greenme|lifegate|rinnovabili|canaleenergia|qualenergia|ambient/],
  ['moda', /fashionnetwork|pambianco|mffashion|vogue|elle\.|marieclaire|iodonna|grazia|amica|vanityfair\/style|living/],
  ['cultura', /finestresullarte|artribune|exibart|ilgiornaledellarte|sentieriselvaggi|cinematografo|rockol|fumettologica|ilibraio/],
  ['gossip', /gossip|novella2000|chimagazine|biccy/],
  ['esteri', /notiziegeopolitiche|euronews|internazionale\.it|globalvoices/],
];
const P = l => new RegExp(l.split(' ').map(x => `(?<![\\p{L}])${x.replace(/_/g, ' ')}`).join('|'), 'iu');
const PER_PAROLE = [
  ['sport', P('calcio serie_a serie_b champions scudetto allenator attaccante centrocampista difensore sinner berrettini paolini musetti juventus inter(?![\\p{L}]) milan(?![\\p{L}]) ferrari formula_1 motogp olimpi mondiali ciclis tennis basket volley sci_alpino slalom discesa_libera coppa_italia supercoppa federica_brignone goggia')],
  ['gossip', P('gossip flirt fidanzat nozze ex_moglie ex_marito dolce_attesa nuovo_amore paparazzat belen ferragni fedez totti ilary re_carlo kate_middleton principe_harry meghan royal influencer grande_fratello temptation')],
  ['moda', P('moda(?![\\p{L}]) sfilat stilist passerell collezione_(?:uomo|donna) fashion armani gucci prada versace valentino_garavani dolce_e_gabbana pitti design(?:er)?(?![\\p{L}]) alta_moda sartori')],
  ['tecnologia', P('intelligenza_artificiale openai chatgpt google(?![\\p{L}]) apple(?![\\p{L}]) microsoft samsung nvidia meta(?![\\p{L}])_ robot satellit nasa spazial astronom telescop chip(?![\\p{L}]) smartphone hacker cyber startup quantistic scienziat ricercatori')],
  ['ambiente', P('ambient clima(?![\\p{L}]) climatic emissioni rinnovabil fotovoltaic eolic inquinament rifiuti biodiversit foreste ghiacciai parco_nazionale fauna specie(?![\\p{L}]) siccità sostenibil tartarug lup[oi](?![\\p{L}]) orso(?![\\p{L}])')],
  ['economia', P('borsa(?![\\p{L}]) spread inflazione pil(?![\\p{L}]) bce(?![\\p{L}]) tassi mutui bollette stipendi pension impres[ae] occupazione istat fatturato export dazi petrolio azioni(?![\\p{L}]) banc[ah] stellantis eni(?![\\p{L}]) enel tim(?![\\p{L}]) oro(?![\\p{L}]) manovra')],
  ['cultura', P('rai(?![\\p{L}]) mediaset conduttor televisi canzone don_matteo film(?![\\p{L}]) cinema regista attore attrice mostra museo libro romanzo scrittor teatro concerto album cantant festival sanremo scala(?![\\p{L}]) opera(?![\\p{L}]) archeolog scavi pittor patrimonio unesco biblioteca restaur musica')],
  ['esteri', P('trump putin zelensky ucraina russia mosca kiev israele gaza netanyahu iran cina pechino taiwan stati_uniti usa(?![\\p{L}]) washington casa_bianca macron parigi berlino merz londra starmer onu(?![\\p{L}]) nato(?![\\p{L}]) bruxelles siria libano venezuela turchia india giappone corea')],
];
// Cronaca nera e disgrazie: vanno in Italia o Esteri, mai nelle sezioni leggere
const NERA = P('mort[oaie](?![\\p{L}]) muor cadaver ucci[sd] omicid femminicid stupr violen arrest indagat denunciat carabinier polizia sequestr incidente esplosion incendi crollat feriti ferit[oa](?![\\p{L}]) dispers scontr rapin furt spacci drog evas tragedi botti petard');
const LEGGERE = ['gossip', 'moda', 'cultura', 'sport', 'ambiente', 'tecnologia', 'economia'];
function sezione(articoli) {
  const voti = {}, nera = articoli.filter(a => NERA.test(a.title)).length > articoli.length / 3;
  for (const a of articoli) {
    const t = PER_TESTATA.find(([, r]) => r.test(a.dominio)), i = PER_INDIRIZZO.find(([, r]) => r.test(a.percorso)), p = PER_PAROLE.filter(([, r]) => r.test(a.title));
    const voto = (id, n) => { if (!nera || !LEGGERE.includes(id)) voti[id] = (voti[id] || 0) + n; };
    if (/maurizio lupi/i.test(a.title)) p.length = 0;
    if (i) voto(i[0], i[0] === 'italia' ? 1 : 2);
    if (t) voto(t[0], 2);
    p.forEach(([id]) => voto(id, 1.5));
    if (!i && !t && !p.length) voto('italia', 1);
  }
  const v = Object.entries(voti).sort((a, b) => b[1] - a[1])[0];
  return v ? { id: v[0], sicura: v[1] / articoli.length >= (v[0] === 'italia' ? 1 : 1.5) } : { id: 'italia', sicura: false };
}

// ---------- Lettura ----------
const entita = s => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&[lg]t;/g, ' ').replace(/&amp;/g, '&');
const marca = t => new Date(t).toISOString().replace(/\D/g, '').slice(0, 14);
const daMarca = s => Date.UTC(+s.slice(0, 4), s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12));

function apriZip(b) {
  let e = b.length - 22;
  while (e >= 0 && b.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('zip rovinato');
  const c = b.readUInt32LE(e + 16), lungo = b.readUInt32LE(c + 20), qui = b.readUInt32LE(c + 42);
  const da = qui + 30 + b.readUInt16LE(qui + 26) + b.readUInt16LE(qui + 28);
  return zlib.inflateRawSync(b.subarray(da, da + lungo)).toString('utf8');
}

// Toglie il nome della testata e del sito in coda al titolo: "... - Il Mattino", "... | Sky TG24"
function titoloPulito(t) {
  let x = entita(t).replace(/\s+/g, ' ').trim().replace(/\s*(?:[•·]\s*[^•·]{2,60}|Qui ?News \S+|- Pambianconews.*)$/i, '');
  const m = x.match(/^(.{25,}?)\s+[|–—-]\s+([^|–—-]{2,40})$/);
  if (m && m[2].split(' ').length <= 5) x = m[1];
  x = x.replace(/ Agenzia di stampa Italpress$| - il Fatto Nisseno.*$| \| .{2,60}$/i, '');
  return x.replace(/\s*[|]\s*[^|]{2,40}$/, '').trim();
}
const NOMI = { 'corriere.it': 'Corriere della Sera', 'repubblica.it': 'la Repubblica', 'lastampa.it': 'La Stampa', 'ilsole24ore.com': 'Il Sole 24 Ore', 'ilpost.it': 'Il Post', 'ilmessaggero.it': 'Il Messaggero', 'ilmattino.it': 'Il Mattino', 'ilgazzettino.it': 'Il Gazzettino', 'ilfattoquotidiano.it': 'Il Fatto Quotidiano', 'adnkronos.com': 'Adnkronos', 'ilgiornale.it': 'Il Giornale', 'tg24.sky.it': 'Sky TG24', 'rainews.it': 'Rai News', 'lapresse.it': 'LaPresse', 'italpress.com': 'Italpress', 'agi.it': 'AGI', 'quotidiano.net': 'Quotidiano Nazionale', 'gazzetta.it': 'La Gazzetta dello Sport', 'internazionale.it': 'Internazionale', 'tgcom24.mediaset.it': 'Tgcom24', 'today.it': 'Today', 'it.euronews.com': 'Euronews', 'euronews.com': 'Euronews', 'lanazione.it': 'La Nazione', 'ilgiorno.it': 'Il Giorno', 'ilrestodelcarlino.it': 'Il Resto del Carlino', 'finestresullarte.info': 'Finestre sull\'Arte', 'punto-informatico.it': 'Punto Informatico', 'askanews.it': 'askanews', 'avvenire.it': 'Avvenire', 'vanityfair.it': 'Vanity Fair', 'wired.it': 'Wired Italia' };

// Per Concètto+ conta il Paese della testata, non la lingua: lo spagnolo si scrive anche in Argentina. Si usano solo testate riconosciute.
const PAESI = [
  ['Regno Unito', 'eng', /\.co\.uk$|\.uk$|(?:^|\.)(?:bbc\.com|theguardian\.com|reuters\.com|thetimes\.com|ft\.com|economist\.com|news\.sky\.com|dezeen\.com|dailymail\.com)$/, /(?:Italy|Italian|Meloni|Venice)(?![\p{L}])/u],
  ['Stati Uniti', 'eng', /(?:^|\.)(?:nytimes|washingtonpost|cnn|apnews|npr|bloomberg|wsj|foxnews|nbcnews|cbsnews|abcnews\.go|usatoday|latimes|politico|forbes|fortune|businessinsider|newsweek|time|cnbc|theatlantic|newyorker|axios|thehill|sfgate|chicagotribune|bostonglobe|nypost|miamiherald|smithsonianmag|artnews|hollywoodreporter|variety|vogue|wwd|travelandleisure|cntraveler|foodandwine|eater|espn|yahoo|csmonitor|pbs|upi|seattletimes|dallasnews|startribune|theverge|arstechnica|wired)\.(?:com|org)$/, /(?:Italy|Italian|Meloni|Venice)(?![\p{L}])/u],
  ['Germania', 'deu', /\.de$|(?:^|\.)dw\.com$/, /Italien|Meloni|Mailand|Venedig/u],
  ['Francia', 'fra', /\.fr$|(?:^|\.)(?:france24|courrierinternational|mediapart|euronews|leparisien)\.(?:com|fr)$/, /Italie|italien|Meloni|Venise/u],
  ['Spagna', 'spa', /\.es$|(?:^|\.)(?:elpais|elmundo|lavanguardia|elperiodico|elconfidencial|marca|as|expansion|okdiario|larazon|publico|elespanol)\.(?:com|es)$/, /Italia(?![\p{L}])|italian[oa]s?(?![\p{L}])|Meloni|Venecia/u],
  ['Giappone', 'jpn', /\.jp$/, /イタリア/],
];
const LINGUE = new Set(['ita', ...PAESI.map(p => p[1])]);

function leggiRighe(testo, inglese, da, fuori) {
  const out = [];
  for (const r of testo.split('\n')) {
    const lingua = inglese ? 'eng' : (r.match(/srclc:(\w{3})/) || [])[1];
    if (!LINGUE.has(lingua)) continue;
    const c = r.split('\t');
    c[4] = (c[4] || '').replace(/^(https?:\/\/[^/:]+):(?:443|80)(?=\/|$)/, '$1');
    const t = (r.match(/<PAGE_TITLE>([^<]*)<\/PAGE_TITLE>/) || [])[1];
    if (!t || !/^https?:/.test(c[4] || '')) continue;
    const dominio = c[3].toLowerCase(), pub = (r.match(/<PAGE_PRECISEPUBTIMESTAMP>(\d{14})/) || [])[1];
    const quando = pub ? daMarca(pub) : daMarca(c[1]);
    if (quando < da || quando > Date.now() + 36e5 || fuori(dominio, c[4])) continue;     // articoli vecchi riletti oggi
    const title = titoloPulito(t);
    if (title.split(' ').length < 5 && lingua !== 'jpn') continue;
    let percorso = '';
    try { percorso = new URL(c[4]).pathname.toLowerCase().split('/').slice(0, -1).join('/').slice(1); } catch (_) { continue; }
    const a = { title, link: c[4], dominio, percorso, nome: NOMI[dominio] || dominio, sourceUrl: `https://${dominio}`, data: new Date(quando).toUTCString() };
    if (lingua === 'ita') {
      if (/\.ch$/.test(dominio) || NON_GIORNALI.test(dominio) || NON_NOTIZIE.test(title) || Q.esclusa(title) || /salute|oroscop|cruciverb|meteo|necrolog|ricett|blog|opinion|editorial|agenda|eventi|benessere|fitness|alimentazione|nutrizione/.test(percorso)) continue;
      out.push(a);
    } else {
      const p = PAESI.find(([, l, dove]) => l === lingua && dove.test(dominio));
      if (!p || !p[3].test(title) || Q.esclusa(title) || /horoscope|crossword|recipe|wetter|lotto/i.test(title)) continue;
      const paese = p[0];
      out.push({ ...a, paese });
    }
  }
  return JSON.parse(JSON.stringify(out));     // copie nuove: così il testo del file intero si libera dalla memoria
}

async function scarica({ adesso = Date.now(), ore = ORE, agente = 'Concetto/1.0', escluse = [] } = {}) {
  const ultimo = Math.floor((adesso - 25 * 60000) / 900000) * 900000, da = adesso - (ore + 6) * 3600000;
  const lista = [...SEMPRE_ESCLUSE, ...escluse], fuori = (d, u) => RIPRESA.test(u.replace(/^https?:\/\/[^/]+/, '')) || lista.some(e => d === e || d.endsWith(`.${e}`) || (!e.includes('.') && `${d} ${NOMI[d] || ''}`.toLowerCase().includes(e)) || u.includes(`//${e}`));
  const coda = [];
  for (let k = 0; k < ore * 4; k++) for (const coda2 of ['.translation.gkg.csv.zip', '.gkg.csv.zip']) coda.push([marca(ultimo - k * 900000) + coda2, coda2 === '.gkg.csv.zip']);
  const totale = coda.length, visti = new Set(), articoli = [];
  let letti = 0, falliti = 0;
  await Promise.all([...Array(INSIEME)].map(async () => {
    while (coda.length && !(falliti >= 12 && !letti)) {       // se GDELT è fermo non si insiste
      const [f, inglese] = coda.shift();
      for (let t = 0; t < 3; t++) {
        try {
          const res = await fetch(BASE + f, { headers: { 'User-Agent': agente }, signal: AbortSignal.timeout(60000) });
          if (res.status === 404) break;                                                       // a volte un quarto d'ora manca
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          for (const a of leggiRighe(apriZip(Buffer.from(await res.arrayBuffer())), inglese, da, fuori)) {
            const k = `${a.dominio} ${a.title.toLowerCase()}`;
            if (!visti.has(k)) { visti.add(k); articoli.push(a); }
          }
          letti++;
          break;
        } catch (err) { if (t === 2) { falliti++; console.warn(`  ⚠ GDELT ${f}: ${err.message}`); } else await new Promise(r => setTimeout(r, 2000 * (t + 1))); }
      }
    }
  }));
  console.log(`GDELT: ${letti}/${totale} file, ${articoli.filter(a => !a.paese).length} titoli italiani, ${articoli.filter(a => a.paese).length} esteri sull'Italia`);
  return articoli;
}

// ---------- Fatti ----------
const VUOTE = new Set('della dello degli delle dalla dalle dallo dagli nella nelle nello negli sulla sulle sullo sugli alla alle allo agli come dopo prima anche ancora oggi ieri domani anno anni sono stato stata essere fare tutto tutti contro senza verso oltre nuovo nuova nuovi nuove primo quando perche dove cosa questo questa quello quella loro casa citta italia italiano italiana italiani 2026 2027 2025 capodanno notte gennaio dicembre'.split(' '));
const semi = t => [...new Set(t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(w => (w.length >= 4 || /^\d+$/.test(w)) && !VUOTE.has(w)).map(w => w.slice(0, Math.max(4, w.length - 2))))];

// Raggruppa i titoli sullo stesso fatto. Le parole rare contano più di quelle comuni.
function fatti(articoli) {
  const l = articoli.map(a => ({ a, s: semi(a.title) })), df = {};
  l.forEach(x => x.s.forEach(w => { df[w] = (df[w] || 0) + 1; }));
  const peso = w => Math.log(l.length / df[w]), somma = s => s.reduce((n, w) => n + peso(w), 0);
  const gruppi = [], indice = new Map();
  for (const x of l) {
    const punti = new Map(), mio = somma(x.s);
    for (const w of x.s) for (const g of indice.get(w) || []) punti.set(g, (punti.get(g) || 0) + peso(w));
    let meglio = null, valore = 0;
    for (const [g, p] of punti) {
      const comuni = x.s.filter(w => g.s.has(w)).length, v = p / Math.min(mio, g.mio);
      if (comuni >= 3 && v > valore) { meglio = g; valore = v; }
    }
    if (meglio && valore >= 0.42) { meglio.articoli.push(x.a); continue; }
    const g = { articoli: [x.a], s: new Set(x.s), mio };
    gruppi.push(g);
    for (const w of x.s) { if (!indice.has(w)) indice.set(w, []); indice.get(w).push(g); }
  }
  // Un comunicato ripreso uguale da venti siti conta una volta sola: servono titoli diversi di gruppi diversi.
  // Una testata nazionale vale tre: venti siti locali con lo stesso lancio non fanno una notizia da prima pagina.
  const uguali = t => semi(t).sort().join(' ');
  return gruppi.map(g => {
    const n = {}, s0 = new Map(g.articoli.map(a => [a, semi(a.title)]));
    s0.forEach(x => x.forEach(w => { n[w] = (n[w] || 0) + 1; }));
    const centro = a => s0.get(a).reduce((t, w) => t + n[w], 0) / Math.sqrt(s0.get(a).length || 1);   // quanto il titolo dice il fatto comune
    const dom = g.articoli.map(a => a.dominio), nazionali = new Set(dom.filter(d => NAZIONALI.test(d)).map(d => d)).size;
    const testate = Math.min(new Set(dom.map(gruppo)).size, new Set(g.articoli.map(x => uguali(x.title))).size), s = sezione(g.articoli);
    return { articoli: g.articoli.sort((a, b) => NAZIONALI.test(b.dominio) - NAZIONALI.test(a.dominio) || centro(b) - centro(a)), testate, nazionali, peso: testate + nazionali * 2, sezione: s.id, sicura: s.sicura, nera: g.articoli.filter(a => NERA.test(a.title)).length > g.articoli.length / 3 };
  }).sort((a, b) => b.peso - a.peso || b.articoli.length - a.articoli.length);
}

// ---------- Prima pagina ----------
// Un grande fatto si divide in tanti titoli diversi (l'attacco, la reazione, il voto). Per riconoscerlo si guarda quali parole
// compaiono oggi molto più del solito, e in quante testate nazionali. "Il solito" è frequenze-it.json: 47.000 titoli presi da GDELT lungo un anno.
// Leggi e decisioni pubbliche pesano di più, spettacolo e costume di meno.
// La cronaca nera pesa la metà: riempie i giornali tutti i giorni.
const STAGIONALI = new Set(semi('natale natalizio natalizi natalizie befana epifania pasqua pasquale ferragosto botti fuochi artificio saldi concerto concertone brindisi piazza festa auguri veglione messa').concat('capod', 'natal', 'attac', 'hack', 'hacke', 'omicid', 'vittim', 'indaga', 'accus', 'scont'))
// Decisioni che toccano tutti: leggi, governo, Parlamento, bollette, scioperi
const PUBBLICO = P('manovra legge(?![\\p{L}]) decret governo consiglio_dei_ministri senato parlamento quirinale mattarella meloni referendum elezion pension bollett tasse irpef scioper corte_costituzionale terremot alluvion pace(?![\\p{L}]) tregua');
function primaPagina(lista, articoli, quante = 40) {
  const solito = require('./frequenze-it.json').ogni10000, it = articoli.filter(a => !a.paese), df = {}, naz = {};
  for (const a of it) for (const w of semi(a.title)) {
    df[w] = (df[w] || 0) + 1;
    if (NAZIONALI.test(a.dominio)) (naz[w] = naz[w] || new Set()).add(a.dominio);
  }
  const tema = {};
  for (const w of Object.keys(naz)) if (!/^\d/.test(w) && !STAGIONALI.has(w) && naz[w].size >= 4 && (solito[w] || 0) <= 62 && (df[w] / it.length) * 1e4 >= 2 * (solito[w] || 1)) tema[w] = naz[w].size;
  const voto = f => {
    const n = {};
    f.articoli.forEach(a => semi(a.title).forEach(w => { n[w] = (n[w] || 0) + 1; }));
    const temi = Object.keys(n).filter(w => tema[w] && n[w] >= f.articoli.length * 0.4).sort((a, b) => tema[b] - tema[a]), t = temi[0];
    const nazionale = Math.min(1, 0.4 + f.nazionali * 0.3);      // un fatto senza testate nazionali non sale per il suo tema
    return { tema: t || '', temi, voto: (f.peso + (t ? tema[t] * 2 * nazionale : 0)) * (f.nera && f.sezione !== 'esteri' ? 0.5 : 1) * (['cultura', 'gossip', 'sport', 'moda'].includes(f.sezione) ? 0.6 : 1)
      * (f.articoli.filter(a => PUBBLICO.test(a.title)).length >= f.articoli.length / 2 ? 1.25 : 1) };
  };
  const con = lista.map(f => ({ ...f, ...voto(f) })), casa = {};
  for (const f of con) if (f.tema) (casa[f.tema] = casa[f.tema] || {})[f.sezione] = ((casa[f.tema] || {})[f.sezione] || 0) + 1;
  // un grande tema ha la sua sezione: la guerra resta in Esteri e non invade Cultura o Ambiente
  for (const f of con) { const c = Object.entries(casa[f.tema] || {}).sort((a, b) => b[1] - a[1])[0]; if (c && c[1] >= 5 && c[0] !== f.sezione) f.altrove = true; }
  return con.sort((a, b) => b.voto - a.voto).slice(0, quante);
}
// I fatti da tenere sempre accessibili: uno per tema, al massimo uno di cronaca nera, niente sport
function importanti(prima, quanti = 5) {
  const out = [], temi = new Set();
  for (const f of prima) {
    if (f.sezione === 'sport' || f.sezione === 'gossip' || (f.tema && temi.has(f.tema)) || (f.nera && f.sezione !== 'esteri' && out.some(x => x.nera && x.sezione !== 'esteri')) || out.some(x => Q.simili(x.articoli[0].title, f.articoli[0].title))) continue;
    out.push(f); f.temi.forEach(t => temi.add(t));
    if (out.length >= quanti) break;
  }
  return out;
}

// I titoli per scrivere una sezione: i fatti più seguiti, ognuno con al massimo cinque testate diverse, così l'AI può confrontarle.
// Una sezione ha bisogno di almeno MINIMO fatti sicuri; sotto, resta senza testo nuovo invece di riempirsi di notizie deboli.
const MINIMO = 4;
// In Moda valgono i fatti (nomine, sfilate, aziende, mostre), non i consigli su trucco e vestiti. In Gossip servono le persone.
const ADATTA = {
  tecnologia: t => !/(?<![\p{L}])(?:promo|scontat|sconto|offert|amazon|coupon|a partire da|canone zero|ottimo prezzo)|€|ora costa/iu.test(t),
  sport: t => !/(?<![\p{L}])(?:matrimoni|nozze|spos[aoi](?![\p{L}])|fidanzat|amore|gossip|ex moglie|wanda|cenone|vacanz|olio motore|collagene|menopausa|dieta|look|pneumatic|aerei|patente|ricett)/iu.test(t),
  moda: t => /(?<![\p{L}])(moda|sfilat|stilist|passerell|maison|griffe|fashion|atelier|sartori|lusso|design|gucci|kering|armani|prada|lvmh|versace|valentino|fendi|dior|chanel|moncler|dolce ?(?:&|e) ?gabbana|ferragamo|zegna|bulgari|pitti|salone del mobile|occhialeria|calzatur|tessil)/iu.test(t)
    && !/giusy versace|outfit|tendenz|unghie|nails|manicure|capelli|acconciatur|make-?up|trucco|labbra|rossetto|scarpe con|cosa (?:vedere|mettere|regalare)|come (?:abbinare|indossare)|must have|regal[oi]|collant|matita|look (?:da|per)|idee(?![\p{L}])/iu.test(t),
  gossip: t => !/le pen|televisione d.informazione|catering|laurea|tachicardia|ferragosto si chiama|pistola/iu.test(t) && !NERA.test(t),
};
const LOCALE = /(?<![\p{L}])(comune|comunale|assessor|sindac|quartiere|frazione|raccolta (?:dei )?rifiuti|minibond|consiglier|provincia|parcheggi|pro loco|variazioni)/iu;
function perSezione(lista, id, quanti = 24, aperte = [], salta = new Set()) {
  const ok = ADATTA[id] || (() => true);
  const mie = lista.filter(f => f.sezione === id && f.sicura && !f.altrove && ok(f.articoli[0].title) && (f.testate > 1 || f.nazionali || f.articoli.some(a => PER_TESTATA.some(([s, r]) => s === id && r.test(a.dominio)))) && (f.nazionali || !f.articoli.every(a => LOCALE.test(a.title))));
  // guerra, morti e violenze: servono almeno due testate nazionali sullo stesso fatto
  const provato = f => f.nazionali >= 2 || !Q.tragedia(f.articoli.slice(0, 8).map(a => a.title));
  const libere = aperte.filter(a => a.sezioni.includes(id)).slice(0, 3), out = [], posto = quanti - libere.length;
  const perTema = {};
  for (const f of mie) {
    if (!provato(f) || salta.has(mie.indexOf(f))) continue;
    if (f.tema && (perTema[f.tema] = (perTema[f.tema] || 0) + 1) > 2) continue;      // non più di due fatti sullo stesso tema
    const visti = new Set(), testi = new Set();
    for (const a of f.articoli) {
      const g = gruppo(a.dominio), t = semi(a.title).sort().join(' ');
      if (visti.has(g) || testi.has(t) || visti.size >= 5 || !ok(a.title)) continue;
      visti.add(g); testi.add(t); out.push({ ...a, fatto: mie.indexOf(f) });
    }
    if (out.length >= posto) break;
  }
  return { items: [...out.slice(0, posto), ...libere.map((a, n) => ({ ...a, fatto: `a${n}` }))], fatti: mie.length };
}

// Titoli esteri sull'Italia: per ogni Paese i fatti ripresi da più testate, poi gli altri
function dallEstero(articoli, perPaese = 4) {
  return PAESI.flatMap(([paese]) => fatti(articoli.filter(a => a.paese === paese)).slice(0, perPaese).map(f => f.articoli[0]));
}

// ---------- Fonti con licenza aperta ----------
// Testi che si possono riusare anche a fini commerciali, citando la fonte. Le foto sono escluse. Se una non risponde, se ne fa a meno.
const CC = (v, n) => ({ licenza: `CC BY ${v}`, licenza_url: `https://creativecommons.org/licenses/by/${v}/deed.${n}` });
const APERTE = [
  { nome: 'Istat', sito: 'https://www.istat.it', feed: 'https://www.istat.it/feed/', ore: 48, sezioni: ['economia'], solo: /\/(?:comunicato-stampa|statistiche-today|report|statistica-flash)\//, ...CC('4.0', 'it') },
  { nome: 'Commissione europea', sito: 'https://italy.representation.ec.europa.eu', feed: 'https://italy.representation.ec.europa.eu/node/2/rss_it', ore: 48, sezioni: ['esteri'], ...CC('4.0', 'it') },
  { nome: 'Global Voices', sito: 'https://it.globalvoices.org', feed: 'https://it.globalvoices.org/feed/', ore: 72, sezioni: ['esteri'], ...CC('3.0', 'it') },
];
async function fontiAperte({ agente = 'Concetto/1.0', adesso = Date.now() } = {}) {
  const out = [];
  for (const f of APERTE) {
    try {
      const res = await fetch(f.feed, { headers: { 'User-Agent': agente }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const voci = (await res.text()).match(/<item[\s>][\s\S]*?<\/item>/g) || [];
      const prendi = (v, t) => entita(((v.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '')).trim();
      const mie = voci.map(v => ({ title: prendi(v, 'title').replace(/\s+/g, ' '), link: prendi(v, 'link'), data: prendi(v, 'pubDate') || prendi(v, 'dc:date') }))
        .filter(v => v.title.split(' ').length >= 4 && /^https:/.test(v.link) && adesso - Date.parse(v.data) < f.ore * 36e5 && !Q.esclusa(v.title) && (!f.solo || f.solo.test(v.link)))
        .slice(0, 4).map(v => ({ ...v, nome: f.nome, sourceUrl: f.sito, sezioni: f.sezioni, licenza: { licenza: f.licenza, licenza_url: f.licenza_url, modifiche: 'testo rielaborato' } }));
      console.log(`${f.nome}: ${mie.length} notizie recenti su ${voci.length}`);
      out.push(...mie);
    } catch (err) { console.warn(`  ⚠ ${f.nome}: ${err.message}`); }
  }
  return out;
}
const nazionale = a => NAZIONALI.test(a.dominio);

module.exports = { fontiAperte, nazionale, dallEstero, MINIMO, perSezione, semi, apriZip, leggiRighe, marca, scarica, fatti, primaPagina, importanti, sezione, CREDITO, titoloPulito };
