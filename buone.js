// ============================================================
// Concètto — Rubrica "Solo Buone Notizie!" (usato da generate-concetto.js)
// ============================================================
// 1. Tra i titoli del giorno cerca quelli su natura, cultura, solidarietà, scoperte, diritti e storie di persone.
// 2. Regole fisse scartano sport, politica di parte, pubblicità, cronaca nera, sanità e ciò che l'edizione racconta già.
// 3. Una sola richiesta all'AI (due se la prima risposta è inutilizzabile): sceglie da una a tre notizie e scrive le frasi.
// 4. Se non c'è nulla di adatto, o l'AI non risponde, una buona notizia della storia, con l'anno. Mai una inventata.
// ============================================================
const Q = require('./qualita.js');
const G = require('./giudice.js');
// Tutti i titoli che abbiamo sullo stesso fatto: più sono, meno l'AI deve indovinare
const titoli = i => [i.title, ...(i.altri || []).filter(t => t !== i.title)].slice(0, 5);
const elenco = l => l.map(([n, i]) => `${n}. ${titoli(i).join(' // ')}`).join('\n');

const TITOLO = 'Solo Buone Notizie!';
const QUANTE = 3;
const AMBITI = { natura: 'scienza', cultura: 'arte', solidarieta: 'societa', scoperte: 'scienza', diritti: 'storia', persone: 'societa' };

const R = l => new RegExp(`(?<![\\p{L}])(?:${l})`, 'iu');
// Ogni ricerca ha due gruppi di parole: il titolo deve averne almeno una per gruppo
const RICERCHE = [
  [R('volontar|solidariet|associazion|cittadin|student'), R('aiut|dona(?:no|to|ti|te)?(?![\\p{L}])|raccol(?:ta|ti|te|gono)|ripuli|regala|in dono')],
  [R('tartarug|lup[oi]|specie|foresta|oasi|aquil|orso|orsi|delfin|balen|cicogn|parco|bosco|alberi|cucciol|fenicotter'), R('salvat|ritorn|torna|rinasc|liberat|nat[oiae](?![\\p{L}])|nasc|piantat|recuperat|protett')],
  [R('muse|dipint|bibliotec|archivi|chiesa|teatr|affresc|mosaic|castell|statua|opera|manoscritt|libr'), R('restaur|ritrovat|riapr|restituit|torna|donat|recuperat|rinasc')],
  [R('archeolog|astronom|ricercator|scienziat|università|telescopi|scavi'), R('scopert|scoperta|scoprono|individuat|trovat|svel|riportat')],
  [R('diritt|prima donna|inclusion|disabil|parità|accessibil'), R('traguard|conquist|approvat|inaugura|premiat|nasce|apre')],
  [R('nonn|student|portafogl|amic|bambin|pensionat|anni'), R('restitui|ritrova(?!t[oa] mort)|laurea|diplom|salva(?:to|ta|no)?(?![\\p{L}])|premiat|riceve')],
];

// Titoli che non possono stare nella rubrica. Nel dubbio si scarta: c'è sempre la riserva storica.
const VIETATE = new RegExp([
  // sport
  'calcio', 'fantacalcio', 'serie [abc](?![\\p{L}])', 'allenator', 'infermeria', 'campionato', 'mourinho', 'champions', 'ferrari', 'formula 1', 'napoli,', 'fiorentina', 'juventus', 'inter(?![\\p{L}])', 'milan(?![\\p{L}])', 'derby', 'gol(?![\\p{L}])', 'nazionale di', 'copa', 'stadio', 'calciomercato', 'infortun',
  // politica di parte, religioni e gruppi in cerca di visibilità
  'lega(?![\\p{L}])', 'pd(?![\\p{L}])', 'm5s', 'fratelli d.italia', 'forza italia', 'azione(?![\\p{L}])', 'salvini', 'meloni', 'schlein', 'salis', 'vannacci', 'conte(?![\\p{L}])', 'trump', 'putin', 'netanyahu', 'manovra', 'governo', 'ministr', 'elezion', 'referendum', 'partit[oi](?![\\p{L}])', 'consiglier[ei]', 'senator', 'deputat', 'maggioranza', 'opposizione', 'scientology',
  // pubblicità e affari
  'scont[oi](?![\\p{L}])', 'offert[ae]', 'prezz', 'biglietti', 'azioni(?![\\p{L}])', 'borsa(?![\\p{L}])', 'bitcoin', 'cripto', 'wallet', 'investit', 'fatturato', 'sponsor', 'acquist', 'vendit', 'vende(?![\\p{L}])', 'compra(?:re|to)?(?![\\p{L}])', 'brand', 'lancia (?:la|il|un)', 'collezione moda', 'outlet', 'miliard', 'rotary', 'lions', 'banca(?![\\p{L}])', 'musk', 'scommess', 'lotteri', 'gratta',
  // dolore, reati, allarmi
  'mort[oiae](?![\\p{L}])', 'muor', 'addio', 'lutto', 'vittim', 'ucci[sd]', 'omicid', 'femminicid', 'strage', 'guerra', 'bomb', 'attacc', 'arrest', 'indagin', 'indagat', 'process[oi](?![\\p{L}])', 'condann', 'truff', 'rapin', 'furt[oi]', 'drog', 'marijuan', 'denunciat', 'violen', 'stupr', 'abus', 'incident', 'incendi', 'feri[to][oiae]?(?![\\p{L}])', 'mozzat', 'dispers', 'scompars', 'annegat', 'tomb[ae]', 'suicid', 'eutanasia', 'abort', 'tragedi', 'dramm', 'allarme', 'emergenza', 'crisi', 'minacc', 'insult', 'sequestr', 'confisc', 'polemic', 'protest', 'detenut', 'carcere', 'hacker', 'appello', 'ricordare', 'memoria di',
  // sanità, oltre alla lista comune
  'ospedal', 'clinic', 'pediatri', 'trapiant', 'cellule staminali', 'dialisi', 'trasfusion', 'donator[ie] di sangue', 'avis(?![\\p{L}])', 'protesi', 'veterinari', 'antinfiammator', 'dieta', 'benessere', 'ricover',
  // non sono notizie
  'oroscopo', 'meteo', 'video', 'trailer', 'film(?![\\p{L}])', 'canestro', 'capodanno', 'sindacat', 'legge 104', 'privacy', 'chatgpt', 'stremo', 'medicina', 'cosa (?:cambia|scade)', 'come fare', 'quali sono', 'ecco (?:come|perché|quando)', 'migliori', 'anniversar', 'curiosità', 'potrebbe', 'potrebbero',
].map(x => `(?<![\\p{L}])${x}`).join('|'), 'iu');
const FONTI_VIETATE = /pressenza|vietnam\.vn|okmedicina|mondosanit|lottomatica|tradingview|autoblog|questura|comunicat|sport|calcio|fanta|finanza|salute|sanit|imdb|cinema/i;

const adatta = i => !VIETATE.test(i.title.replace(/’/g, '\'')) && !Q.esclusa(i.title) && !FONTI_VIETATE.test(`${i.nome} ${i.sourceUrl}`)
  && i.title.split(/\s+/).length >= 6 && !/\?\s*$/.test(i.title);

// Da ogni ricerca pochi titoli, senza doppioni e senza ciò che l'edizione racconta già
function scegli(liste, giaDette) {
  const presi = [];
  for (const l of liste) {
    let n = 0;
    for (const i of l) {
      if (n >= 6) break;
      if (!adatta(i) || giaDette.some(t => Q.simili(t, i.title)) || presi.some(p => Q.simili(p.title, i.title))) continue;
      presi.push(i); n++;
    }
  }
  return presi;
}

function domanda(items) {
  return `Scrivi la rubrica "${TITOLO}" di un quotidiano italiano. Ecco titoli veri di questi giorni:
${elenco(items.map((i, n) => [n + 1, i]))}
Quando un numero ha più titoli, separati da //, raccontano lo stesso fatto: leggili insieme per capirlo bene.

Scegli da una a tre notizie davvero buone: un bene concreto già accaduto, comprensibile a chiunque in Italia, di ambiti diversi tra loro. Preferisci natura, cultura, solidarietà, scoperte, diritti, storie di persone.
Scarta pubblicità, promozioni, politica di parte, salute, sport, notizie tristi, annunci di ciò che forse accadrà e appuntamenti di interesse solo locale, come corsi, rassegne, incontri di ex studenti. Se nessuna è adatta rispondi {"notizie": []}: è una risposta giusta.
Per ognuna scrivi con parole tue, senza ricopiare il titolo, una sola frase intera, da 8 a 18 parole, con il punto finale. Chi non ha letto il titolo deve capire chi ha fatto che cosa, e dove. Se il titolo non basta per capirlo, scegli un'altra notizia. Italiano corretto. Usa solo ciò che dice il titolo: non aggiungere nomi, luoghi, numeri, cause o commenti. Non fare nomi di persone private. Mai notizie su un singolo bambino o sulla salute di qualcuno. Tono semplice e sobrio, senza punti esclamativi.
Rispondi solo con questo JSON:
{"notizie": [{"numero": 1, "ambito": "natura | cultura | solidarieta | scoperte | diritti | persone", "frase": "..."}]}`;
}

const piana = s => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, '\'').toLowerCase();
const parole = s => String(s).split(/[^\p{L}\p{N}]+/u).filter(Boolean);

function rifinita(t) {
  const frase = Q.ortografia(t).replace(/!+$/, '.');
  return frase && !/[.…?][»”"]?$/.test(frase) ? frase + '.' : frase;
}
// Che cosa non va in una frase scritta a partire da un solo titolo; vuoto se va bene
function problema(frase, i) {
  if (Q.esclusa(frase)) return 'parla di salute o di un minore riconoscibile';
  if (frase.includes(';')) return 'sembra un titolo: scrivi una frase sola, senza punto e virgola';
  const n = frase ? frase.split(' ').length : 0;
  if (n < 6 || n > 22) return `frase di ${n} parole`;
  const t = new Set(parole(piana(titoli(i).join(' ')))), fonte = titoli(i).join(' ');
  const cifre = (frase.match(/\d+/g) || []).filter(c => !(fonte.match(/\d+/g) || []).includes(c));
  const nomi = parole(frase).slice(1).filter(w => /^\p{Lu}/u.test(w) && w.length > 2 && !t.has(piana(w)));
  if (cifre.length || nomi.length) return `non è nel titolo: ${[...cifre, ...nomi].join(', ')}`;
  if (!titoli(i).some(x => Q.simili(frase, x))) return 'la frase si allontana dal titolo';
  if (Q.copiata(frase, titoli(i).map(title => ({ title })))) return 'ricopia il titolo: riscrivila con parole tue';
  return '';
}

// "Dalle prime pagine": i fatti più seguiti, raccontati con parole di Concètto. Il titolo del giornale non si pubblica mai:
// una frase che non passa i controlli non esce, e se l'AI non risponde l'elenco manca.
async function primePagine(items, chiedi) {
  const fatti = new Map();
  let nota = '';
  for (let k = 1; items.length && chiedi && k <= (require('./ai.js').risparmio() ? 1 : 2) && fatti.size < items.length; k++) {
    const l = items.map((i, n) => [n + 1, i]).filter(([n]) => !fatti.has(n)), motivi = [];
    try {
      const raw = await chiedi(`Ecco titoli di notizie di oggi:
${elenco(l)}
Quando un numero ha più titoli, separati da //, raccontano lo stesso fatto: leggili insieme per capire chi ha fatto che cosa.

Per ognuno racconta il fatto in una sola frase italiana, da 8 a 16 parole, con parole tue e un ordine diverso da quello del titolo. Chi non ha letto i titoli deve capire tutto: di' chi, che cosa e dove. "Dopo" non vuol dire "a causa di": se un titolo dice che una cosa viene dopo un'altra, non scrivere che ne dipende. Non usare una città al posto di un governo o della polizia. Scrivi frasi complete, con gli articoli, come le diresti a voce: mai lo stile dei titoli ("Inizia tregua Capodanno" è sbagliato, "È iniziata la tregua di Capodanno" è giusto). Se un numero racconta più cose, scegline una. Non fare nomi di vittime, indagati o altre persone private. Usa solo ciò che dicono i titoli: non aggiungere nomi, luoghi, numeri, cariche, cause o commenti. Di' la cosa concreta: non "ha fatto un discorso importante", ma che cosa ha detto. Scrivi i numeri in cifre ("2,1%", "25 migranti"). Tono sobrio, punto finale.
Rispondi solo con questo JSON:
{"frasi": [{"numero": 1, "frase": "..."}]}${nota}`, k);
      const buoni = new Map();
      for (const x of G.leggiJson(raw).frasi || []) {
        const i = (l.find(([n]) => n === Number(x.numero)) || [])[1], frase = rifinita(x.frase);
        const male = i ? problema(frase, i) : 'numero non valido';
        if (male) motivi.push(`frase ${x.numero}: ${male}`); else buoni.set(Number(x.numero), { titolo: frase, nome: i.nome, url: i.link, pubblicato: i.data, generato: true });
      }
      const e = await G.frasi([...buoni].map(([n, x]) => ({ n, testo: x.titolo, fonte: titoli(items[n - 1]) })));
      for (const [n, x] of buoni) if (e[n]) motivi.push(`frase ${n} («${x.titolo}»): ${e[n]}`); else fatti.set(n, x);
    } catch (err) { motivi.push(err.message); }
    if (motivi.length) { console.warn(`  ⚠ prime pagine, tentativo ${k}: ${motivi.join('; ')}`); nota = `\n\nDa correggere: ${motivi.join('; ')}`; }
  }
  return [...fatti].sort((a, b) => a[0] - b[0]).map(([, x]) => x);
}

// Accetta solo frasi che si possono ricondurre al titolo: niente numeri o nomi propri che il titolo non ha
function controlla(raw, items) {
  let p;
  try { p = G.leggiJson(raw); } catch (_) { return { ok: [], errore: 'JSON non valido' }; }
  if (!Array.isArray(p.notizie)) return { ok: [], errore: 'manca "notizie"' };
  const ok = [], motivi = [];
  for (const x of p.notizie) {
    const i = items[Number(x && x.numero) - 1];
    const no = m => motivi.push(`notizia ${x && x.numero}: ${m}`);
    if (!i) { no('numero non valido'); continue; }
    const frase = rifinita(x.frase), male = problema(frase, i);
    if (male) { no(male); continue; }
    if (!adatta({ ...i, title: frase + ' - - -' })) { no('tema non adatto'); continue; }
    if (ok.some(o => o.fonti[0].url === i.link || Q.simili(o.titolo, frase))) continue;
    const ambito = piana(x.ambito).trim();
    ok.push({ titolo: frase, tema: AMBITI[ambito] || 'societa', fonti: [{ nome: i.nome || 'fonte', url: i.link || i.sourceUrl, pubblicato: i.data }], generato: true, i });
    if (ok.length >= QUANTE) break;
  }
  return { ok, errore: !ok.length && p.notizie.length ? motivi.join('; ') : '', motivi };
}

// Riserva: solo fatti lieti scelti a mano, già presenti in anniversari-it.json con la loro fonte
const STORIA = `01-10/1946 01-15/2001 01-30/1790 02-04/1794 02-07/1971 02-19/1861 02-20/1872 03-04/1917 03-18/1965 03-20/1800 03-30/1858 04-08/1820 04-16/1914
05-07/1824 05-13/1897 05-21/1927 05-29/1953 06-16/1963 06-19/1865 07-04/1997 07-08/1904 07-14/1965 07-15/1877 07-18/1898 07-21/1969 07-24/1911 08-01/1834 08-06/1991 08-07/1420
08-18/1920 08-23/1962 08-25/1256 08-25/1609 08-28/1963 08-29/1831 09-02/1990 09-06/1522 09-22/1888 09-23/1846 10-06/1924 10-07/1959 10-18/1975 10-18/1810 10-20/1999 10-21/1945 10-21/1879
11-07/1893 11-08/1602 11-24/1974 12-01/1986 12-03/1997 12-15/2001 12-17/1903 12-18/1865 12-18/1994 12-22/1947`.split(/\s+/);
function dallaStoria(dataISO, gia = []) {
  const { giorni } = require('./anniversari-it.json');
  const fatti = STORIA.map(k => { const [d, a] = k.split('/'); const x = (giorni[d] || []).find(f => f.anno === Number(a) && f.tipo !== 'nascita'); return x && { ...x, d }; })
    .filter(x => x && x.tono === 'lieto');
  const liberi = fatti.filter(x => !gia.includes(x.motivo));
  const l = liberi.length ? liberi : fatti;
  const n = Math.floor(Date.parse(dataISO + 'T00:00:00Z') / 86400000);
  const x = l.find(f => f.d === dataISO.slice(5)) || l[n % l.length];
  return x && { titolo: x.motivo, tema: x.tema, anno: x.anno, fonti: [{ nome: 'Wikipedia', url: x.fonte, titolo: x.titolo, licenza: 'CC BY-SA 4.0', licenza_url: 'https://creativecommons.org/licenses/by-sa/4.0/deed.it', modifiche: 'testo adattato' }], generato: false };
}

// cerca(gruppi di parole) restituisce i titoli di oggi che li contengono; chiedi(testo) interroga l'AI, oppure null se non è disponibile
async function buone({ dataISO, cerca, chiedi, giaDette = [], giaStoria = [] }) {
  let notizie = [];
  try {
    if (chiedi) {
      const liste = [];
      for (const q of RICERCHE) liste.push(await cerca(q));
      const items = scegli(liste, giaDette);
      console.log(`  titoli adatti: ${items.length}`);
      let nota = '';
      for (let t = 1; items.length && t <= 2; t++) {
        const r = controlla(await chiedi(domanda(items) + nota, t), items);
        const e = await G.frasi(r.ok.map((x, k) => ({ n: k + 1, testo: x.titolo, fonte: titoli(x.i) })));
        r.motivi = [...(r.motivi || []), ...r.ok.filter((x, k) => e[k + 1]).map(x => `«${x.titolo}»: ${e[r.ok.indexOf(x) + 1]}`)];
        const passate = r.ok.filter((x, k) => !e[k + 1]);
        if (!passate.length && r.ok.length) r.errore = r.motivi.join('; ');
        notizie = passate.map(({ i, ...x }) => x);
        if (!r.errore) break;
        console.warn(`  ⚠ buone notizie, tentativo ${t}/2: ${r.errore}`);
        nota = `\n\nLa risposta precedente è stata scartata: ${r.errore}`;
      }
    }
  } catch (err) { console.warn(`  ⚠ buone notizie: ${err.message}`); }
  if (!notizie.length) { const s = dallaStoria(dataISO, giaStoria); if (s) notizie = [s]; }
  return notizie;   // da una a tre; quelle della storia hanno "anno"
}

module.exports = { problema, rifinita, primePagine, TITOLO, buone, scegli, controlla, dallaStoria, domanda, RICERCHE, STORIA };
