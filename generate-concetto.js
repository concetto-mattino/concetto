// ============================================================
// Concetto — Generatore Edizioni Quotidiane
// ============================================================
// Gira su GitHub Actions ogni giorno (server-side, nessun browser
// coinvolto: niente problemi di CORS). Per ogni categoria: legge
// i fatti del giorno da GDELT e dalle fonti aperte (vedi notizie.js), chiede al
// modello gratuito (vedi ai.js) di sintetizzarli nello
// stesso formato usato dall'app, salva tutto in edizioni/it/oggi.json,
// in un archivio datato e in edizioni/it/archivio/indice.json.
// ============================================================

const fs = require('fs');
const path = require('path');
const Q = require('./qualita.js');

const AI = require('./ai.js');
const { giorno } = require('./giorno.js');
const I = require('./indicatori.js');
const B = require('./buone.js');
const { pagina } = require('./pagina.js');
const Comandi = require('./comandi.js');
const N = require('./notizie.js');
const R = require('./rubriche.js');
const G = require('./giudice.js');
const { delicate } = require('./delicate.js');

// Discese a più livelli (contesto, storia, collegamento): spente nel test A.
// Per accenderle: variabile DISCESE = si nelle impostazioni di GitHub. Da spente ogni parola colorata ha una sola spiegazione breve.
const DISCESE = /^s[iì]$/i.test(String(process.env.DISCESE || '').trim());

const TUTTE = [
  { id: 'italia',    label: 'Italia' },
  { id: 'esteri',    label: 'Esteri' },
  { id: 'economia',  label: 'Economia' },
  { id: 'tecnologia',label: 'Tecnologia' },
  { id: 'sport',     label: 'Sport' },
  { id: 'cultura',   label: 'Cultura & Spettacolo' },
  { id: 'gossip',    label: 'Gossip' },
  { id: 'ambiente',  label: 'Ambiente' },
  { id: 'moda',      label: 'Moda & Lifestyle' },
  { id: 'concettoplus', label: 'Concètto+', kind: 'plus' },
];
// SOLO=italia,esteri genera soltanto quelle sezioni (serve alla prova veloce)
const SOLO = String(process.env.SOLO || '').split(',').map(x => x.trim()).filter(Boolean);
const SCELTE = SOLO.length ? TUTTE.filter(c => SOLO.includes(c.id)) : TUTTE;

// Il motore si presenta sempre con il proprio nome
const AGENTE = `Concetto/1.0${process.env.GITHUB_REPOSITORY ? ` (+https://github.com/${process.env.GITHUB_REPOSITORY})` : ''}`;
// Testate che hanno chiesto di non essere usate: variabile TESTATE_ESCLUSE, nomi o indirizzi separati da virgola
const ESCLUSE = String(process.env.TESTATE_ESCLUSE || '').toLowerCase().split(',').map(x => x.trim()).filter(Boolean);

// I titoli arrivano raggruppati per fatto: l'AI ne sceglie uno e usa solo quelli, così due notizie non si mescolano più
function buildPrompt(items, isPlus, categoryLabel, { unSolo = false, esclusi = new Set() } = {}) {
  const gruppi = [...new Set(items.map(i => i.fatto))].filter(g => !esclusi.has(g));
  const list = gruppi.map((g, k) => {
    const suoi = items.filter(h => !esclusi.has(h.fatto)).map((h, i) => [i + 1, h]).filter(([, h]) => h.fatto === g);
    return `FATTO ${k + 1}${suoi[0][1].vecchia ? ` (notizia del ${suoi[0][1].vecchia})` : ''}${suoi.some(([, h]) => h.primaPagina) ? ' ★' : ''}\n${suoi.map(([n, h]) => `${n}. ${isPlus ? `[${h.paese}] ` : ''}${h.title}`).join('\n')}`;
  }).join('\n\n');
  return `Sei un bravo giornalista italiano. Scrivi per un quotidiano chiaro, preciso e gentile, letto da ragazzi e adulti. Oggi è il ${dataRoma(new Date())}.

Qui sotto ci sono titoli veri di oggi${isPlus ? ', da giornali esteri che parlano dell\'Italia (il Paese è tra parentesi quadre)' : ` per la sezione "${categoryLabel}"`}. Sono raggruppati per fatto: i titoli di uno stesso FATTO raccontano la stessa notizia.

${list}

COME LAVORARE
${unSolo ? '- Leggi tutti i titoli del fatto e capisci bene chi ha fatto che cosa, a chi, dove.' : `- Scegli UN SOLO fatto: il più importante${isPlus ? '' : ' (★ = oggi è in prima pagina)'} tra quelli che capisci con certezza. Preferisci quelli con più titoli, e scarta pubblicità, promozioni di giornali, programmi tv e opinioni. Leggi tutti i suoi titoli e capisci bene chi ha fatto che cosa, a chi, dove. Se restano dubbi, scegli un altro fatto. Mai salute o sanità.
- Dimentica gli altri fatti: non mescolare mai due notizie.`}
${items.some(h => h.vecchia) ? '- I fatti con una data tra parentesi sono dei giorni scorsi. Se ne scegli uno, non scrivere "oggi", "ieri" o "domani". Prendi quelli di oggi solo se sono notizie vere.\n' : ''}- Se un titolo del gruppo parla d'altro, ignoralo. Un record o un primato vale solo per chi lo ha nei titoli.
- Non fare nomi di minori, vittime, malati, indagati o altre persone private: di' "un uomo di 32 anni". I personaggi pubblici si nominano.
- Scrivi soltanto ciò che quei titoli dicono. Non aggiungere cifre, date, cause, cariche, luoghi o previsioni: le tue conoscenze possono essere vecchie.
- "Dopo" non vuol dire "a causa di". Se i titoli danno cifre diverse per la stessa cosa, non scriverla. "Mai così alti dal 2016" non è un record assoluto: di' "i più alti dal 2016".
- Ogni affermazione deve stare in un titolo. Non unire due titoli per crearne una nuova: se uno dice "usata una bomba potente" e un altro "colpite 27 province", non vuol dire che quella bomba ha colpito 27 province.
- Se un titolo è in dubbio o fa una domanda ("giallo", "forse", "secondo", "?"), il dubbio resta anche nella frase: non diventa un fatto certo.
- Di una persona reale non scrivere che è fuggita, ha mentito o ha sbagliato: di' che cosa ha fatto con parole neutre ("non ha risposto ai giornalisti").
- Racconta il fatto, mai i giornali: niente "secondo i titoli" o "i media sottolineano".
- Non scambiare chi agisce e chi subisce. Non usare una città al posto di un governo o della polizia.
- Italiano corretto e naturale, come lo direbbe una persona colta a voce. Parole tue, non quelle dei titoli.
- Rispetto per tutti: niente ironia su popoli, persone, vittime o tragedie. Niente morali e niente giudizi.

CHE COSA SCRIVERE
1. "frase": una sola frase completa, da 10 a 16 parole, con il punto finale. Chi non sa nulla della notizia deve capirla subito, senza restare con una domanda: non "un nuovo record", ma quale. Frase con verbo e articoli, non un titolo di giornale. Di' la cosa concreta: non "ha fatto un discorso importante", ma che cosa ha detto. Se il fatto ne richiama uno passato, nominalo: non "che cosa è accaduto a Crans", ma "il rogo di Crans-Montana".
2. "approfondimento": due frasi, al massimo 40 parole in tutto, che aggiungono altri particolari presenti nei titoli dello stesso fatto. Se i titoli dicono poco, scrivine una sola.
3. "ritagli" (obbligatori, almeno 2): da 2 a 4 pezzi della frase che meritano una spiegazione, di una, due o tre parole, COPIATI IDENTICI dalla frase. Scegli nomi propri e parole meno comuni. Mai date, numeri, verbi o parole che un ragazzo delle medie conosce già (autobus, Capodanno, vittoria, record, feriti). Meglio due parole interessanti che quattro ovvie. Per ognuno:
   - "text": le parole copiate
   - "type": "name" per persone, luoghi, aziende e istituzioni; "unusual" per una parola poco comune; "deepdive" per un concetto
   - "detail": che cosa significa, come in un dizionario per ragazzi, in una frase di 6-20 parole. Deve spiegare davvero e restare vera sempre, non solo oggi. Per i "name" lascia ""
   - "voce": il titolo esatto della voce di Wikipedia in italiano che spiega quelle parole (per esempio "Consiglio di sicurezza delle Nazioni Unite"); "" se non esiste
${DISCESE ? `   - "contesto": una frase di 25 parole al massimo che dice che cosa c'entra nel fatto di oggi, solo con ciò che dicono i titoli
` : ''}   - "tema": "geografia", "storia", "scienza", "arte" (anche musica, cinema, spettacolo), "parole" (lingua, termini rari) o "societa" (economia, politica, sport)
4. "aforisma": una frase breve, al massimo 14 parole, che aiuti a ricordare questo fatto tra un anno. Deve riprendere una parola importante della frase e aggiungere un'immagine, un contrasto o un pensiero. Non deve ridire la notizia, e non deve giudicare nessuno. Se il fatto parla di morti, violenze o tragedie, o se non te ne viene una buona, scrivi "": è una risposta giusta.
5. "gancio": una frase, al massimo 25 parole, che spiega perché l'aforisma ricorda questo fatto. Se l'aforisma è vuoto, "".
6. "fonti": i numeri dei titoli che hai usato, al massimo 4, tutti dello stesso FATTO.
7. "foto": una o due parole IN INGLESE, concrete e generiche, per cercare una fotografia (per esempio "parliament", "football stadium"). Mai nomi di persone, squadre o marchi.

ESEMPIO, con titoli inventati: "Venezia, il ticket d'ingresso torna da aprile" e "Contributo di accesso a Venezia, si parte ad aprile: 5 euro".
Frase sbagliata: "Da aprile chi visita Venezia in giornata pagherà 5 euro." ("in giornata" non è nei titoli)
Frase giusta: "Da aprile per entrare a Venezia si pagherà di nuovo un contributo di 5 euro."
Spiegazione giusta di "contributo": "Somma di denaro che si versa per sostenere un servizio o una spesa comune."
Spiegazione sbagliata: "Negoziazione economica e regolazione turistica." Sono parole difficili che non spiegano nulla.
Aforisma giusto: "Venezia ha una porta d'acqua, e ad aprile torna il biglietto."
Aforisma sbagliato: "Venezia ad aprile costerà di nuovo." Ripete la notizia e basta.

Rileggi tutto prima di rispondere. Rispondi SOLO con questo JSON, senza altro testo:
{"frase":"...","ritagli":[{"text":"...","type":"name","detail":"","voce":"...",${DISCESE ? '"contesto":"...",' : ''}"tema":"geografia"}],"aforisma":"...","gancio":"...","approfondimento":"...","fonti":[1,2],"foto":"..."}`;
}

const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- Una sola edizione al giorno (data di Roma) ----------
const ARCHIVIO_GIORNI = 366;   // un anno di memoria: serve ai collegamenti con le edizioni passate
const INIZIO = Date.now();
const MINUTI_MASSIMI = 40;   // poi salva quello che ha: il resto lo completa il lancio successivo
const inTempo = () => Date.now() - INIZIO < MINUTI_MASSIMI * 60000;


function dataRoma(d) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
function oraRoma(d) {
  return parseInt(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hour12: false }).format(d), 10) % 24;
}
// Pausa fissa tra una categoria e la successiva (sia in caso di successo che di errore)
const PAUSA_TRA_CATEGORIE_MS = 8000;

// Trasforma l'elenco di numeri scelti dal modello in fonti cliccabili (testata + link)
function buildFonti(usedNumbers, items) {
  const validi = (Array.isArray(usedNumbers) ? usedNumbers : [])
    .map(Number)
    .filter(n => Number.isInteger(n) && n >= 1 && n <= items.length)
    .map(n => items[n - 1]);
  const scelti = validi;   // mai fonti messe d'ufficio: senza indicazione valida il testo viene rifatto
  const fonti = [];
  const viste = new Set();
  for (const it of scelti) {
    const url = it.link || it.sourceUrl;
    const chiave = it.nome || url;
    if (!url || !chiave || viste.has(chiave)) continue;
    viste.add(chiave);
    fonti.push({ nome: it.nome || 'fonte', url, pubblicato: it.data, ...(it.licenza || {}), ...(it.paese ? { paese: it.paese } : {}) });
    if (fonti.length >= 4) break;
  }
  return fonti;
}

// ---------- Foto illustrativa (Pexels): opzionale, non blocca mai l'edizione ----------
const PEXELS_KEY = process.env.PEXELS_API_KEY || '';

function pulisciParolaFoto(v) {
  if (typeof v !== 'string') return '';
  const parole = v.toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 3);
  const testo = parole.join(' ');
  return testo.length >= 3 ? testo : '';
}

function hashTesto(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0;
  return h;
}

async function cercaFotoPexels(query, catId) {
  try {
    const url = `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&per_page=30&orientation=landscape`;
    const res = await fetch(url, { headers: { Authorization: PEXELS_KEY } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const j = await res.json();
    const giorno = new Date().toISOString().split('T')[0];
    const p = Q.scegliFoto(j.photos, query, hashTesto(giorno + catId));
    if (!p) { console.warn(`  ⚠ Nessuna foto pertinente per "${query}"`); return null; }
    return {
      url: p.src.large,
      alt: p.alt || '',
      autore: p.photographer || '',
      autore_url: p.photographer_url || '',
      pagina: p.url || '',
    };
  } catch (err) {
    console.warn(`  ⚠ Foto non trovata per "${query}": ${err.message}`);
    return null;
  }
}

// ---------- Prima pagina: serve a riconoscere le notizie più importanti ----------
let PRIMA = [], IMPORTANTI = [], LUTTO = null;
const TITOLI_USATI = [];   // solo in memoria: i titoli dei giornali non finiscono nei file pubblici
let ARTICOLI = null, FATTI = [];
const ITALIANI = () => ARTICOLI.filter(a => !a.paese);
// Una sola lettura per tutta l'edizione: sezioni, prime pagine, lutto e buone notizie usano gli stessi articoli
async function leggiNotizie() {
  if (ARTICOLI) return;
  ARTICOLI = await N.scarica({ agente: AGENTE, escluse: ESCLUSE });
  FATTI = N.primaPagina(N.fatti(ITALIANI()), ARTICOLI, Infinity);      // dal più importante al meno
  for (const f of FATTI) f.articoli[0].altri = f.articoli.slice(1).map(a => a.title);
  const prima = FATTI.slice(0, 40);
  PRIMA = prima.map(f => f.articoli[0]);
  IMPORTANTI = N.importanti(prima).map(f => f.articoli[0]);
  LUTTO = PRIMA.length ? I.lutto(prima.slice(0, 10).flatMap(f => f.articoli.filter(N.nazionale)), ITALIANI().filter(N.nazionale), Q.simili, 200) : null;
  if (LUTTO) console.log(`Segnale: ${LUTTO.motivo} (${LUTTO.fonti.map(f => f.nome).join(', ')})`);
  APERTE = await N.fontiAperte({ agente: AGENTE });
  console.log(`Fatti: ${FATTI.length}, in prima pagina: ${IMPORTANTI.map(i => i.title).join(' | ')}`);
}
let APERTE = [];

// Sezione senza abbastanza notizie vere: quel giorno non esce. Non è un errore e non si riprova.
class SenzaNotizie extends Error {}

const CONFRONTO = [];   // solo se la variabile CONFRONTO vale si: consuma quota, quindi nelle prove normali è spento
const CONFRONTA = /^s[iì]$/i.test(String(process.env.CONFRONTO || '').trim());
// Nessuna sezione resta vuota: se le notizie di oggi non bastano si leggono quelle dei tre giorni prima, un giorno alla volta.
// Non si riprende ciò che Concètto ha già raccontato. Valgono gli stessi controlli, e il lettore vede la data (notizia_del).
const VECCHI = [];      // un elenco di fatti per ogni giorno letto
const VECCHI_ESTERI = [];
const GIA_USCITE = { frasi: [], link: new Set() };
async function giornoPrima(k) {
  while (VECCHI.length < k) {
    const n = VECCHI.length + 1;
    console.log(`  Leggo anche le notizie di ${n === 1 ? 'un giorno' : `${n} giorni`} prima`);
    let l = [];
    try { l = await N.scarica({ adesso: Date.now() - n * 86400000, agente: AGENTE, escluse: ESCLUSE }); } catch (err) { console.warn(`  ⚠ giorni prima: ${err.message}`); }
    for (const a of l) a.vecchia = dataRoma(new Date(a.data));
    const nuovo = a => !GIA_USCITE.link.has(a.link) && !GIA_USCITE.frasi.some(f => Q.simili(f, a.title));
    const it = l.filter(a => !a.paese);
    const ff = it.length ? N.primaPagina(N.fatti(it), l, Infinity) : [];
    for (const f of ff) f.articoli[0].altri = f.articoli.slice(1).map(a => a.title);
    VECCHI.push(ff.filter(f => f.articoli.slice(0, 5).every(nuovo)));
    VECCHI_ESTERI.push(N.dallEstero(l).filter(nuovo));
  }
}
const GIORNI_PRIMA = 3;
async function generateCategory(cat, { recupero = false } = {}) {
  console.log(`→ Genero: ${cat.label}`);
  let items, fatti;
  // i fatti già bocciati due volte lasciano il posto ad altri
  const salta = recupero ? new Set(Q.persi[cat.id] || []) : new Set();
  const raccogli = k => {
    if (cat.kind === 'plus') {
      items = [...N.dallEstero(ARTICOLI), ...VECCHI_ESTERI.slice(0, k).flat()].map((a, n) => ({ ...a, fatto: n })).filter(a => !salta.has(a.fatto)).slice(0, 24);
      fatti = items.length;
    } else {
      ({ items, fatti } = N.perSezione([...FATTI, ...VECCHI.slice(0, k).flat()], cat.id, 24, APERTE, salta));
      fatti = new Set(items.map(i => i.fatto)).size;
    }
  };
  raccogli(0);
  if (ITALIANI().length >= 1500 || recupero) for (let k = 1; k <= GIORNI_PRIMA && fatti < (k > 1 ? 8 : N.MINIMO) && inTempo(); k++) { await giornoPrima(k); raccogli(k); }
  console.log(`  fatti adatti: ${fatti}, titoli: ${items.length}`);
  if (!ARTICOLI.length && !items.length) throw new Error('GDELT non ha risposto');
  if (fatti < N.MINIMO && !recupero && ITALIANI().length < 1500) throw new Error(`GDELT ha risposto solo in parte: ${ITALIANI().length} titoli`);
  if (!fatti) throw new SenzaNotizie('nessun fatto adatto, nemmeno nei giorni prima');

  for (const i of items) i.primaPagina = Q.posizione(i.title, PRIMA.slice(0, 15)) >= 0;
  if (CONFRONTA) CONFRONTO.push({ cat, items });
  const prompt = esclusi => buildPrompt(items, cat.kind === 'plus', cat.label, { esclusi });
  const parsed = await Q.generaTesto(AI.chiedi, prompt, items, { lang: 'it', oggi: dataRoma(new Date()), id: cat.id });

  const vecchie = parsed.fonti.map(n => items[n - 1].vecchia).filter(Boolean).sort();
  const del = vecchie.length === parsed.fonti.length ? vecchie.pop() : '';
  parsed.importanza = del ? 0 : Q.importanza(parsed.fonti.map(n => items[n - 1].title), PRIMA, cat.id);      // una notizia di riserva non apre l'edizione
  const titoli = parsed.fonti.map(n => items[n - 1].title), segnali = delicate(titoli);
  TITOLI_USATI.push(...titoli);
  const fonti = buildFonti(parsed.fonti, items);
  if (DISCESE) await Q.aggiungiStoria(parsed.segments);
  else Q.senzaDiscese(parsed.segments);
  delete parsed.fonti;
  const parolaFoto = pulisciParolaFoto(parsed.foto);
  delete parsed.foto;

  const out = { id: cat.id, label: cat.label, ...(del ? { notizia_del: del } : {}), ...parsed, fonti, ...(segnali.length ? { parole_delicate: segnali } : {}) };
  if (parolaFoto) out.parola_foto = parolaFoto;
  if (PEXELS_KEY) {
    // prima il soggetto della notizia, poi quello fisso della sezione; se non c'è nulla di adatto, nessuna foto
    const foto = (parolaFoto && await cercaFotoPexels(parolaFoto, cat.id)) || await cercaFotoPexels(Q.FOTO_SEZIONE[cat.id], cat.id);
    if (foto) out.foto = foto;
  }
  if (cat.kind === 'plus') {
    out.paesi = [...new Set(items.map(i => i.paese).filter(Boolean))];
  }
  return out;
}

// Segnale per il workflow: vale true solo se all'ultimo lancio utile (dalle 6) manca ancora qualche sezione
function scriviEsito({ incompleto }) {
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `incompleto=${incompleto}\n`);
}

async function aforismaDelGiorno(results, core) {
  const l = core.filter(id => results[id].frase && !results[id].stale && !Q.tragedia([results[id].frase, results[id].approfondimento || '']));
  if (!l.length) return;
  try {
    const p = G.leggiJson(await AI.chiedi(`Sei un autore di aforismi italiani: brevi, limpidi, sorprendenti, mai cattivi. Ecco le notizie di oggi:
${l.map((id, i) => `${i + 1}. ${results[id].frase} ${results[id].approfondimento || ''}`).join('\n')}

Scrivi due aforismi per ogni notizia, al massimo 14 parole ciascuno. Ognuno deve far tornare in mente quella notizia tra un anno: riprende una sua parola importante e aggiunge un'immagine, un contrasto o un pensiero.
Non ridire la notizia, non dare consigli, non fare la morale, non giudicare nessuno. Niente cifre. Italiano naturale.
Esempi. Notizia: "Il lago Cecita ospita molti uccelli migratori." Sbagliato: "Il lago Cecita accoglie gli uccelli migratori." Giusto: "Il lago non chiede i documenti a chi arriva volando."
Rispondi solo con questo JSON: {"aforismi": [{"notizia": 1, "testo": "..."}]}`, 2));
    const voci = (p.aforismi || []).map(x => ({ id: l[Number(x && x.notizia) - 1], testo: Q.ortografia(x && x.testo).replace(/^[«“"]+|[»”"]+$/g, '') }))
      .filter(x => x.id && x.testo && x.testo.split(' ').length >= 5 && x.testo.split(' ').length <= 18 && !Q.esclusa(x.testo) && !Q.ripete(x.testo, results[x.id].frase));
    for (const id of l) if (results[id].aforisma) voci.push({ id, testo: results[id].aforisma });
    if (!voci.length) return;
    const g = G.leggiJson(await AI.controlla(`Scegli l'aforisma che apre un quotidiano italiano letto anche nelle scuole.
${voci.map((x, i) => `${i + 1}. "${x.testo}" (notizia: ${results[x.id].frase})`).join('\n')}

Il migliore ha senso da solo, è in italiano corretto, sorprende, fa tornare in mente la sua notizia e non dice niente di falso. Scarta quelli che ripetono la notizia, fanno la morale, giudicano, suonano banali o non si capiscono. Se nessuno è davvero buono scegli 0: è una risposta giusta.
Rispondi solo con questo JSON: {"scelto": 0}`)), v = voci[Number(g.scelto) - 1];
    for (const id of l) delete results[id].del_giorno;
    if (!v) { for (const id of core) { delete results[id].aforisma; delete results[id].autore; delete results[id].gancio; } return; }
    const c = results[v.id];
    if (c.aforisma !== v.testo) delete c.gancio;
    Object.assign(c, { aforisma: v.testo, autore: Q.FIRMA_AFORISMI, del_giorno: true });
    console.log(`Aforisma del giorno: ${v.testo}`);
  } catch (err) { console.warn(`  ⚠ aforisma del giorno: ${err.message}`); }
}

// Prova veloce: la stessa notizia scritta da ogni AI, compresa quella della beta. Così si confrontano ad armi pari. Non va mai online.
async function confronto() {
  const righe = ['', '### Confronto: la stessa notizia scritta da ogni AI', ''];
  for (const { cat, items } of CONFRONTO.filter((x, i, l) => l.findIndex(y => y.cat.id === x.cat.id) === i).slice(0, 2)) {
    const scelto = (items.find(i => i.primaPagina) || items[0]).fatto, suoi = items.filter(i => i.fatto === scelto);
    righe.push(`**${cat.label}.** Notizia di partenza: ${suoi.slice(0, 3).map(i => `[${i.nome}](${i.link})`).join(' · ')}`, '');
    for (const r of await AI.aOgnuna(buildPrompt(suoi, cat.kind === 'plus', cat.label, { unSolo: true }))) {
      if (r.errore) { righe.push(`- **${r.chi}**: non ha risposto (${r.errore})`); continue; }
      const { out, gravi } = Q.esamina(r.testo, suoi, { lang: 'it', oggi: dataRoma(new Date()) });
      let note = gravi;
      if (out && Q.tragedia(suoi.map(i => i.title))) delete out.aforisma;
      if (out) await Q.spiegaParole(out.segments, out.frase, AI.chiedi);
      if (out) try { note = [...gravi, ...(await G.sezione(out, suoi.map(i => i.title), r.chi)).motivi]; } catch (err) { note = [...gravi, err.message]; }
      righe.push(`- **${r.chi}**: ${out ? `${out.frase} *${out.approfondimento}* Aforisma: ${out.aforisma || 'nessuno.'} Parole: ${out.segments.filter(s => s.type !== 'plain').map(s => `«${s.text}»: ${s.detail}`).join(' ') || 'nessuna'}` : 'risposta inutilizzabile'}${note.length ? `\n  - Il controllo dice: ${note.join('; ')}` : '\n  - Il controllo dice: va bene'}`);
    }
    righe.push('');
  }
  return righe;
}

async function main() {
  const dataDir = path.join(__dirname, '..', 'edizioni', 'it');   // ogni nazione ha la sua cartella
  const archivioDir = path.join(dataDir, 'archivio');
  const oggiPath = path.join(dataDir, 'oggi.json');

  // Edizione precedente: serve come ripiego se una categoria non riesce
  let precedente = null;
  try { precedente = JSON.parse(fs.readFileSync(oggiPath, 'utf8')); } catch (_) {}

  // Comandi a mano: con Concètto fermo, o dopo un ritorno all'edizione precedente, non si scrive niente
  const provaSola = String(process.env.RIGENERA || '').toLowerCase() === 'true', st = Comandi.stato();
  if (!provaSola && (st.fermo || st.salta === dataRoma(new Date()))) {
    console.log(st.fermo ? 'Concètto è fermo: per ripartire usa «Comandi di Concètto».' : "Oggi vale l'edizione precedente: la prossima esce domani.");
    scriviEsito({ incompleto: false });
    return;
  }
  // i pezzi ritirati a mano oggi non si rifanno
  const ritirate = !provaSola && precedente && precedente.data === dataRoma(new Date()) ? precedente.ritirate || [] : [];
  const CATEGORIES = SCELTE;   // una sezione ritirata resta al suo posto con il solo avviso, quindi non si rifà

  const results = {};
  // Se l'edizione di oggi esiste già, tiene le sezioni riuscite e rifà solo quelle mancanti.
  // Così i lanci di recupero non consumano richieste inutili (RIGENERA=true rifà tutto).
  const rigenera = String(process.env.RIGENERA || '').toLowerCase() === 'true';
  if (!rigenera && precedente && precedente.versione === 2 && precedente.data === dataRoma(new Date())) {
    for (const cat of CATEGORIES) {
      const c = precedente.categorie && precedente.categorie[cat.id];
      if (c && !c.stale) results[cat.id] = c;
    }
  }
  // sezioni che oggi non hanno abbastanza notizie vere: non escono e non si riprovano
  const senza = !rigenera && precedente && precedente.data === dataRoma(new Date()) ? [...(precedente.senza_notizie || [])] : [];
  const giaPronte = Object.keys(results).length;
  if (CATEGORIES.every(c => results[c.id] || senza.includes(c.id))) {
    // il comando a mano sul lutto vale anche a edizione già pronta
    const oggi = precedente.data, c = I.comando(oggi, process.env.LUTTO);
    if (c.deciso && !!(precedente.indicatori && precedente.indicatori.lutto) !== !!c.valore) {
      const { lutto: _via, ...g } = precedente.giorno || {};
      const nuova = { ...precedente, indicatori: I.indicatori(oggi, c.valore), giorno: { ...g, ...(c.valore ? { lutto: c.valore.motivo } : {}) } };
      for (const f of [oggiPath, path.join(archivioDir, `${oggi}.json`)]) fs.writeFileSync(f, JSON.stringify(nuova, null, 2));
      fs.writeFileSync(path.join(dataDir, 'oggi.html'), pagina(nuova));
      console.log(c.valore ? 'Lutto acceso a mano.' : 'Lutto spento a mano.');
    }
    console.log("L'edizione di oggi è già completa: non c'è altro da fare.");
    scriviEsito({ incompleto: false });
    return;
  }
  if (giaPronte) console.log(`Edizione di oggi già iniziata: ${giaPronte} sezioni pronte, completo le altre.`);
  // Senza quota una prova non dice niente: si ferma subito. Di notte si aspetta il lancio dopo, e solo dalle 4 si usa la riserva.
  const senzaQuota = () => {
      const nota = `La quota gratuita di Cloudflare è finita. ${rigenera ? 'Questa prova non vale. Riprova domani: la quota si rinnova ogni giorno.' : 'Ci riprova il lancio dopo.'}`;
      console.log(nota);
      if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `## ⏸️ Quota gratuita finita\n\n${nota}\n`);
      scriviEsito({ incompleto: !rigenera && oraRoma(new Date()) >= 5 });
      if (!rigenera && !precedente) process.exit(1);      // prima uscita di sempre: non c'è ancora niente da mettere online
    };
  if (!(await AI.verifica()) && (rigenera || AI.esaurita())) { senzaQuota(); return; }
  await leggiNotizie();
  const archivio = (fs.existsSync(archivioDir) ? fs.readdirSync(archivioDir) : []).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f < `${dataRoma(new Date())}.json`).sort().reverse()
    .slice(0, 30).map(f => { try { return JSON.parse(fs.readFileSync(path.join(archivioDir, f), 'utf8')); } catch (_) { return null; } }).filter(e => e && e.versione === 2 && e.categorie);
  for (const c of archivio.slice(0, 14).flatMap(e => Object.values(e.categorie))) { if (c.frase) GIA_USCITE.frasi.push(c.frase); for (const f of c.fonti || []) GIA_USCITE.link.add(f.url); }
  let daRiprovare = [];
  const errori = {};

  // Primo passaggio: una categoria alla volta, con pausa SEMPRE (anche dopo un errore)
  for (const cat of CATEGORIES) {
    if (results[cat.id] || senza.includes(cat.id)) continue;
    if (AI.esaurita() || !inTempo()) {
      errori[cat.id] = { categoria: cat.label, errore: AI.esaurita() ? 'quota AI esaurita' : 'tempo scaduto' };
      continue;
    }
    try {
      results[cat.id] = await generateCategory(cat);
    } catch (err) {
      if (err instanceof SenzaNotizie) { console.log(`– ${cat.label}: ${err.message}`); senza.push(cat.id); continue; }
      console.error(`✗ Errore su "${cat.label}":`, err.message);
      errori[cat.id] = { categoria: cat.label, errore: err.message };
      daRiprovare.push(cat);
    }
    await sleep(PAUSA_TRA_CATEGORIE_MS);
  }

  // Secondo passaggio: le categorie fallite, dopo una pausa più lunga
  if (daRiprovare.length && !AI.esaurita() && inTempo()) {
    console.log(`\nRiprovo ${daRiprovare.length} categorie dopo una pausa di 60s...`);
    await sleep(60000);
    for (const cat of daRiprovare) {
      try {
        results[cat.id] = await generateCategory(cat, { recupero: true });
        delete errori[cat.id];
      } catch (err) {
        console.error(`✗ Ancora errore su "${cat.label}":`, err.message);
        errori[cat.id] = { categoria: cat.label, errore: err.message };
      }
      await sleep(PAUSA_TRA_CATEGORIE_MS);
    }
  }

  const nuove = Object.keys(results).length - giaPronte;
  const ultimoLancio = oraRoma(new Date()) >= 5;   // prima delle 5 una sezione mancante non è un errore: ci riprova il lancio dopo
  if (nuove === 0 && giaPronte) {
    console.log('\nNessuna sezione nuova in questo lancio: restano quelle già pronte.');
    scriviEsito({ incompleto: ultimoLancio });
    return;
  }
  if (nuove === 0) {
    // Non sovrascrivo l'ultima edizione buona con un file vuoto
    console.error('\nNessuna categoria generata: lascio invariata l\'edizione precedente.');
    if (AI.esaurita()) { senzaQuota(); return; }
    process.exit(1);
  }

  // Per le categorie fallite, riuso quella di ieri (segnata come non aggiornata)
  for (const cat of CATEGORIES) {
    // l'edizione più recente in cui la sezione c'era; ogni testo già uscito porta la sua data
    const da = [precedente, ...archivio].find(e => e && e.versione === 2 && e.categorie && e.categorie[cat.id] && e.categorie[cat.id].frase && !e.categorie[cat.id].ritirato), prev = da && da.categorie[cat.id];
    if (!results[cat.id] && prev) {
      const quando = prev.stale_da || da.data;
      results[cat.id] = { ...prev, autore: Q.FIRMA_AFORISMI, stale: true, stale_da: quando, stale_ed: prev.stale_ed || da.edizione || '', notizia_del: prev.notizia_del || quando };
      delete results[cat.id].del_giorno;
      console.log(`↺ "${cat.label}": mantenuta la versione precedente.`);
    }
  }

  const now = new Date();
  const dataISO = dataRoma(now);
  const edizione = 'mattina';
  const idEdizione = dataISO;
  const erroriList = Object.values(errori);
  const leggi = nome => { try { return JSON.parse(fs.readFileSync(path.join(dataDir, nome), 'utf8')); } catch (_) { return null; } };
  const passate = fs.existsSync(archivioDir)
    ? fs.readdirSync(archivioDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f < `${dataISO}.json`).sort().reverse().map(f => leggi(`archivio/${f}`)).filter(Boolean)
    : [];
  if (DISCESE) Q.aggiungiCollegamenti(results, dataISO, passate);
  const voci = !DISCESE ? {} : Q.usaVoci(results, leggi('voci.json'), precedente && precedente.versione === 2 ? precedente.voci : null);
  const aMano = I.comando(dataISO, process.env.LUTTO);
  const segnaleLutto = aMano.deciso ? aMano.valore : PRIMA.length ? LUTTO : precedente && precedente.data === dataISO && precedente.indicatori && precedente.indicatori.lutto;
  // santo e meteo dai servizi, anniversario dal file già controllato, lutto solo se c'è il segnale
  const primaOggi = precedente && precedente.data === dataISO ? precedente.giorno : null;
  const { lutto: _l, ...salvato } = primaOggi || {};
  const delGiorno = (await giorno(dataISO, salvato)) || {};
  // anniversario: solo se il giorno non ha già una ricorrenza. accadde: un secondo fatto per la fascia "Accadde oggi".
  if (ritirate.includes('storia')) Object.assign(delGiorno, { accadde: (salvato || {}).accadde });
  if (!delGiorno.anniversario && !delGiorno.accadde && !ritirate.includes('storia')) {
    const ieri = passate[0] && passate[0].giorno && passate[0].giorno.anniversario;
    const gia = passate.flatMap(p => [(p.giorno || {}).anniversario, (p.giorno || {}).accadde]).filter(Boolean).map(a => a.motivo);
    const prendi = async escluso => {
      const a = I.anniversario(dataISO, { temaIeri: ieri ? ieri.tema : '', gia, escluso });
      if (!a) return null;
      const s = { wiki: a.voce, discesa: a.discesa };
      delete a.voce;
      if (DISCESE) await Q.aggiungiStoria([s]); else delete a.discesa;
      return a;
    };
    const festa = I.ricorrenze(dataISO).length > 0;
    const a = festa ? null : await prendi();
    if (a) delGiorno.anniversario = a;
    const b = await prendi(a ? a.motivo : '');
    if (b) delGiorno.accadde = b;
  }
  if (segnaleLutto) delGiorno.lutto = segnaleLutto.motivo;
  // Solo Buone Notizie!: per ultima, così le sezioni hanno la precedenza sulle richieste all'AI. Nella prova veloce c'è comunque.
  let buone = precedente && precedente.data === dataISO && !rigenera ? precedente.buone_notizie : null;
  const dallaStoria = l => l.every(n => n.anno);
  if (!ritirate.includes('buone') && (!buone || dallaStoria(buone))) {
    console.log('→ Genero: Solo Buone Notizie!');
    const giaDette = [...Object.values(results).filter(r => !r.ritirato).map(r => r.frase), ...TITOLI_USATI, ...IMPORTANTI.map(x => x.title),
      ...passate.slice(0, 7).flatMap(p => (p.buone_notizie || []).map(n => n.titolo))].filter(Boolean);
    const nuovaBuone = await B.buone({
      dataISO, giaDette,
      cerca: q => FATTI.map(f => f.articoli[0]).filter(a => q.every(r => r.test(a.title))),
      chiedi: AI.esaurita() || !inTempo() ? null : AI.chiedi,
      giaStoria: [delGiorno.anniversario && delGiorno.anniversario.motivo, delGiorno.accadde && delGiorno.accadde.motivo, ...passate.flatMap(p => (p.buone_notizie || []).filter(n => n.anno).map(n => n.titolo))].filter(Boolean),
    });
    if (!buone || !dallaStoria(nuovaBuone)) buone = nuovaBuone;
  }
  // ora in cui sono pronte tutte le sezioni di oggi; manca finché l'edizione è incompleta
  const completa = !SOLO.length && CATEGORIES.every(c => senza.includes(c.id) || (results[c.id] && !results[c.id].stale));
  // Le notizie di prima pagina, riscritte con parole di Concètto (una richiesta all'AI, due al massimo)
  let importanti = !rigenera && precedente && precedente.data === dataISO ? precedente.importanti : null;
  if (!importanti && !ritirate.includes('importanti')) {
    console.log('→ Genero: Dalle prime pagine');
    importanti = await B.primePagine(IMPORTANTI, AI.esaurita() || !inTempo() ? null : AI.chiedi);
  }
  // L'aforisma del giorno apre l'edizione: se ne scrivono altri sulle notizie del CORE e un'altra AI sceglie il migliore, o nessuno.
  if (!AI.esaurita() && !AI.risparmio() && inTempo() && !Object.values(results).some(c => c.del_giorno && c.aforisma && !c.stale)) await aforismaDelGiorno(results, Q.apertura(results, dataISO).core || []);
  // Le strisce leggere: Brunch dal Mondo, AI Generation, Il Numero, video, libro. Per ultime: non tolgono richieste alle notizie.
  const [utente, spazio] = String(process.env.GITHUB_REPOSITORY || 'concetto-mattino/concetto').split('/');
  const strisce = await R.strisce({
    dataISO, ritirate, fatti: FATTI, altri: async () => { await giornoPrima(1); return VECCHI.flat(); }, dir: dataDir, agente: AGENTE, base: `https://${utente.toLowerCase()}.github.io/${spazio}/edizioni/it/`,
    precedente: precedente && precedente.data === dataISO && !rigenera ? precedente : null,
    giaDette: [...Object.values(results).filter(r => !r.ritirato).map(r => r.frase), ...(buone || []).map(n => n.titolo), ...(importanti || []).map(n => n.titolo)].filter(Boolean),
    chiedi: () => (AI.esaurita() || !inTempo() ? null : AI.chiedi),
  });
  const output = {
    versione: 2,
    generato_il: now.toISOString(),
    data: dataISO,
    ...(completa ? { completa_il: now.toISOString() } : {}),
    edizione,
    id_edizione: idEdizione,
    indicatori: I.indicatori(dataISO, segnaleLutto),
    giorno: Object.keys(delGiorno).length ? delGiorno : undefined,
    ...(buone && buone.length ? { buone_notizie: buone } : {}),
    ...Q.apertura(results, dataISO, { citazioni: leggi('citazioni.json'), discese: leggi('discese.json') }),
    ...(Object.keys(voci).length ? { voci } : {}),
    importanti: importanti && importanti.length ? importanti : undefined,
    categorie: results,
    ...strisce,
    ...(senza.length ? { senza_notizie: senza } : {}),
    crediti: [{ ...N.CREDITO, per: 'fatti del giorno' }, { nome: 'Wikipedia', url: 'https://it.wikipedia.org/', licenza: 'CC BY-SA 4.0', licenza_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it', modifiche: 'testi rielaborati', per: 'spiegazioni delle parole' }],
    ...(ritirate.length ? { ritirate, ritirate_il: precedente.ritirate_il } : {}),
    errori: erroriList.length ? erroriList : undefined
  };
  Comandi.applicaRitiri(output);
  Comandi.conRitirati(output);

  fs.mkdirSync(archivioDir, { recursive: true });
  fs.writeFileSync(oggiPath, JSON.stringify(output, null, 2));
  fs.writeFileSync(path.join(dataDir, 'oggi.html'), pagina(output));   // la stessa edizione, leggibile senza script
  fs.writeFileSync(path.join(archivioDir, `${idEdizione}.json`), JSON.stringify(output, null, 2));

  if (!SOLO.length) Comandi.registra(output);
  // Registro degli orari, ultimi 60 giorni: a che ora (italiana) l'edizione era completa. Va online pochi minuti dopo.
  if (!SOLO.length) {
    const ora = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }).format(now);
    const registro = ((leggi('orari.json') || {}).giorni || []).filter(g => g.data !== dataISO);
    registro.push({ data: dataISO, completa: completa ? ora : null, sezioni: TUTTE.filter(c => results[c.id] && !results[c.id].stale).length });
    fs.writeFileSync(path.join(dataDir, 'orari.json'), JSON.stringify({ giorni: registro.slice(-60) }, null, 2));
  }

  // Archivio: un anno (oppure svuotato del tutto se richiesto a mano dal workflow)
  const svuota = String(process.env.SVUOTA_ARCHIVIO || '').toLowerCase() === 'true';
  const limite = Date.parse(dataISO + 'T00:00:00Z') - ARCHIVIO_GIORNI * 86400000;
  for (const f of fs.readdirSync(archivioDir)) {
    if (!/^\d{4}-\d{2}-\d{2}(-sera)?\.json$/.test(f)) continue;
    const giorno = Date.parse(f.slice(0, 10) + 'T00:00:00Z');
    const daCancellare = svuota ? f !== `${idEdizione}.json` : giorno < limite;
    if (daCancellare) {
      fs.unlinkSync(path.join(archivioDir, f));
      console.log(`🗑  Archivio: eliminata ${f}`);
    }
  }

  R.pulisciLibri(dataDir, [output, ...fs.readdirSync(archivioDir).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => leggi(`archivio/${f}`))]);

  // Indice delle edizioni disponibili (serve al sito per le frecce "edizione precedente/successiva")
  const date = fs.readdirSync(archivioDir)
    .filter(f => /^\d{4}-\d{2}-\d{2}(-sera)?\.json$/.test(f))
    .map(f => f.replace('.json', ''))
    .sort();
  fs.writeFileSync(path.join(archivioDir, 'indice.json'), JSON.stringify({ date }, null, 2));

  console.log(`\nFatto. ${nuove}/${CATEGORIES.length} categorie generate ora.`);
  if (erroriList.length) {
    console.log('Categorie con errori:', erroriList.map(e => e.categoria).join(', '));
  }

  // Riepilogo leggibile nella pagina del run su GitHub + segnale per il workflow (se qualche sezione è rimasta a ieri)
  try {
    if (process.env.GITHUB_STEP_SUMMARY) {
      const righe = [`## Edizione del ${dataISO} (${edizione})`, '', `Sezioni di oggi: **${giaPronte + nuove}/${CATEGORIES.length}** (${nuove} in questo lancio)`, ''];
      for (const cat of CATEGORIES) {
        const r = results[cat.id];
        const stato = !r ? '❌ mancante' : r.stale ? `⚠️ testo già uscito il ${r.stale_da || 'giorno prima'}` : r.notizia_del ? `✅ ok, con una notizia del ${r.notizia_del}` : '✅ ok';
        righe.push(`- ${cat.label}: ${stato}`);
      }
      righe.push('', '### I testi', '');
      const { aforisma: af, colore: col, importanti: imp, core } = output;
      const g = output.giorno || {};
      if (g.santo || g.meteo) righe.push([g.santo && `Santo: ${g.santo}`, g.meteo && `Meteo: ${g.meteo.luogo}, ${g.meteo.testo}, massima ${g.meteo.gradi}°`].filter(Boolean).join(' · '), '');
      if (g.anniversario && g.anniversario.motivo) righe.push(`Anniversario: ${g.anniversario.motivo} ([${g.anniversario.fonte.nome}](${g.anniversario.fonte.url}))`, '');
      if (g.accadde && g.accadde.motivo) righe.push(`Accadde oggi: ${g.accadde.motivo} ([${g.accadde.fonte.nome}](${g.accadde.fonte.url}))`, '');
      const ind = output.indicatori;
      righe.push(`Indicatori: ${[...(ind.ricorrenze || []).map(x => x.nome), `${ind.stagione.primo_giorno ? 'primo giorno di ' : ''}${ind.stagione.nome}`, ind.lutto ? `⚠️ ${ind.lutto.motivo}` : 'nessun segnale di lutto'].join(' · ')}`, '');
      if (af && af.testo) righe.push(`> **${af.testo}** — ${af.firma || af.autore}`, '', `Apre: ${(results[output.apertura] || {}).label || '-'} · Colore: ${col ? `${col.tema} (${col.motivo})` : '-'} · CORE: ${(core || []).join(', ')}`, '');
      if (output.buone_notizie) righe.push(`### ${B.TITOLO}`, '', ...output.buone_notizie.filter(n => n.fonti).map(n => `- ${n.titolo} ([${n.fonti[0].nome}](${n.fonti[0].url}))${n.anno ? ' (dalla storia)' : ''}`), '');
      for (const cat of CATEGORIES) {
        const r = results[cat.id];
        if (!r || r.stale || r.ritirato) continue;
        righe.push(`**${cat.label}.** ${r.frase}`, '');
        for (const x of r.segments.filter(x => x.type !== 'plain')) {
          righe.push(`- *${x.text}* (${x.tema}): ${x.detail}`);
          const livelli = (x.voce && voci[x.voce] ? voci[x.voce].discesa : x.discesa) || [];
          for (const l of livelli) if (l.livello !== 'spiegazione') righe.push(`  - ${l.livello}: ${l.testo}${l.fonte && l.fonte.url ? ` ([${l.fonte.nome}](${l.fonte.url}))` : ''}`);
        }
        const bozze = Q.bozze[cat.id];
        righe.push('', `Approfondimento: ${r.approfondimento}`, '', `Aforisma: ${r.aforisma || 'nessuno'}`, '', `Scritto da: ${r.scritto_da || '-'}. Controllato da: ${r.controllato_da || '-'}`, '', `Fonti: ${r.fonti.map(f => `[${f.nome}](${f.url})`).join(' · ')}`, '', ...(bozze && bozze.length ? [`Bozze scartate prima: ${bozze.join(' ')}`, ''] : []));
      }
      const link = l => (l || []).map(f => `[${f.nome}](${f.url})`).join(' · ');
      righe.push('### Le strisce leggere', '');
      for (const [id, nome] of Object.entries(R.NOMI)) {
        if (id === 'entertainment') continue;   // il video si aggiunge solo ai file messi online: vedi video.js
        const v = id === 'libro' ? output[id] : (output.rubriche || []).find(z => z.id === id);
        const testo = !v ? `oggi non esce${R.perche[id] ? `: ${R.perche[id]}` : ''}` : v.ritirato ? 'ritirato' : id === 'libro' ? `*${v.titolo}* di ${v.autore}, ${v.anno}. ${v.descrizione} (${link(v.fonti)})`
          : `${v.cifra ? `**${v.cifra}${v.unita ? ` ${v.unita}` : ''}** ` : ''}*${v.titolo}* ${v.testo} (${link(v.fonti)})`;
        righe.push(`- ${nome}: ${testo}`);
      }
      righe.push('');
      if (imp && imp.length) righe.push('### Dalle prime pagine', '', ...imp.map(x => `- ${x.titolo} ([${x.nome}](${x.url}))`));
      if (erroriList.length) righe.push('', '### Che cosa non è riuscito', '', ...erroriList.map(e => `- ${e.categoria}: ${e.errore}`));
      if (CONFRONTA) righe.push(...await confronto());
      righe.push('', '### Le AI usate', '', ...AI.consumo());
      fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, righe.join('\n') + '\n');
    }
    scriviEsito({ incompleto: erroriList.length > 0 && ultimoLancio });
  } catch (err) {
    console.warn('Riepilogo non scritto:', err.message);
  }
}

main().catch(err => {
  console.error('Errore fatale:', err);
  process.exit(1);
});
