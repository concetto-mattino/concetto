// ============================================================
// Concètto — Le strisce leggere in fondo alla pagina (usato da generate-concetto.js)
// ============================================================
// rubriche: Brunch dal Mondo, AI Generation, Il Numero. Poi entertainment (un video musicale) e libro.
// Regola comune: i fatti vengono sempre da una fonte, mai dall'AI. Se manca il materiale, quel giorno la striscia non c'è.
// - Brunch: lista già controllata (brunch-it.json, da Wikipedia). Nessuna richiesta all'AI.
// - AI Generation: una notizia di oggi sull'intelligenza artificiale, spiegata a tutti. Una richiesta, due al massimo.
// - Il Numero: un dato da un comunicato Istat. Il programma controlla che la cifra sia nel testo dell'Istat. Una richiesta, due al massimo.
// - Entertainment: API ufficiale di YouTube, solo canali ufficiali in video-canali.json. Lo chiama video.js, non il motore.
// - Libro: lista già controllata (libri-it.json), con immagini di pubblico dominio copiate accanto all'edizione.
// ============================================================
const fs = require('fs');
const path = require('path');
const Q = require('./qualita.js');
const B = require('./buone.js');
const G = require('./giudice.js');

const leggi = f => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, f), 'utf8')); } catch (err) { console.warn(`  ⚠ ${f}: ${err.message}`); return null; } };
const giornoN = iso => Math.floor(Date.parse(iso + 'T00:00:00Z') / 86400000);
const json = G.leggiJson;
const pulisci = s => String(s || '').replace(/\s+/g, ' ').trim();
const entita = s => s.replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&[lg]t;/g, ' ').replace(/&amp;/g, '&');
const cifre = s => (String(s || '').match(/\d+(?:[.,]\d+)*/g) || []);
const parole = s => s.split(' ').filter(Boolean).length;
const nomi = s => s.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
// Nomi propri (maiuscole non a inizio frase) che la fonte non ha
const nomiNuovi = (t, fonte) => { const f = fonte.toLowerCase(); return t.split(/(?<=[.!?:»])\s+/).flatMap(x => nomi(x).slice(1)).filter(w => /^\p{Lu}/u.test(w) && w.length > 2 && !f.includes(w.toLowerCase())); };

const perche = {};      // perché oggi una striscia non esce: si legge nel riepilogo
const IDS = { 'AI Generation': 'ai-generation', 'Il Numero': 'numero' };
// Tre tentativi: dal secondo si dice che cosa correggere, e scrive un'altra AI
async function prova(nome, chiedi, domanda, esamina, fonte) {
  let nota = '';
  const tutti = [];
  for (let k = 1; k <= (require('./ai.js').risparmio() ? 1 : 3); k++) {
    let male;
    try { const r = esamina(json(await chiedi(domanda + nota, k))); if (r.ok === null) return null; if (r.ok) { const e = await G.frasi([{ n: 1, testo: `${r.ok.cifra ? `${r.ok.cifra} ${r.ok.unita || ''}. ` : ''}${r.ok.titolo} ${r.ok.testo}`, fonte: fonte(r.ok) }]); if (!e[1]) return r.ok; male = e[1]; } else male = r.male; } catch (err) { male = err.message; }
    console.warn(`  ⚠ ${nome}, tentativo ${k}: ${male}`);
    tutti.push(male);
    nota = `\n\nLa risposta precedente è stata scartata: ${male}`;
  }
  perche[IDS[nome]] = tutti.map((x, i) => `${i + 1}) ${x}`).join(' ');
  return null;
}
// Una voce a rotazione: prima quelle legate alla data di oggi, mai una uscita di recente (finita quasi tutta la lista si ricomincia dalle più vecchie)
function daLista(lista, dataISO, usati) {
  const g = dataISO.slice(5), recenti = usati.slice(-Math.floor(lista.length * 0.8)), libere = lista.filter(x => !recenti.includes(x.id));
  const oggi = libere.find(x => (x.giorni || []).includes(g)), altre = libere.filter(x => !(x.giorni || []).length);
  return oggi || altre[(giornoN(dataISO) * 7) % Math.max(1, altre.length)] || lista[0];
}
const WIKI = url => ({ nome: 'Wikipedia', url, licenza: 'CC BY-SA 4.0', licenza_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it', modifiche: 'testo rielaborato' });

function brunch(dataISO, usati) {
  const f = leggi('brunch-it.json'), x = f && f.voci.length && daLista(f.voci, dataISO, usati);
  return x ? { id: 'brunch', voce: x.id, titolo: x.titolo, testo: x.testo, luogo: x.luogo, fonti: [WIKI(x.fonte)], generato: true } : null;
}

// ---------- AI Generation ----------
const PARLA_AI = /intelligenza artificiale|chatgpt|openai|anthropic|chatbot|deepfake|umanoid|(?<![\p{L}])(?:gemini|copilot)(?![\p{L}])|(?<![\p{L}])(?:IA|AI|Ai)(?![\p{L}])/u;
const NON_AI = /\?\s*$|borsa|azioni|titoli|raccolta da|bond|convegno|giornata|incontro|corso|webinar|ritardat|suicid|apocaliss|pornograf|uccid/iu;
// Il testo deve aggiungere qualcosa: se contiene quasi tutte le parole del titolo, lo sta ripetendo
const forti = t => [...new Set(String(t).toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length >= 5).map(w => w.slice(0, Math.max(4, w.length - 2))))];
const ripete = (titolo, testo) => { const a = forti(titolo), b = forti(testo), c = a.filter(x => b.some(y => y.startsWith(x) || x.startsWith(y))).length; return a.length >= 3 && c >= 3 && c / a.length >= 0.75 ? '"testo" ripete il titolo: deve aggiungere una spiegazione o un altro dato' : ''; };
async function aiGeneration(fatti, chiedi, giaDette) {
  const items = fatti.filter(f => !f.nera && (f.testate > 1 || f.nazionali) && f.articoli.filter(a => PARLA_AI.test(a.title)).length > f.articoli.length / 2)
    .map(f => f.articoli.find(a => PARLA_AI.test(a.title))).filter(a => !NON_AI.test(a.title) && !Q.sanitaria(a.title) && !giaDette.some(t => Q.simili(t, a.title))).slice(0, 10);
  console.log(`  AI Generation: ${items.length} notizie`);
  perche['ai-generation'] = !items.length ? 'nessuna notizia adatta tra i titoli di oggi' : !chiedi ? 'quota AI o tempo finiti' : 'l\'AI non ha trovato una notizia utile a tutti';
  if (!items.length || !chiedi) return null;
  return prova('AI Generation', chiedi, `Scrivi la rubrica "AI Generation" di un quotidiano italiano: una novità sull'intelligenza artificiale spiegata a chi non ne sa nulla. Titoli di oggi:
${items.map((i, n) => `${n + 1}. ${i.title}`).join('\n')}
${items.some(i => i.vecchia) ? 'Alcuni titoli sono di ieri o dei giorni prima: non scrivere "oggi".\n' : ''}
Scegli la più utile e curiosa per la vita di tutti. Lascia perdere borsa, polemiche e pubblicità. Solo se nessuna si capisce dal titolo rispondi {"numero": 0}.
"titolo": il fatto con parole tue, senza ricopiare il titolo, da 6 a 14 parole, punto finale. Usa solo ciò che dice il titolo: niente nomi, luoghi o numeri in più.
Se il titolo ha una cifra che conta, per esempio una percentuale, mettila nel "titolo".
"testo": una frase sola, da 10 a 28 parole, che spiega in parole semplici il concetto che serve per capire il fatto: che cos'è o come funziona. L'intelligenza artificiale non pensa e non migliora da sola: la addestrano le persone con moltissimi esempi. Non ripetere il fatto: se il titolo dice che molti vorrebbero un robot umanoide in casa, il testo spiega che cos'è un robot umanoide. Niente nomi propri nuovi, numeri, previsioni o giudizi.
Rispondi solo con questo JSON:
{"numero": 1, "titolo": "...", "testo": "..."}`, x => {
    if (Number(x.numero) === 0) return { ok: null };
    const i = items[Number(x.numero) - 1], titolo = B.rifinita(x.titolo), testo = B.rifinita(x.testo);
    if (!i) return { male: 'numero non valido' };
    const male = B.problema(titolo, i) || ripete(titolo, testo) || (parole(testo) < 6 || parole(testo) > 36 ? `"testo" ha ${parole(testo)} parole` : '')
      || (cifre(testo).some(c => !cifre(i.title).includes(c)) ? '"testo" contiene numeri' : '') || (nomiNuovi(testo, i.title + ' AI IA Internet Italia Europa').length ? `"testo" ha nomi nuovi: ${nomiNuovi(testo, i.title).join(', ')}` : '')
      || (Q.copiata(testo, [i]) ? '"testo" ricopia il titolo' : '') || (Q.sanitaria(titolo + ' ' + testo) ? 'parla di salute' : '');
    return male ? { male } : { ok: { id: 'ai-generation', titolo, testo, fonti: [{ nome: i.nome, url: i.link, pubblicato: i.data }], ...(i.vecchia ? { notizia_del: i.vecchia } : {}), generato: true } };
  }, r => [items.find(i => i.link === r.fonti[0].url).title, '(La seconda frase è una spiegazione generale: deve essere giusta e utile, non per forza nel titolo.)']);
}

// Riserva: nessuna novità adatta, quindi si spiega un'idea dell'intelligenza artificiale partendo da Wikipedia
async function aiRiserva(dataISO, usati, chiedi) {
  const f = leggi('ai-it.json');
  if (!f || !chiedi) return null;
  const via = [...usati];
  for (let k = 0; k < 3; k++) {
    const v = daLista(f.voci, dataISO, via), d = await Q.riassunto(v.voce), t = d && d.type === 'standard' ? pulisci(d.extract).slice(0, 1200) : '';
    via.push(v.id);
    if (parole(t) < 15) continue;
    const r = await prova('AI Generation', chiedi, `Scrivi la rubrica "AI Generation" di un quotidiano italiano, letta anche da ragazzi. Oggi spiega questa idea: "${v.titolo}".
Da Wikipedia: ${t}

"testo": una o due frasi, da 14 a 36 parole in tutto, con parole tue e semplici. Usa solo ciò che dice Wikipedia, senza ricopiarlo. L'intelligenza artificiale non pensa e non vuole niente.
Rispondi solo con questo JSON:
{"testo": "..."}`, x => {
      const testo = B.rifinita(x.testo);
      const male = parole(testo) < 10 || parole(testo) > 42 ? `"testo" ha ${parole(testo)} parole` : cifre(testo).some(c => !cifre(t).includes(c)) ? '"testo" ha numeri che la fonte non ha'
        : nomiNuovi(testo, `${v.titolo} ${v.voce} ${t} AI IA`).length ? `"testo" ha nomi nuovi: ${nomiNuovi(testo, `${v.titolo} ${v.voce} ${t} AI IA`).join(', ')}` : Q.copiata(testo, [{ title: t }], 8) ? '"testo" ricopia Wikipedia' : '';
      return male ? { male } : { ok: { id: 'ai-generation', voce: v.id, titolo: v.titolo, testo, fonti: [{ ...WIKI(d.content_urls && d.content_urls.desktop ? d.content_urls.desktop.page : `https://it.wikipedia.org/wiki/${encodeURIComponent(v.voce.replace(/ /g, '_'))}`) }], generato: true } };
    }, () => [t]);
    if (r) return r;
  }
  return null;
}

// ---------- Il Numero ----------
// Riserva: dati Istat già controllati a mano (numeri-it.json). Nessuna richiesta all'AI.
function numeroRiserva(dataISO, usati) {
  const f = leggi('numeri-it.json'), v = f && daLista(f.voci.filter(x => !usati.includes(x.url)).length > 2 ? f.voci.filter(x => !usati.includes(x.url)) : f.voci, dataISO, usati);
  return v ? { id: 'numero', voce: v.id, cifra: v.cifra, ...(v.unita ? { unita: v.unita } : {}), titolo: v.titolo, testo: v.testo, periodo: v.periodo,
    fonti: [{ nome: 'Istat', url: v.url, licenza: 'CC BY 4.0', licenza_url: 'https://creativecommons.org/licenses/by/4.0/deed.it', modifiche: 'testo rielaborato' }], generato: true } : null;
}
// Prima i temi vicini alla vita di tutti, poi gli indicatori tecnici. Niente sanità né delitti.
const VICINO = /nonni|nipoti|famigli|matrimon|separazion|popolazion|natalit|nascit|giovani|bambin|scuol|istruzion|tv, radio|lettur|libri|music|muse|cultur|viagg|turism|vacanz|sport|tempo libero|uso del tempo|animali|internet|ict|abitazion|spese|consumi|prezzi al consumo|temperatura|clima|acqua|ambient|agricol|vino|cibo|mobilit|nomi|noi italia|bes/iu;
const LONTANO = /omicid|mortalit|decess|violenz|suicid|disabilit|salute|sanit|longitudinal|contesto|nota metodologic/iu;
// Mai a metà parola: si taglia alla fine dell'ultima frase intera
const intero = t => { if (t.length <= 1500) return t; const p = t.slice(0, 1500), k = Math.max(p.lastIndexOf('. '), p.lastIndexOf('; ')); return k > 400 ? p.slice(0, k + 1) : p.slice(0, p.lastIndexOf(' ')); };
async function comunicati(agente, adesso) {
  const out = [];
  for (let p = 1; p <= 6; p++) {
    let res = null;
    for (let k = 1; k <= 3 && !(res && res.ok); k++) {
      if (k > 1) await new Promise(r => setTimeout(r, 5000));
      try { res = await fetch(p === 1 ? 'https://www.istat.it/feed/' : `https://www.istat.it/feed/?paged=${p}`, { headers: { 'User-Agent': agente }, signal: AbortSignal.timeout(20000) }); } catch (err) { console.warn(`  ⚠ Istat, pagina ${p}: ${err.message}`); }
    }
    if (!res || !res.ok) break;
    for (const v of (await res.text()).match(/<item>[\s\S]*?<\/item>/g) || []) {
      const g = t => pulisci(entita((v.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || ''));
      const x = { title: g('title'), link: g('link'), data: g('pubDate'), testo: intero(pulisci(`${g('description')} ${g('content:encoded')}`)) };
      if (/istat\.it\/(comunicato-stampa|statistiche-today|report|statistica-flash)\//.test(x.link) && !LONTANO.test(x.title) && adesso - Date.parse(x.data) < 35 * 86400000 && cifre(x.testo).length >= 3) out.push(x);
    }
  }
  return out;
}
const radici = t => pulisci(t).toLowerCase().split(/[^\p{L}]+/u).filter(w => w.length >= 5).map(w => w.slice(0, w.length - 2));
async function numero({ chiedi, usati, agente, adesso = Date.now() }) {
  if (!chiedi) { perche.numero = 'quota AI o tempo finiti'; return null; }
  const tutti = (await comunicati(agente, adesso)).filter(c => !usati.includes(c.link));
  const punti = c => (VICINO.test(c.title) ? 6 : 0) - (adesso - Date.parse(c.data)) / 86400000 / 4;
  // se il primo comunicato non dà un testo buono, si prova con il secondo
  const due = tutti.sort((a, b) => punti(b) - punti(a)).slice(0, 2);
  for (const c of due) { const r = await unNumero(c, tutti, chiedi); if (r) return r; }
  if (!due.length) perche.numero = 'nessun comunicato Istat nuovo o Istat non risponde';
  return null;
}
async function unNumero(c, tutti, chiedi) {
  console.log(`  Il Numero: ${tutti.length} comunicati Istat ancora da raccontare${c ? `, scelto: ${c.title}` : ''}`);
  const [, titolo0, periodo] = c.title.match(/^(.*?)\s*[–—-]\s*((?:Ann[oi]|[IV]+ trimestre|Gennaio|Febbraio|Marzo|Aprile|Maggio|Giugno|Luglio|Agosto|Settembre|Ottobre|Novembre|Dicembre).*)$/i) || [, c.title, ''];
  const frasi = c.testo.split(/(?<=[\p{L}\d%)][.;])\s+(?=\p{Lu})/u);
  return prova('Il Numero', chiedi, `Scrivi la rubrica "Il Numero" di un quotidiano italiano: un solo dato, facile da ricordare. Fonte Istat, "${c.title}":
${c.testo}

Scegli il dato più sorprendente e comprensibile a tutti, non una variazione tecnica.
"cifra": il numero copiato identico dalla fonte, con il suo simbolo se c'è (per esempio "24,3%").
"unita": la parola che nella fonte segue subito il numero, se serve (per esempio "euro"); altrimenti stringa vuota.
"titolo": che cosa misura quel numero, in italiano naturale con gli articoli, da 4 a 12 parole, senza ripeterlo. Per esempio "i nipoti che ha in media ogni nonno".
"testo": una frase sola, da 10 a 26 parole, con parole tue, che aggiunge qualcosa al titolo, per esempio un confronto o un altro dato della stessa fonte, usando solo ciò che dice la fonte. Non ripetere il titolo con altre parole. Niente cause o giudizi che la fonte non dà.
Rispondi solo con questo JSON:
{"cifra": "...", "unita": "", "titolo": "...", "testo": "..."}`, x => {
    const cifra = pulisci(x.cifra), unita = pulisci(x.unita).toLowerCase(), titolo = pulisci(x.titolo).replace(/\.$/, ''), testo = B.rifinita(x.testo);
    const n = cifre(cifra), dentro = (t, s) => new RegExp(`(?<![\\d.,])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d]|[.,]\\d)`, 'u').test(t);
    if (n.length !== 1 || cifra.length > 14) return { male: '"cifra" deve contenere un solo numero' };
    // il numero, con il suo simbolo o la sua unità, deve essere in una frase della fonte che parla della stessa cosa
    const intero = cifra.includes('%') || unita ? `${n[0]}${cifra.includes('%') ? '%' : ` ${unita}`}` : n[0];
    const frase = frasi.filter(f => dentro(f, intero)).sort((a, b) => radici(titolo + testo).filter(r => b.toLowerCase().includes(r)).length - radici(titolo + testo).filter(r => a.toLowerCase().includes(r)).length)[0];
    if (!frase) return { male: `"${intero}" non è scritto così nella fonte` };
    if (radici(`${titolo} ${testo}`).filter(r => frase.toLowerCase().includes(r)).length < 2) return { male: 'titolo e testo non parlano di ciò che quel numero misura' };
    const inventati = cifre(`${titolo} ${testo}`).filter(k => !dentro(`${c.title} ${c.testo}`, k));
    if (inventati.length) return { male: `numeri che la fonte non ha: ${inventati.join(', ')}` };
    if (parole(titolo) < 3 || parole(titolo) > 16 || parole(testo) < 8 || parole(testo) > 34) return { male: 'titolo o testo di lunghezza sbagliata' };
    if (nomiNuovi(testo, `${c.title} ${c.testo} Istat Italia`).length) return { male: `nomi che la fonte non ha: ${nomiNuovi(testo, c.testo).join(', ')}` };
    if (ripete(titolo, testo)) return { male: ripete(titolo, testo) };
    if (Q.sanitaria(`${titolo} ${testo}`)) return { male: 'parla di salute' };
    return { ok: { id: 'numero', cifra, ...(unita && !cifra.toLowerCase().includes(unita) ? { unita } : {}), titolo, testo, ...(periodo ? { periodo } : {}),
      fonti: [{ nome: 'Istat', url: c.link, pubblicato: c.data, licenza: 'CC BY 4.0', licenza_url: 'https://creativecommons.org/licenses/by/4.0/deed.it', modifiche: 'testo rielaborato' }], generato: true } };
  }, () => [c.title, c.testo]);
}

// ---------- Entertainment ----------
// Prima gli ultimi 7 giorni, poi 30. Solo video ufficiali, pubblici, incorporabili, visibili in Italia, senza limiti d'età.
const UFFICIALE = /official (?:music )?video|video ?clip|video ufficiale|videoclip|official m\/?v|(?<![\p{L}])m\/?v(?![\p{L}])/iu;
const NON_VIDEO = /lyric|teaser|trailer|behind|making of|backstage|visuali[sz]er|audio|live|karaoke|cover|reaction|shorts?(?![\p{L}])|explicit|remix|dance practice|instrumental|snippet|interview|intervista/iu;
const secondi = d => { const m = String(d).match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/) || []; return (+m[1] || 0) * 3600 + (+m[2] || 0) * 60 + (+m[3] || 0); };
async function entertainment({ chiave, usati, chiedi, adesso = Date.now() }) {
  const f = leggi('video-canali.json');
  if (!chiave || !f) { console.log('  Entertainment: manca la chiave YOUTUBE_API_KEY, la striscia non esce'); return null; }
  const api = async (cosa, p) => {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/${cosa}?${new URLSearchParams(p)}`, { headers: { 'X-goog-api-key': chiave }, signal: AbortSignal.timeout(20000) });
    const d = await res.json();
    if (!res.ok) throw new Error(`YouTube HTTP ${res.status} ${((d.error || {}).errors || [{}])[0].reason || ''}`);
    return d.items || [];
  };
  // il canale vale solo se ha ancora il nome atteso
  const canali = (await api('channels', { part: 'snippet,contentDetails,statistics', id: f.canali.map(c => c.id).join(','), maxResults: 50 }))
    .filter(c => f.canali.some(x => x.id === c.id && x.nome.toLowerCase() === c.snippet.title.trim().toLowerCase()) && Number(c.statistics.subscriberCount || 0) > 200000);
  const ids = [];
  for (const c of canali) {
    try {
      for (const v of await api('playlistItems', { part: 'snippet,contentDetails', playlistId: c.contentDetails.relatedPlaylists.uploads, maxResults: 15 })) {
        const quando = Date.parse(v.contentDetails.videoPublishedAt || v.snippet.publishedAt);
        if (adesso - quando < 30 * 86400000 && UFFICIALE.test(v.snippet.title) && !NON_VIDEO.test(v.snippet.title) && !usati.includes(v.contentDetails.videoId)) ids.push(v.contentDetails.videoId);
      }
    } catch (err) { console.warn(`  ⚠ ${c.snippet.title}: ${err.message}`); }
  }
  if (!ids.length) { console.log('  Entertainment: nessun video nuovo negli ultimi 30 giorni'); return null; }
  const video = (await api('videos', { part: 'snippet,status,contentDetails,statistics', id: ids.slice(0, 50).join(',') })).filter(v => {
    const r = v.contentDetails.regionRestriction || {}, s = secondi(v.contentDetails.duration);
    return v.status.embeddable && v.status.privacyStatus === 'public' && (v.contentDetails.contentRating || {}).ytRating !== 'ytAgeRestricted' && !(r.blocked || []).includes('IT') && !(r.allowed && !r.allowed.includes('IT'))
      && s >= 90 && s <= 720 && (v.snippet.liveBroadcastContent || 'none') === 'none' && !/explicit content|parental advisory/i.test(v.snippet.description || '');
  });
  const eta = v => (adesso - Date.parse(v.snippet.publishedAt)) / 86400000, viste = v => Number((v.statistics || {}).viewCount) || 0;
  const fresche = video.filter(v => eta(v) <= 7), v = (fresche.length ? fresche : video).sort((a, b) => viste(b) - viste(a))[0];
  console.log(`  Entertainment: ${canali.length} canali, ${video.length} video adatti, ${fresche.length} dell'ultima settimana`);
  if (!v) return null;
  const nudo = pulisci(v.snippet.title).replace(/\s*[([|][^)\]|]*(?:official|video|clip|m\/?v)[^)\]|]*[)\]|]?\s*/giu, ' ').replace(/\s*[-–]?\s*(?:official (?:music )?video|video ufficiale|videoclip(?: ufficiale)?)\s*$/iu, '').trim();
  const [, a, t] = nudo.match(/^(.{2,60}?)\s+[-–—]\s+(.{1,90})$/) || [, v.snippet.channelTitle.replace(/VEVO$/, ''), nudo];
  const uscita = v.snippet.publishedAt.slice(0, 10), data = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(uscita));
  // Descrizione fissa, ricavata dai dati di YouTube: né giudizi né trame che nessuno ha controllato
  return { tipo: 'musica', titolo: t.replace(/^["“«]|["”»]$/g, ''), artista: a, descrizione: `Il nuovo video di ${a}, uscito ${/^(8|11) /.test(data) ? "l'" : 'il '}${data}.`, youtube: v.id, canale: v.snippet.channelTitle, uscita, generato: false };
}

// ---------- Libro ----------
const TIPO = b => (b[0] === 0xff && b[1] === 0xd8 ? 'jpg' : b.slice(0, 4).toString('latin1') === 'RIFF' && b.slice(8, 12).toString('latin1') === 'WEBP' ? 'webp' : '');
async function libro({ dataISO, usati, dir, agente, base }) {
  const f = leggi('libri-it.json'), x = f && f.libri.length && daLista(f.libri, dataISO, usati);
  if (!x) return null;
  const { id, giorni, immagine, seconda, fonte, ...resto } = x, cartella = path.join(dir, 'libri');
  // l'immagine si copia accanto all'edizione, così il sito non dipende da altri; se non arriva, il sito mette una sua illustrazione
  const copia = async (im, nome) => {
    if (!im) return null;
    const { file, ...credito } = im;
    for (let k = 1; k <= 2; k++) try {
      const pronta = fs.existsSync(cartella) && fs.readdirSync(cartella).find(n => n.startsWith(`${nome}.`));
      if (pronta) return { url: `${base}libri/${pronta}`, ...credito };
      const res = await fetch(file, { headers: { 'User-Agent': agente }, signal: AbortSignal.timeout(30000) });
      const b = Buffer.from(await res.arrayBuffer());
      if (!res.ok || b.length < 5000 || !TIPO(b)) throw new Error(`immagine non valida (HTTP ${res.status})`);
      fs.mkdirSync(cartella, { recursive: true });
      fs.writeFileSync(path.join(cartella, `${nome}.${TIPO(b)}`), b);
    } catch (err) { console.warn(`  ⚠ libro ${id}, ${nome}: ${err.message}`); }
    const pronta = fs.existsSync(cartella) && fs.readdirSync(cartella).find(n => n.startsWith(`${nome}.`));
    return pronta ? { url: `${base}libri/${pronta}`, ...credito } : null;
  };
  const una = await copia(immagine, id), due = una && await copia(seconda, `${id}-2`);
  return { id, ...resto, ...(una ? { immagine: una } : {}), ...(due ? { seconda: due } : {}), fonti: [{ nome: 'Biodiversity Heritage Library', url: fonte }], generato: true };
}
// Toglie le copie dei libri che nessuna edizione conservata mostra più
function pulisciLibri(dir, edizioni) {
  const cartella = path.join(dir, 'libri'), servono = edizioni.map(e => (e && e.libro ? JSON.stringify(e.libro) : '')).join(' ');
  if (fs.existsSync(cartella)) for (const n of fs.readdirSync(cartella)) if (!servono.includes(`/libri/${n}"`)) fs.unlinkSync(path.join(cartella, n));
}

// ---------- Tutte insieme ----------
// usati.json ricorda che cosa è già uscito. Il video non passa di qui: lo aggiunge video.js, solo ai file messi online.
const TIENI = { brunch: 400, libro: 400, numero: 60, 'ai-generation': 14 };
const NOMI = { brunch: 'Brunch dal Mondo', 'ai-generation': 'AI Generation', numero: 'Il Numero', entertainment: 'Entertainment', libro: 'Il libro' };
async function strisce({ dataISO, precedente, ritirate, fatti, altri, giaDette, chiedi, dir, agente, base }) {
  const file = path.join(dir, 'usati.json');
  let memoria = {};
  try { memoria = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (_) { /* prima volta */ }
  const usati = k => (memoria[k] || []).filter(v => v.data < dataISO && giornoN(dataISO) - giornoN(v.data) <= TIENI[k]).map(v => v.id);
  const p = precedente || {}, gia = id => (p.rubriche || []).find(r => r.id === id && r.titolo);
  // una striscia che non riesce non deve mai fermare l'edizione
  const fai = async (id, pronta, f) => {
    if (ritirate.includes(id)) return null;
    if (pronta) return pronta;
    try { const x = await f(); console.log(`  ${x ? '✓' : '–'} ${NOMI[id]}${x ? '' : ': oggi non esce'}`); return x; } catch (err) { console.warn(`  ⚠ ${NOMI[id]}: ${err.message}`); return null; }
  };
  console.log('→ Strisce leggere');
  const br = await fai('brunch', gia('brunch'), () => brunch(dataISO, usati('brunch')));
  const ai = await fai('ai-generation', gia('ai-generation'), async () => {
    const no = [...giaDette, ...usati('ai-generation')], via = memoria['ai-generation'] || [];
    return await aiGeneration(fatti, chiedi && chiedi(), no)
      || (altri && chiedi && chiedi() ? await aiGeneration(await altri(), chiedi(), no).catch(() => null) : null)
      || aiRiserva(dataISO, via.map(x => x.id), chiedi && chiedi());
  });
  const nu = await fai('numero', gia('numero'), async () => await numero({ chiedi: chiedi && chiedi(), usati: usati('numero'), agente }).catch(() => null) || numeroRiserva(dataISO, usati('numero')));
  const li = await fai('libro', p.libro && p.libro.titolo && p.libro.immagine ? p.libro : null, () => libro({ dataISO, usati: usati('libro'), dir, agente, base }));
  const oggi = { brunch: br && br.voce, 'ai-generation': ai && (ai.voce || ai.titolo), numero: nu && (nu.voce || nu.fonti[0].url), libro: li && li.id };
  for (const k of Object.keys(TIENI)) memoria[k] = [...(memoria[k] || []).filter(v => giornoN(dataISO) - giornoN(v.data) <= TIENI[k] && (v.data !== dataISO || !oggi[k])), ...(oggi[k] ? [{ data: dataISO, id: oggi[k] }] : [])];
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(memoria, null, 1));
  const rubriche = [br, ai, nu].filter(Boolean);
  return { ...(rubriche.length ? { rubriche } : {}), ...(li ? { libro: li } : {}) };
}

module.exports = { perche, strisce, pulisciLibri, NOMI, brunch, aiGeneration, numero, entertainment, libro, daLista };
