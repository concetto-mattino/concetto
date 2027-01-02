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

const REGOLE = `Sei il caporedattore di un quotidiano italiano letto anche nelle scuole. Un collega ha scritto i testi qui sotto partendo soltanto dai titoli. Segnala gli errori veri, e dai a ognuno un peso:
"grave" = così non può uscire. "lieve" = si può migliorare, ma è corretto. Se sei incerto, è "lieve".

È GRAVE soltanto se:
- FATTI: il testo dice una cosa che i titoli non dicono, scambia chi fa e chi subisce, o confonde persone, luoghi e date. Se la polizia di Berlino uccide un italiano armato, "Berlino attacca un italiano" è falso. "Dopo" non vuol dire "a causa di". Un "record" va detto com'è: "mai così alti dal 2016" non è un record assoluto.
- ITALIANO: c'è un errore vero di grammatica ("la divieto", "ha precipitato"), una parola usata con un significato sbagliato o una frase senza senso.
- CHIAREZZA: chi non ha letto i titoli non può capire chi ha fatto che cosa, o resta una domanda ovvia ("un nuovo record": di che cosa?). Oppure il testo è scritto come un titolo di giornale, senza articoli o con pezzi staccati da punto e virgola.
- PRIMATI: "record", "il più lungo", "il primo" vanno bene solo se un titolo li attribuisce proprio a quella persona o cosa. Se un titolo dice che il discorso più lungo è di Scalfaro, scrivere che il record è di Mattarella è falso.
- PERSONE PRIVATE: fa il nome di un minore, di un malato, di una vittima o di un indagato che non è un personaggio pubblico, o racconta la salute di una persona privata.
- SUICIDIO: racconta un suicidio o un tentativo di suicidio, anche solo come finale di un'altra notizia.
- RISPETTO: offende o prende in giro un popolo, una persona o una vittima, scherza sui morti, dà colpe.

NON è grave: lo stile, un sinonimo che preferiresti, un tono poetico, un particolare omesso, una spiegazione breve ma giusta, maiuscole e trattini. Prima di segnalare rileggi i titoli: se una cosa c'è, non è un errore.`;

async function chiediErrori(testo, chiavi, autore) {
  const { controlla } = require('./ai.js');
  for (let k = 1; ; k++) {
    try {
      const p = leggiJson(await controlla(testo, autore));
      if (!Array.isArray(p.errori)) throw new Error('manca "errori"');
      const out = {};
      for (const x of p.errori) {
        const dove = String((x && x.dove) || '').trim();
        if (String((x && x.peso) || 'grave').toLowerCase().startsWith('liev')) continue;
        // "testo 2", "frase 1": vale la voce nominata. Con un testo solo, ogni errore grave riguarda quello.
        const n = (dove.match(/\d+/) || [])[0], c = chiavi.find(y => y.toLowerCase() === dove.toLowerCase()) || (chiavi.length === 1 ? chiavi[0] : chiavi.find(y => y === n));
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
  parole.forEach((s, i) => { pezzi[`parola${i + 1}`] = `«${s.text}»: ${s.detail}${s.base ? ` [fonte: ${s.base}]` : ''}${((s.discesa || []).find(d => d.livello === 'contesto') || {}).testo ? ` Oggi: ${s.discesa.find(d => d.livello === 'contesto').testo}` : ''}`; });
  const e = await chiediErrori(`${REGOLE}
- PAROLE: le voci "parola" sono piccole spiegazioni. Qui non contano i titoli: contano la fonte indicata, se c'è, e le conoscenze certe. È grave se la spiegazione contraddice la fonte, se parla di un'altra persona o di un altro luogo, o se non spiega nulla ("negoziazione commerciale" per "auto cinesi"). Se la fonte lo conferma, non è un errore.
- AFORISMA: per sua natura è libero e poetico, e questo non è un errore. È grave solo se è falso, offensivo, sgrammaticato o se non significa nulla: "Il nuovo record segna l'anno finale" non significa nulla. Se non sapresti spiegarlo a un ragazzo con parole tue, è grave.

TITOLI:
${titoli.map(t => `- ${t}`).join('\n')}

TESTI:
${Object.entries(pezzi).map(([k, v]) => `${k}: ${v}`).join('\n')}

Rispondi solo con questo JSON. Se va tutto bene la lista è vuota: {"errori": [{"dove": "${Object.keys(pezzi).join(' | ')}", "peso": "grave | lieve", "perche": "in una frase, che cosa è sbagliato e come correggerlo"}]}`, Object.keys(pezzi), autore);
  const daTogliere = parole.filter((s, i) => e[`parola${i + 1}`]);
  return { frase: e.frase, approfondimento: e.approfondimento, aforisma: e.aforisma, gancio: e.gancio, parole: daTogliere, motivi: Object.entries(e).map(([k, v]) => `${k.startsWith('parola') ? `la spiegazione di «${parole[Number(k.slice(6)) - 1].text}»` : `"${k}"`}: ${v}`) };
}

// Un elenco di frasi, ognuna con le sue fonti. Restituisce { numero: perché } per quelle da non pubblicare.
async function frasi(coppie) {
  if (!coppie.length) return {};
  return chiediErrori(`${REGOLE}

${coppie.map(c => `TESTO ${c.n}: ${c.testo}\nFonte del testo ${c.n}:\n${c.fonte.map(t => `- ${t}`).join('\n')}`).join('\n\n')}

Rispondi solo con questo JSON. Se va tutto bene la lista è vuota: {"errori": [{"dove": "numero del testo", "peso": "grave | lieve", "perche": "in una frase, che cosa è sbagliato e come correggerlo"}]}`, coppie.map(c => String(c.n)));
}

module.exports = { sezione, frasi, leggiJson };
