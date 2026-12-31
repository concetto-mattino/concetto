// ============================================================
// Concètto — Il controllo prima di pubblicare
// ============================================================
// Un'AI diversa da quella che ha scritto rilegge ogni testo accanto ai titoli da cui nasce.
// Un testo bocciato si riscrive o non esce. Se il controllo non risponde, il testo non esce: mai pubblicare senza rilettura.
// ============================================================
const leggiJson = raw => {
  const s = String(raw || ''), b = s.lastIndexOf('}');
  for (let a = s.indexOf('{'); a !== -1 && a < b; a = s.indexOf('{', a + 1)) try { return JSON.parse(s.slice(a, b + 1)); } catch (_) { /* prova dalla parentesi dopo */ }
  throw new Error('la risposta non contiene un oggetto JSON');
};

const REGOLE = `Sei il caporedattore di un quotidiano italiano letto anche nelle scuole. Un collega ha scritto i testi qui sotto partendo soltanto dai titoli. Trova gli errori veri. Sii severo: un testo sbagliato non deve uscire. Non correggere per gusto personale.

Boccia un testo se:
- FATTI: dice qualcosa che i titoli non dicono, scambia chi fa e chi subisce, o confonde persone, luoghi e date. Attenzione alle città usate per i governi: se la polizia di Berlino uccide un italiano armato, scrivere "Berlino attacca un italiano" è falso.
- ITALIANO: ha errori di grammatica, accordi, verbi o articoli sbagliati ("la divieto", "Trump vietate"), parole usate male, frasi senza senso o tradotte male.
- CHIAREZZA: chi non ha letto i titoli non capisce chi ha fatto che cosa ("garantire il servizio gratuito": quale servizio?).
- RISPETTO: offende o prende in giro un popolo, una persona o una vittima, scherza su morti e tragedie, dà colpe o fa la morale. "Salutare i cinesi" parlando di auto cinesi è offensivo.`;

async function chiediErrori(testo, chiavi, autore) {
  const { controlla } = require('./ai.js');
  for (let k = 1; ; k++) {
    try {
      const p = leggiJson(await controlla(testo, autore));
      if (!Array.isArray(p.errori)) throw new Error('manca "errori"');
      const out = {};
      for (const x of p.errori) {
        const dove = String((x && x.dove) || '').trim();
        const c = chiavi.find(y => y.toLowerCase() === dove.toLowerCase());
        if (!c) throw new Error(`"dove" non valido: ${dove}`);
        out[c] = String(x.perche || 'testo sbagliato').slice(0, 220);
      }
      return out;
    } catch (err) {
      if (k >= 2) throw new Error(`controllo non riuscito: ${err.message}`);
      console.warn(`  ⚠ controllo, tentativo ${k}/2: ${err.message}`);
    }
  }
}

// Una sezione: frase, approfondimento, aforisma e parole. Restituisce { dove: perché } solo per ciò che non va.
async function sezione(out, titoli, autore) {
  const parole = out.segments.filter(s => s.type !== 'plain'), pezzi = { frase: out.frase, approfondimento: out.approfondimento, ...(out.aforisma ? { aforisma: out.aforisma } : {}), ...(out.gancio ? { gancio: out.gancio } : {}) };
  parole.forEach((s, i) => { pezzi[`parola${i + 1}`] = `«${s.text}»: ${s.detail}${((s.discesa || []).find(d => d.livello === 'contesto') || {}).testo ? ` Oggi: ${s.discesa.find(d => d.livello === 'contesto').testo}` : ''}`; });
  const e = await chiediErrori(`${REGOLE}
- PAROLE: le voci "parola" sono piccole spiegazioni da dizionario. Qui sono ammesse conoscenze generali, ma devono essere certe e giuste, spiegare davvero la parola a un ragazzo di 14 anni, nel senso che ha nella frase. "Negoziazione commerciale" non spiega "auto cinesi": va bocciata. Boccia anche se la persona o il luogo descritti non sono quelli della frase.
- AFORISMA: deve ricordare il fatto con una frase sensata e corretta. Boccialo se è assurdo, offensivo, fa la morale o aggiunge un giudizio che il fatto non contiene.

TITOLI:
${titoli.map(t => `- ${t}`).join('\n')}

TESTI:
${Object.entries(pezzi).map(([k, v]) => `${k}: ${v}`).join('\n')}

Rispondi solo con questo JSON. Se va tutto bene la lista è vuota: {"errori": [{"dove": "${Object.keys(pezzi).join(' | ')}", "perche": "in una frase, che cosa è sbagliato e come correggerlo"}]}`, Object.keys(pezzi), autore);
  const daTogliere = parole.filter((s, i) => e[`parola${i + 1}`]);
  return { frase: e.frase, approfondimento: e.approfondimento, aforisma: e.aforisma, gancio: e.gancio, parole: daTogliere, motivi: Object.entries(e).map(([k, v]) => `${k.startsWith('parola') ? `la spiegazione di «${parole[Number(k.slice(6)) - 1].text}»` : `"${k}"`}: ${v}`) };
}

// Un elenco di frasi, ognuna con le sue fonti. Restituisce { numero: perché } per quelle da non pubblicare.
async function frasi(coppie) {
  if (!coppie.length) return {};
  return chiediErrori(`${REGOLE}

${coppie.map(c => `TESTO ${c.n}: ${c.testo}\nFonte del testo ${c.n}:\n${c.fonte.map(t => `- ${t}`).join('\n')}`).join('\n\n')}

Rispondi solo con questo JSON. Se va tutto bene la lista è vuota: {"errori": [{"dove": "numero del testo", "perche": "in una frase, che cosa è sbagliato e come correggerlo"}]}`, coppie.map(c => String(c.n)));
}

module.exports = { sezione, frasi, leggiJson };
