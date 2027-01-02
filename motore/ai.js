// ============================================================
// Concètto — Chiamate alle AI: una scrive, un'altra controlla
// ============================================================
// Usa i servizi per cui esiste la chiave nei Secrets di GitHub. Se uno si ferma, si passa al successivo.
// - Per scrivere: Gemma 4. Se il testo viene bocciato lo riscrive Mistral, poi di nuovo Gemma: due AI diverse, non la stessa che insiste.
// - Per controllare: sempre gpt-oss. Nella prova del 1° gennaio era il controllore più attento e lo scrittore meno scorrevole. Tutte su Cloudflare, gratis entro la quota del giorno.
// - Riserve gratuite, se Cloudflare si ferma: Groq (Qwen scrive, gpt-oss controlla), poi Z.ai. Nessuna fa mai pagare: finita la quota si fermano.
// Gemma lavora senza ragionamento: con il ragionamento acceso, nella prova del 31 dicembre finiva lo spazio e restituiva risposte vuote.
// GLM-4.7-Flash è lo stesso modello della beta. Da solo e senza ragionamento sbagliava fatti e grammatica: ora ragiona, ed è l'ultima riserva.
// ============================================================
const E = process.env;
const CF = E.CLOUDFLARE_ACCOUNT_ID && E.CLOUDFLARE_API_TOKEN;
// costo: neuroni per milione di parole-pezzo in entrata e in uscita (pagina prezzi di Cloudflare). Gratis fino a 10.000 al giorno.
const cf = (nome, modello, costo, extra = {}) => ({ nome, costo, conto: 'Cloudflare', attivo: CF, chiave: E.CLOUDFLARE_API_TOKEN, modello, extra,
  url: `https://api.cloudflare.com/client/v4/accounts/${E.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions` });
const GEMMA = cf('Gemma 4', '@cf/google/gemma-4-26b-a4b-it', [9091, 27273], { chat_template_kwargs: { enable_thinking: false }, max_tokens: 3000 });
const GPT = cf('gpt-oss-120b', '@cf/openai/gpt-oss-120b', [31818, 68182]);
const MISTRAL = cf('Mistral Small 3.1', '@cf/mistralai/mistral-small-3.1-24b-instruct', [31876, 50488], { max_tokens: 3000 });
// Groq, piano gratuito: per ogni modello 100 richieste e 200.000 token al giorno, 8.000 token al minuto (pagina dei limiti, 31/12/2026). Per questo risposte più corte e attese più lunghe.
const groq = (nome, modello, extra) => ({ nome, conto: 'Groq', attivo: E.GROQ_API_KEY, chiave: E.GROQ_API_KEY, modello, extra, attese: [20000, 40000, 60000, 60000], url: 'https://api.groq.com/openai/v1/chat/completions' });
const GROQ_GPT = groq('gpt-oss-120b di Groq', 'openai/gpt-oss-120b', { reasoning_effort: 'low', max_tokens: 3500 });
const GROQ_QWEN = groq('Qwen 3.8 di Groq', 'qwen/qwen3.8-27b', { reasoning_effort: 'low', reasoning_format: 'hidden', max_tokens: 3500 });
const GLM = { nome: 'GLM-4.7-Flash', conto: 'Z.ai', attivo: E.ZAI_API_KEY, chiave: E.ZAI_API_KEY, modello: 'glm-4.7-flash', extra: { thinking: { type: 'enabled' }, max_tokens: 16000 },
  url: 'https://api.z.ai/api/paas/v4/chat/completions' };
// Solo per il confronto: lo stesso modello e le stesse impostazioni della beta
const BETA = cf('GLM come nella beta', '@cf/zai-org/glm-4.7-flash', [5500, 36400], { chat_template_kwargs: { enable_thinking: false } });
// Quando si può usare Z.ai. Scrive e si controlla da sola, e lascia passare errori: serve solo a non saltare un'edizione.
// Nelle prove mai (si deve vedere la qualità vera); di notte solo dalle 4, perché prima c'è ancora tempo per le altre.
const PROVA = /^true$/i.test(E.RIGENERA || ''), ORA = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', hour12: false }).format(new Date())) % 24;
if (CF && (PROVA || (E.GITHUB_EVENT_NAME === 'schedule' && ORA < 4))) GLM.attivo = false;
const SCRIVE = [GEMMA, MISTRAL, GROQ_QWEN, GPT, GROQ_GPT, GLM].filter(f => f.attivo), CONTROLLA = [GPT, GROQ_GPT, GROQ_QWEN, MISTRAL, GLM, GEMMA].filter(f => f.attivo);

if (!SCRIVE.length) {
  console.error('Manca la chiave dell\'AI: imposta ZAI_API_KEY (o le due chiavi Cloudflare) tra i Secrets di GitHub.');
  process.exit(1);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ATTESE_MS = [15000, 30000, 60000, 90000];
// Z.ai: quota finita o chiave sospesa. Insistere non serve.
const CODICI_QUOTA = ['1113', '1308', '1310', '1313'];
const usate = {};      // quante risposte ha dato ogni AI: si legge nel riepilogo del lancio

// Il ragionamento del modello non fa parte della risposta
const senzaRagionamento = t => String(t || '').replace(/<think>[\s\S]*?<\/think>/g, '').replace(/^[\s\S]*<\/think>/, '').replace(/<\|channel>thought[\s\S]*?<channel\|>/g, '').trim();

let breve = true;       // il servizio accetta "ragiona poco"?
async function unaVolta(f, testo, calore = 0.4) {
  // oltre la soglia di spesa il controllore ragiona meno: costa circa la metà
  const poco = breve && f === GPT && risparmio() ? { reasoning_effort: 'low' } : {};
  const res = await fetch(f.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${f.chiave}` },
    body: JSON.stringify({ model: f.modello, messages: [{ role: 'user', content: testo }], max_tokens: 8000, temperature: calore, ...f.extra, ...poco }),
    signal: AbortSignal.timeout(240000),
  });
  let d = null;
  try { d = await res.json(); } catch (_) { /* corpo non JSON */ }
  const e = d && (d.error || (d.errors && d.errors[0]));
  if (res.status === 400 && poco.reasoning_effort) { breve = false; return unaVolta(f, testo, calore); }
  if (!res.ok || e) {
    const err = new Error(`${f.nome} [HTTP ${res.status}] ${(e && e.message) || 'errore'}`);
    err.conto = [401, 402, 403].includes(res.status) || CODICI_QUOTA.includes(String(e && e.code)) || /daily free allocation|per day|\b(?:TPD|RPD)\b/i.test((e && e.message) || '');
    err.chiave = [401, 402, 403].includes(res.status);
    err.modello = !err.conto && [400, 404, 405, 422].includes(res.status);        // il modello non c'è più o rifiuta la richiesta: si passa al prossimo
    err.passeggero = !err.conto && !err.modello && res.status !== 413;      // 413: domanda troppo lunga per quel servizio
    err.attesa = Number(res.headers.get('retry-after')) * 1000 || 0;
    throw err;
  }
  const c = senzaRagionamento(d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content);
  const ch = (d.choices && d.choices[0]) || {}, tagliata = ch.finish_reason === 'length';
  const u = usate[f.nome] = usate[f.nome] || { conto: f.conto, volte: 0, neuroni: 0, vuote: 0 }, t = { ...(d.usage || {}) };
  // se il servizio non dice quanto ha consumato, si stima dalla lunghezza dei testi
  if (!t.prompt_tokens) t.prompt_tokens = Math.round(testo.length / 3.3);
  if (!t.completion_tokens) t.completion_tokens = Math.round((c.length + String((ch.message && (ch.message.reasoning || ch.message.reasoning_content)) || '').length) / 3.3);
  u.volte++;
  if (f.costo) u.neuroni += ((t.prompt_tokens || 0) * f.costo[0] + (t.completion_tokens || 0) * f.costo[1]) / 1e6;
  if (!c || tagliata) { u.vuote++; const err = new Error(`${f.nome}: risposta ${c ? 'tagliata a metà' : 'vuota'}, ${t.completion_tokens || '?'} token${tagliata ? ', spazio finito' : ''}`); err.passeggero = false; throw err; }
  return c;
}

// Prova il primo servizio disponibile; se resta bloccato o ha finito la quota passa al successivo.
async function inFila(fila, testo, calore) {
  let ultimo = new Error('nessun servizio AI disponibile in questo lancio');
  for (const f of fila) {
    if (f.finito) continue;
    const riserva = fila.some(x => x !== f && !x.finito);
    const attese = f.attese ? f.attese : riserva ? ATTESE_MS.slice(0, 1) : ATTESE_MS;    // se c'è una riserva, non aspetta a lungo
    for (let t = 0; ; t++) {
      try { return { testo: await unaVolta(f, testo, calore), chi: f.nome }; } catch (err) {
        ultimo = err;
        if (err.conto) { SCRIVE.concat(CONTROLLA).forEach(x => { if (x.conto === f.conto && (f.conto !== 'Groq' || x === f || err.chiave)) x.finito = true; }); console.warn(`  ⚠ ${err.message}: ${f.conto === 'Groq' && !err.chiave ? f.nome : f.conto} fermo per questo lancio`); break; }
        if (err.modello) { f.finito = true; console.warn(`  ⚠ ${err.message}: ${f.nome} fermo per questo lancio`); break; }
        if (err.passeggero === false || t >= attese.length) { console.warn(`  ⚠ ${err.message}`); break; }
        const ms = Math.max(attese[t], err.attesa || 0);
        console.warn(`  ⚠ ${err.message}, riprovo tra ${Math.round(ms / 1000)}s`);
        await sleep(ms);
      }
    }
  }
  throw ultimo;
}

let ultimoAutore = '', ultimoControllo = '';
// giro: 1 per la prima stesura, 2 per la riscrittura e così via. Nei giri pari comincia Mistral.
async function chiedi(testo, giro = 1) { const r = await inFila(giro % 2 ? SCRIVE : [...SCRIVE.filter(f => f === MISTRAL), ...SCRIVE.filter(f => f !== MISTRAL)], testo); ultimoAutore = r.chi; return r.testo; }
// Chi ha scritto va in fondo alla fila di chi controlla
const stessaAI = (f, autore) => f.nome.split(' di ')[0] === String(autore).split(' di ')[0];
async function controlla(testo, autore = ultimoAutore) { const r = await inFila([...CONTROLLA.filter(f => !stessaAI(f, autore)), ...CONTROLLA.filter(f => stessaAI(f, autore))], testo, 0.1); ultimoControllo = r.chi; return r.testo; }
// La stessa domanda a ogni AI, una per una: serve al confronto nella prova veloce
async function aOgnuna(testo) {
  const out = [];
  for (const f of [GEMMA, GPT, MISTRAL, BETA].filter(f => f.attivo)) if (!f.finito) try { out.push({ chi: f.nome, testo: await unaVolta(f, testo) }); } catch (err) { out.push({ chi: f.nome, errore: err.message }); }
  return out;
}

const spesa = () => Object.values(usate).reduce((s, u) => s + u.neuroni, 0);
// Oltre questa soglia si fa economia: una sola stesura per le strisce, due per le sezioni. Così un lancio non finisce mai la quota da solo.
const SOGLIA = 5000;
const risparmio = () => spesa() > SOGLIA;
// Una domanda minuscola per sapere se la quota di Cloudflare c'è ancora. Costa quasi niente.
let quotaFinita = false;
async function verifica() {
  if (!CF) return true;
  try { await unaVolta({ ...GEMMA, extra: { ...GEMMA.extra, max_tokens: 20 } }, 'Rispondi solo: ok'); } catch (err) { if (/daily free allocation/i.test(err.message)) { quotaFinita = true; [...SCRIVE, ...CONTROLLA].forEach(f => { if (f.conto === 'Cloudflare') f.finito = true; }); } }
  return !quotaFinita;
}

const consumo = () => {
  const l = Object.entries(usate), n = Math.round(l.reduce((s, [, u]) => s + u.neuroni, 0));
  return [...l.map(([nome, u]) => `- ${nome} (${u.conto}): ${u.volte} risposte${u.vuote ? `, di cui ${u.vuote} vuote o a metà` : ''}${u.neuroni ? `, circa ${Math.round(u.neuroni)} neuroni` : ''}`), ...(n ? [`- Quota gratuita di Cloudflare usata in questo lancio: circa ${n} su 10.000 al giorno`] : []),
    `- Riserve pronte: ${[E.GROQ_API_KEY && 'Groq', E.ZAI_API_KEY && 'Z.ai'].filter(Boolean).join(', ') || 'nessuna'}`];
};
// Finita per tutti quelli che possono scrivere, o per tutti quelli che possono controllare
const esaurita = () => SCRIVE.every(f => f.finito);
module.exports = { chiedi, controlla, aOgnuna, esaurita, consumo, spesa, risparmio, verifica, autore: () => ultimoAutore, controllore: () => ultimoControllo };
