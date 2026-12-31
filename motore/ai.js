// ============================================================
// Concètto — Chiamata all'AI, con riserva automatica
// ============================================================
// Usa i servizi per cui esiste la chiave nei Secrets di GitHub, nell'ordine dell'elenco qui sotto.
// Oggi basta Z.ai. Se un giorno si aggiungono le chiavi Cloudflare, quello diventa il principale
// e Z.ai la riserva, senza toccare altro. Per un altro servizio compatibile basta una voce in più.
// ============================================================
const E = process.env;
const FORNITORI = [
  {
    nome: 'Cloudflare', attivo: E.CLOUDFLARE_ACCOUNT_ID && E.CLOUDFLARE_API_TOKEN, chiave: E.CLOUDFLARE_API_TOKEN,
    url: `https://api.cloudflare.com/client/v4/accounts/${E.CLOUDFLARE_ACCOUNT_ID}/ai/v1/chat/completions`,
    modello: '@cf/zai-org/glm-4.7-flash', extra: { chat_template_kwargs: { enable_thinking: false } },
  },
  {
    nome: 'Z.ai', attivo: E.ZAI_API_KEY, chiave: E.ZAI_API_KEY,
    url: 'https://api.z.ai/api/paas/v4/chat/completions',
    modello: 'glm-4.7-flash', extra: { thinking: { type: 'disabled' } },     // il ragionamento qui non serve e rallenta
  },
].filter(f => f.attivo);

if (!FORNITORI.length) {
  console.error('Manca la chiave dell\'AI: imposta ZAI_API_KEY (o le due chiavi Cloudflare) tra i Secrets di GitHub.');
  process.exit(1);
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
const ATTESE_MS = [15000, 30000, 60000, 90000];
// Z.ai: quota finita o chiave sospesa. Insistere non serve.
const CODICI_QUOTA = ['1113', '1308', '1310', '1313'];

async function unaVolta(f, testo) {
  const res = await fetch(f.url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${f.chiave}` },
    body: JSON.stringify({ model: f.modello, messages: [{ role: 'user', content: testo }], max_tokens: 3000, ...f.extra }),
  });
  let d = null;
  try { d = await res.json(); } catch (_) { /* corpo non JSON */ }
  const e = d && (d.error || (d.errors && d.errors[0]));
  if (!res.ok || e) {
    const err = new Error(`${f.nome} [HTTP ${res.status}] ${(e && e.message) || 'errore'}`);
    err.finito = [401, 402, 403].includes(res.status) || CODICI_QUOTA.includes(String(e && e.code)) || /daily free allocation/i.test((e && e.message) || '');
    err.passeggero = !err.finito && (res.status === 429 || res.status >= 500);
    err.attesa = Number(res.headers.get('retry-after')) * 1000 || 0;
    throw err;
  }
  const c = d && d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content;
  if (!c) throw new Error(`${f.nome}: risposta vuota`);
  return c.trim();
}

// Prova il primo servizio disponibile; se resta bloccato o ha finito la quota passa al successivo.
async function chiedi(testo) {
  let ultimo = new Error('nessun servizio AI disponibile in questo lancio');
  for (const f of FORNITORI) {
    if (f.finito) continue;
    const riserva = FORNITORI.some(x => x !== f && !x.finito);
    const attese = riserva ? ATTESE_MS.slice(0, 1) : ATTESE_MS;    // se c'è una riserva, non aspetta a lungo
    for (let t = 0; ; t++) {
      try { return await unaVolta(f, testo); } catch (err) {
        ultimo = err;
        const riprova = err.passeggero === undefined || err.passeggero;   // undefined: errore di rete
        if (err.finito) { f.finito = true; console.warn(`  ⚠ ${err.message}: ${f.nome} fermo per questo lancio`); break; }
        if (!riprova || t >= attese.length) break;
        const ms = Math.max(attese[t], err.attesa || 0);
        console.warn(`  ⚠ ${err.message} — riprovo tra ${Math.round(ms / 1000)}s`);
        await sleep(ms);
      }
    }
  }
  throw ultimo;
}

const esaurita = () => FORNITORI.every(f => f.finito);
module.exports = { chiedi, esaurita };
