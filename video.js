// ============================================================
// Concètto — Il video della striscia Entertainment, aggiunto solo ai file messi online
// ============================================================
// Uso: node motore/video.js pagina/edizioni/it   (oppure "prova": cerca e dice solo se c'è)
// I dati di YouTube non entrano mai nel repository, perché la storia dei file li conserverebbe oltre i 30 giorni permessi.
// video.json sta soltanto online: il video di oggi e gli id usciti negli ultimi 28 giorni. Ogni messa online lo rilegge da lì.
// Se qualcosa non va, l'edizione esce senza video: questo passaggio non ferma mai la messa online.
// ============================================================
const fs = require('fs');
const path = require('path');
const R = require('./rubriche.js');
const { pagina } = require('./pagina.js');

const chiave = process.env.YOUTUBE_API_KEY;
const riga = t => { console.log(t); if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${t}\n`); };

async function main(dir) {
  if (dir === 'prova') {
    const v = await R.entertainment({ chiave, usati: [] });
    return riga(`Entertainment: ${v ? 'video trovato, lo vedrai nel sito dopo la pubblicazione' : chiave ? 'oggi nessun video adatto' : 'manca la chiave YOUTUBE_API_KEY'}`);
  }
  const file = path.join(dir, 'oggi.json'), ed = JSON.parse(fs.readFileSync(file, 'utf8'));
  const [utente, spazio] = String(process.env.GITHUB_REPOSITORY || 'concetto-mattino/concetto').split('/');
  let prima = {};
  try {
    const res = await fetch(`https://${utente.toLowerCase()}.github.io/${spazio}/edizioni/it/video.json?t=${Date.now()}`, { signal: AbortSignal.timeout(15000) });
    if (res.ok) prima = await res.json();
  } catch (err) { console.warn(`  ⚠ elenco dei video usciti: ${err.message}`); }
  const limite = new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10);
  const usciti = (prima.usciti || []).filter(x => x.data >= limite);
  const fuori = ed.fermo || (ed.ritirate || []).includes('entertainment') || (ed.giorno && ed.giorno.lutto);
  let video = prima.data === ed.data && ed.data >= limite ? prima.video : null;
  if (!video && !fuori) try { video = await R.entertainment({ chiave, usati: usciti.map(x => x.id) }); } catch (err) { console.warn(`  ⚠ Entertainment: ${err.message}`); }
  if (video && !usciti.some(x => x.id === video.youtube)) usciti.push({ data: ed.data, id: video.youtube });
  fs.writeFileSync(path.join(dir, 'video.json'), JSON.stringify({ data: ed.data, ...(video ? { video } : {}), usciti }));
  if (!video || fuori) return console.log('  Entertainment: oggi non esce');
  ed.entertainment = video;
  fs.writeFileSync(file, JSON.stringify(ed, null, 2));
  fs.writeFileSync(path.join(dir, 'oggi.html'), pagina(ed));
  console.log('  ✓ Entertainment');
}
main(process.argv[2] || '').catch(err => console.warn(`  ⚠ Entertainment: ${err.message}`));
