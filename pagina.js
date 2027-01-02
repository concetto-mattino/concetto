// ============================================================
// Concètto — L'edizione di oggi come pagina semplice (edizioni/it/oggi.html)
// ============================================================
// Solo HTML, senza script: la leggono gli assistenti vocali, i lettori di schermo e i motori di ricerca.
// Gli "id" dei titoli sono stabili e uguali alle chiavi delle sezioni. L'ordine e i nomi sono quelli del menu del sito.
// Variabile facoltativa SITE_URL: indirizzo del sito, quando ci sarà.
// ============================================================
const SEZIONI = [
  ['italia', 'Italia'], ['esteri', 'Esteri'], ['economia', 'Economia'], ['tecnologia', 'Tecnologia'], ['cultura', 'Cultura & Spettacolo'],
  ['ambiente', 'Ambiente'], ['moda', 'Moda & Lifestyle'], ['gossip', 'Gossip'], ['sport', 'Sport'], ['concettoplus', 'Concètto+'],
];
const MESI = 'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre'.split(' ');
const GIORNI = 'domenica lunedì martedì mercoledì giovedì venerdì sabato'.split(' ');
const x = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const web = u => /^https?:\/\//i.test(String(u || ''));

function dataLunga(iso) {
  const [a, m, g] = String(iso).split('-').map(Number);
  return `${GIORNI[new Date(Date.UTC(a, m - 1, g)).getUTCDay()]} ${g === 1 ? '1º' : g} ${MESI[m - 1]} ${a}`;
}
function fonti(l) {
  const v = (l || []).filter(f => web(f.url)).map(f => `<a href="${x(f.url)}">${x(f.nome || 'fonte')}</a>${f.licenza ? ` (${web(f.licenza_url) ? `<a href="${x(f.licenza_url)}">${x(f.licenza)}</a>` : x(f.licenza)}${f.modifiche ? `, ${x(f.modifiche)}` : ''})` : ''}`);
  return v.length ? `<p>Fonti: ${v.join(', ')}</p>\n` : '';
}

function pagina(ed, { sito = process.env.SITE_URL, sospesa = false } = {}) {
  const link = web(sito) ? String(sito).replace(/\/*$/, '/') : '';
  if (sospesa) return intera('Concètto, edizione sospesa', 'Concètto è sospeso per una verifica.', `<h1>Concètto, edizione sospesa</h1>
<p>Oggi Concètto non ha un'edizione da leggere: è sospesa per una verifica.</p>`);
  const quando = dataLunga(ed.data), c = ed.categorie || {};
  // L'invito alle discese c'è solo se nell'edizione ce ne sono
  const discese = Object.values(c).some(s => (s.segments || []).some(v => v.voce || (v.discesa || []).length > 1));
  const porta = id => (link && discese ? `<p><a href="${x(`${link}?data=${ed.data}&sezione=${id}`)}">Apri la discesa sul sito</a></p>\n` : '');
  const parti = SEZIONI.filter(([id]) => c[id] && c[id].frase).map(([id, nome]) => {
    const s = c[id];
    return `<section>\n<h2 id="${id}">${x(nome)}</h2>\n${s.notizia_del || s.stale ? `<p>Notizia di ${x(dataLunga(s.notizia_del || s.stale_da))}</p>\n` : ''}${s.corretto ? `<p>${x(s.corretto.nota)}</p>\n` : ''}<p>${x(s.frase)}</p>\n${fonti(s.fonti)}${porta(id)}</section>`;
  });
  // In cima: le sezioni del CORE, nell'ordine dell'edizione, e l'aforisma del giorno
  const nomi = Object.fromEntries(SEZIONI), core = (ed.core || []).filter(id => nomi[id] && c[id] && c[id].frase), a = ed.aforisma;
  const cima = [];
  if (core.length) cima.push(`<section>\n<h2 id="core">Il CORE di oggi</h2>\n<ol>\n${core.map(id => `<li><strong>${x(nomi[id])}.</strong> ${x(c[id].frase)}${c[id].stale ? ` (Testo di ${x(dataLunga(c[id].stale_da))})` : ''}</li>`).join('\n')}\n</ol>\n</section>`);
  if (a && a.testo) cima.push(`<section>\n<h2 id="aforisma">L'aforisma di oggi</h2>\n<p>${x(a.testo)}</p>\n${a.firma || a.autore ? `<p>Firma: ${x(a.firma || a.autore)}</p>\n` : ''}${a.aggancio && a.aggancio.testo ? `<p>${x(a.aggancio.testo)}</p>\n` : ''}</section>`);
  const buone = (ed.giorno && ed.giorno.lutto ? [] : (ed.buone_notizie || []).filter(n => n.titolo)) || [];
  if (buone.length) parti.push(`<section>\n<h2 id="buone">Solo Buone Notizie!</h2>\n${buone.map(n => `${n.anno ? '<p>Dalla storia</p>\n' : ''}<p>${x(n.titolo)}</p>\n${fonti(n.fonti)}`).join('')}</section>`);
  const blocco = (id, nome, dentro) => parti.push(`<section>\n<h2 id="${id}">${nome}</h2>\n${dentro}</section>`);
  // Le strisce leggere, nell'ordine del sito: rubriche prima delle buone notizie, poi video e libro
  const rub = { brunch: 'Brunch dal Mondo', 'ai-generation': 'AI Generation', numero: 'Il Numero' }, ultima = buone.length ? parti.pop() : null;
  for (const r of ed.rubriche || []) if (r.titolo && rub[r.id]) blocco(r.id, rub[r.id], `<p>${r.cifra ? `<strong>${x(r.cifra)}${r.unita ? ` ${x(r.unita)}` : ''}</strong> ` : ''}${x(r.titolo)}</p>\n<p>${x(r.testo)}</p>\n${fonti(r.fonti)}`);
  if (ultima) parti.push(ultima);
  const e = ed.entertainment, b = ed.libro;
  if (e && e.titolo && /^[\w-]{11}$/.test(e.youtube)) blocco('entertainment', 'Entertainment', `<p>${x(e.artista)}, ${x(e.titolo)}. ${x(e.descrizione)} <a href="https://www.youtube.com/watch?v=${x(e.youtube)}">Guarda il video su YouTube</a></p>\n`);
  if (b && b.titolo) blocco('libro', 'Il libro', `<p><cite>${x(b.titolo)}</cite>, ${x(b.autore)}, ${x(b.anno)}</p>\n<p>${x(b.descrizione)}</p>\n${fonti(b.fonti)}`);
  // Le spiegazioni restano sul sito: qui c'è solo l'invito
  const invito = `<section>\n<h2 id="continua">Continua sul sito</h2>\n<p>${discese ? 'Le parole di oggi si aprono sul sito di Concètto: spiegazioni, storia e collegamenti sono lì.' : 'Sul sito di Concètto le parole colorate di oggi hanno la loro spiegazione.'}${link ? ` <a href="${x(link)}">Apri Concètto</a>` : ''}</p>\n</section>`;
  return intera(`Concètto, ${quando}`, `Concètto, l'edizione di ${quando}: il CORE, l'aforisma e una riga per ogni sezione, con le fonti.`,
    `<h1>Concètto, ${x(quando)}</h1>\n${[...cima, ...parti, invito].join('\n')}`);
}

function intera(titolo, descrizione, corpo) {
  return `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${x(titolo)}</title>
<meta name="description" content="${x(descrizione)}">
</head>
<body>
<main>
${corpo}
</main>
<footer><p>Concètto racconta i fatti del giorno con parole proprie, con l'aiuto dell'intelligenza artificiale. Le fonti sono indicate con il link. I fatti del giorno sono individuati con il <a href="https://www.gdeltproject.org/">GDELT Project</a>.</p></footer>
</body>
</html>
`;
}

module.exports = { pagina, SEZIONI };
