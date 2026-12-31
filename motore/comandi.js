// ============================================================
// Concètto — Comandi a mano: ferma, riparti, ritira, correggi, torna indietro
// ============================================================
// Li lancia .github/workflows/comandi-concetto.yml con tre risposte: COSA, PEZZO, TESTO.
// edizioni/it/stato.json: { fermo, da, salta }. Con fermo = true motore e social non pubblicano niente.
// L'edizione fermata aspetta in riserva/it/ferma.json; riserva/it/prima.json serve ad annullare l'ultimo comando.
// ============================================================
const fs = require('fs');
const path = require('path');
const Q = require('./qualita.js');
const { pagina, SEZIONI } = require('./pagina.js');

const ALTRI = { 'Solo Buone Notizie!': 'buone', 'Aforisma del giorno': 'aforisma', 'Anniversario e Accadde oggi': 'storia', 'Dalle prime pagine': 'importanti',
  'Brunch dal Mondo': 'brunch', 'AI Generation': 'ai-generation', 'Il Numero': 'numero', 'Entertainment (video)': 'entertainment', 'Il libro': 'libro' };
const PEZZI = { ...Object.fromEntries(SEZIONI.map(([id, nome]) => [nome, id])), ...ALTRI };
const NOTE = { 'correggi la frase': 'Frase corretta.', 'correggi la spiegazione': 'Spiegazione corretta.', 'correggi l\'aforisma': 'Aforisma corretto.', 'togli una parola colorata': 'Tolta la spiegazione di una parola.' };
const NAZIONE = 'it';
const RADICE = path.join(__dirname, '..');
const DIR = path.join(RADICE, 'edizioni', NAZIONE), RISERVA = path.join(RADICE, 'riserva', NAZIONE);
const F = {
  oggi: path.join(DIR, 'oggi.json'), html: path.join(DIR, 'oggi.html'), stato: path.join(DIR, 'stato.json'), archivio: path.join(DIR, 'archivio'),
  ferma: path.join(RISERVA, 'ferma.json'), prima: path.join(RISERVA, 'prima.json'),
};
const leggi = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (_) { return null; } };
const scrivi = (f, x) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(x, null, 2)); };
const togli = f => fs.rmSync(f, { force: true });
const inArchivio = d => path.join(F.archivio, `${d}.json`);
const stato = () => leggi(F.stato) || {};
// Ritiri degli ultimi 60 giorni: il sito li toglie anche a chi aveva salvato quelle parole
const chiaveRitiro = r => `${r.data} ${r.sezione}`;
function conRitirati(ed, ritirati = stato().ritirati || []) {
  const limite = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10), l = ritirati.filter(r => r.data >= limite);
  if (l.length) ed.ritirati_recenti = l; else delete ed.ritirati_recenti;
  return ed;
}
const unisci = (l, nuovi) => [...(l || []), ...nuovi.filter(n => !(l || []).some(r => chiaveRitiro(r) === chiaveRitiro(n)))];
const tutte = ed => Object.keys(ed.categorie).map(sezione => ({ data: ed.data, sezione }));
const NOTA_RITIRO = 'Pezzo ritirato dalla redazione.';
class Rifiuto extends Error {}
const no = t => { throw new Rifiuto(t); };

// Toglie dall'edizione i pezzi ritirati. Lo usa anche il motore, così un lancio di recupero non li rimette.
function applicaRitiri(ed) {
  const r = ed.ritirate || [];
  // al posto del pezzo resta solo l'avviso "ritirato", senza testo
  const via = id => ({ ritirato: { quando: (ed.ritirate_il || {})[id] || new Date().toISOString(), nota: NOTA_RITIRO } });
  if (r.includes('buone')) ed.buone_notizie = [via('buone')];
  if (r.includes('importanti')) delete ed.importanti;
  for (const id of ['brunch', 'ai-generation', 'numero']) if (r.includes(id)) ed.rubriche = [...(ed.rubriche || []).filter(x => x.id !== id), { id, ...via(id) }];
  for (const id of ['entertainment', 'libro']) if (r.includes(id)) ed[id] = via(id);
  if (r.includes('aforisma')) ed.aforisma = via('aforisma');
  if (r.includes('storia') && ed.giorno) for (const k of ['anniversario', 'accadde']) if (ed.giorno[k]) ed.giorno[k] = via('storia');
  return ed;
}

// Dopo un cambiamento rifà apertura, CORE, colore, aforisma e domande, e toglie i collegamenti rimasti senza meta
function ricomponi(ed) {
  for (const k of ['apertura', 'core', 'colore', 'aforisma', 'cassettino', 'discesa']) delete ed[k];
  const parole = Object.entries(ed.categorie).flatMap(([id, c]) => { delete c.ripasso; return (c.segments || []).map(s => ({ id, s })); });
  for (const { s } of parole) if (s.discesa) s.discesa = s.discesa.filter(l => {
    const v = l.verso;
    return !v || v.data !== ed.data || parole.some(p => p.id === v.sezione && p.s.type !== 'plain' && p.s.text === v.parola);
  });
  if (ed.voci) {
    ed.voci = Q.usaVoci(ed.categorie, leggi(path.join(DIR, 'voci.json')), ed.voci);
    if (!Object.keys(ed.voci).length) delete ed.voci;
  }
  Object.assign(ed, Q.apertura(ed.categorie, ed.data, { citazioni: leggi(path.join(DIR, 'citazioni.json')), discese: leggi(path.join(DIR, 'discese.json')) }));
  return applicaRitiri(ed);
}

function indice() {
  if (!fs.existsSync(F.archivio)) return;
  const date = fs.readdirSync(F.archivio).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map(f => f.slice(0, 10)).sort();
  scrivi(path.join(F.archivio, 'indice.json'), { date });
}
// Nell'archivio non va l'avviso di fermo, che vale solo per la prima pagina
function pubblica(ed) {
  conRitirati(ed);
  const { fermo, ritirati_recenti, ...senza } = ed;
  scrivi(F.oggi, ed); scrivi(inArchivio(ed.data), senza); registra(ed); fs.writeFileSync(F.html, pagina(ed)); indice();
}
// L'ultima edizione buona prima di quella data
function edizionePrima(data) {
  const date = fs.existsSync(F.archivio) ? fs.readdirSync(F.archivio).filter(f => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && f.slice(0, 10) < data).sort() : [];
  return date.length ? leggi(path.join(F.archivio, date.pop())) : null;
}
// Registro delle fonti: per ogni testo la frase, le testate con link e data, la licenza. Serve se qualcuno chiede da dove viene.
const inRegistro = d => path.join(RADICE, 'registro', NAZIONE, `${d}.json`);
function registra(ed) {
  const f = l => (l || []).map(({ nome, url, pubblicato, licenza }) => ({ nome, url, pubblicato, licenza }));
  const voci = Object.entries(ed.categorie).map(([dove, c]) => (c.ritirato ? { dove, ritirato: c.ritirato.quando } : { dove, testo: c.frase, corretto: c.corretto && c.corretto.quando, di: c.stale ? c.stale_da : ed.data, fonti: f(c.fonti) }));
  for (const [dove, l] of [['buone', ed.buone_notizie], ['importanti', ed.importanti]]) for (const n of l || []) if (n.titolo) voci.push({ dove, testo: n.titolo, fonti: f(n.fonti || [n]) });
  // il video non si registra: i suoi dati non entrano mai nel repository (vedi video.js)
  for (const n of [...(ed.rubriche || []), ...(ed.libro ? [{ ...ed.libro, id: 'libro', testo: ed.libro.descrizione }] : [])]) voci.push(n.ritirato ? { dove: n.id, ritirato: n.ritirato.quando } : { dove: n.id, testo: `${n.cifra ? `${n.cifra} ` : ''}${n.titolo} ${n.testo}`, fonti: f(n.fonti) });
  scrivi(inRegistro(ed.data), { data: ed.data, scritta_il: ed.generato_il, voci });
}
// Con Concètto fermo le modifiche restano nella riserva: si vedono solo quando riparte
const salva = ed => (stato().fermo ? scrivi(F.ferma, ed) : pubblica(ed));

const ultimaData = () => [(leggi(F.oggi) || {}).data, (leggi(F.ferma) || {}).data, stato().salta].filter(Boolean).sort().pop();
function fotografa(ed) {
  const f = [F.oggi, F.stato, F.ferma, inArchivio(ed.data), inRegistro(ed.data)];
  scrivi(F.prima, { ultima: ultimaData(), file: Object.fromEntries(f.map(x => [path.relative(RADICE, x), leggi(x)])) });
}

const pulito = t => String(t || '').replace(/\s+/g, ' ').trim();
function frasePulita(t, min, max) {
  let f = pulito(t);
  const n = f ? f.split(' ').length : 0;
  if (n < min || n > max) no(`Nel campo del testo servono da ${min} a ${max} parole: ne ho trovate ${n}.`);
  if (!/[.!?…][»”"')]*$/.test(f)) f += '.';
  return f;
}

function esegui(cosa, pezzo, testo) {
  const st = stato(), ora = new Date().toISOString(), id = PEZZI[pezzo];
  const ed = st.fermo ? leggi(F.ferma) : leggi(F.oggi);

  if (cosa === 'ferma tutto') {
    if (st.fermo) return 'Concètto era già fermo.';
    if (!ed || !ed.categorie) no('Non c\'è ancora nessuna edizione da fermare.');
    fotografa(ed);
    scrivi(F.ferma, ed);
    scrivi(F.stato, { ...st, fermo: true, da: ora, prima: st.ritirati || [], ritirati: unisci(st.ritirati, tutte(ed)) });
    // online resta l'ultima edizione buona, con l'avviso; se non c'è, una vuota
    const sospesa = { ...(edizionePrima(ed.data) || { versione: 2, data: ed.data, categorie: {} }), fermo: { data: ed.data, quando: ora, nota: 'Edizione sospesa per una verifica.' } };
    conRitirati(sospesa);
    scrivi(F.oggi, sospesa); fs.writeFileSync(F.html, pagina(sospesa, { sospesa: true }));
    togli(inArchivio(ed.data)); togli(inRegistro(ed.data)); indice();
    return 'Concètto è fermo: l\'edizione fermata non si vede più, niente post nuovi, niente lancio di notte finché non scegli «riparti».';
  }
  if (cosa === 'riparti') {
    if (!st.fermo) return 'Concètto non era fermo: non ho cambiato niente.';
    if (!ed) no('Non trovo l\'edizione messa da parte.');
    fotografa(ed);
    const { fermo, da, prima, ...resto } = st;
    scrivi(F.stato, { ...resto, fermo: false, ritirati: prima || [] });
    pubblica(ed); togli(F.ferma);
    return `Concètto è ripartito con l'edizione del ${ed.data}.`;
  }
  if (cosa === 'annulla l\'ultimo comando') {
    const p = leggi(F.prima);
    if (!p) no('Non c\'è nessun comando da annullare.');
    if (p.ultima !== ultimaData()) no('Dopo quel comando è uscita un\'altra edizione: non si può più annullare.');
    for (const [f, x] of Object.entries(p.file)) if (x) scrivi(path.join(RADICE, f), x); else togli(path.join(RADICE, f));
    const e = leggi(F.oggi);
    if (e) fs.writeFileSync(F.html, pagina(e, { sospesa: !!stato().fermo }));
    indice(); togli(F.prima);
    return 'Ho annullato l\'ultimo comando.';
  }

  if (!ed || !ed.categorie) no('Non c\'è ancora nessuna edizione.');
  const quando = st.fermo ? ' Lo vedrai quando scegli «riparti».' : '';

  if (cosa === 'torna all\'edizione precedente') {
    const prima = edizionePrima(ed.data);
    if (!prima) no('Non c\'è un\'edizione precedente a cui tornare. Puoi scegliere «ferma tutto».');
    fotografa(ed);
    scrivi(F.stato, { ...st, salta: ed.data, ritirati: unisci(st.ritirati, tutte(ed)), ...(st.fermo ? { prima: unisci(st.prima, tutte(ed)) } : {}) });
    togli(inArchivio(ed.data)); togli(inRegistro(ed.data));
    prima.fermo = { data: ed.data, quando: ora, nota: 'Edizione ritirata.' };
    salva(prima); indice();
    return `Sono tornato all'edizione del ${prima.data}. Quella del ${ed.data} non si rifà più.${quando}`;
  }

  if (cosa === 'ritira un pezzo') {
    if (!id) no('Scegli quale pezzo ritirare nel secondo campo.');
    const c = ed.categorie[id];
    if ((ed.ritirate || []).includes(id) || (c && c.ritirato)) return `«${pezzo}» era già ritirato.`;
    if (!Object.values(ALTRI).includes(id) && !c) no(`«${pezzo}» non c'è in questa edizione.`);
    fotografa(ed);
    if (id === 'aforisma' && ed.categorie[ed.apertura]) { ed.categorie[ed.apertura].aforisma = ''; delete ed.categorie[ed.apertura].gancio; }
    // la stessa notizia sparisce anche dalle prime pagine
    if (c && ed.importanti) ed.importanti = ed.importanti.filter(n => !(c.fonti || []).some(f => f.url === n.url) && !Q.simili(n.titolo, c.frase || ''));
    if (c) ed.categorie[id] = { id, label: c.label, segments: [], fonti: [], ritirato: { quando: ora, nota: NOTA_RITIRO } };
    else { ed.ritirate = [...(ed.ritirate || []), id]; ed.ritirate_il = { ...ed.ritirate_il, [id]: ora }; }
    const uno = [{ data: ed.data, sezione: id }];
    scrivi(F.stato, { ...st, ritirati: unisci(st.ritirati, uno), ...(st.fermo ? { prima: unisci(st.prima, uno) } : {}) });
    salva(ricomponi(ed));
    return `Ho ritirato «${pezzo}» dall'edizione del ${ed.data}.${quando}`;
  }

  if (id === 'aforisma' && (ed.ritirate || []).includes('aforisma')) no('L\'aforisma del giorno è stato ritirato.');
  const sezione = cosa === 'correggi l\'aforisma' && (!id || id === 'aforisma') ? ed.apertura : id;
  const c = ed.categorie[sezione];
  if (!c || c.ritirato) no(id ? `«${pezzo}» non è una sezione di questa edizione che si possa correggere. Puoi ritirarla.` : 'Scegli la sezione nel secondo campo.');
  if (cosa === 'correggi la frase') {
    const frase = frasePulita(testo, 4, 30), vecchi = (c.segments || []).filter(s => s.type !== 'plain');
    fotografa(ed);
    c.segments = Q.tagliaFrase(frase, vecchi).map(s => {
      const v = s.type !== 'plain' && vecchi.find(x => x.text.toLowerCase() === s.text.toLowerCase());
      return v ? { ...v, text: s.text } : s;
    });
    c.frase = frase; delete c.gancio;
  } else if (cosa === 'correggi la spiegazione') {
    const t = frasePulita(testo, 4, 80);
    fotografa(ed); c.approfondimento = t;
  } else if (cosa === 'correggi l\'aforisma') {
    const t = frasePulita(testo, 3, 25);
    fotografa(ed); c.aforisma = t; delete c.gancio;
  } else if (cosa === 'togli una parola colorata') {
    const t = pulito(testo).toLowerCase().replace(/[«»"“”]/g, '');
    const s = t && c.segments.find(x => x.type !== 'plain' && x.text.toLowerCase().includes(t));
    if (!s) no(`Non trovo quella parola tra le parole colorate di «${pezzo}»: ${c.segments.filter(x => x.type !== 'plain').map(x => x.text).join(', ')}.`);
    fotografa(ed);
    c.segments = c.segments.map(x => (x === s ? { text: x.text, type: 'plain' } : x))
      .reduce((l, x) => { const u = l[l.length - 1]; if (u && u.type === 'plain' && x.type === 'plain') u.text += x.text; else l.push({ ...x }); return l; }, []);
  } else no('Comando sconosciuto.');
  c.corretto = { quando: ora, nota: NOTE[cosa] };
  salva(ricomponi(ed));
  return `Fatto: ${cosa}, sezione «${c.label}».${quando}${cosa === 'correggi la frase' ? ' Se l\'errore è anche nella spiegazione o nell\'aforisma, correggi anche quelli.' : ''}`;
}

module.exports = { registra, conRitirati, esegui, applicaRitiri, stato, PEZZI, Rifiuto };

if (require.main === module) {
  let righe;
  try { righe = `✅ ${esegui(process.env.COSA, process.env.PEZZO, process.env.TESTO)}`; } catch (err) {
    if (!(err instanceof Rifiuto)) throw err;
    righe = `❌ ${err.message} Non ho cambiato niente.`;
    console.log(`::error::${err.message}`);
    process.exitCode = 1;
  }
  console.log(righe);
  if (process.env.GITHUB_STEP_SUMMARY) fs.writeFileSync(process.env.GITHUB_STEP_SUMMARY, righe + '\n');
}
