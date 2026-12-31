// La riga del giorno: santo e meteo. Sono facoltativi: se un servizio non risponde, quella voce manca e l'edizione esce lo stesso.
// Li chiede il motore una volta al mattino, così chi legge non manda la sua posizione a nessuno.

const LUOGO = { nome: 'Roma', lat: 41.89, lon: 12.48 };

// MET Norway vuole sapere quale programma chiama: si presenta con l'indirizzo pubblico del repository, senza dati personali.
const chi = () => (process.env.GITHUB_REPOSITORY ? `Concetto/1.0 github.com/${process.env.GITHUB_REPOSITORY}` : '');

// Nomi di https://api.met.no/weatherapi/weathericon/2.0/documentation, senza _day/_night
function descrivi(codice) {
  const c = String(codice || '').replace(/_(day|night|polartwilight)$/, '');
  if (!c) return '';
  if (/thunder/.test(c)) return 'temporali';
  if (/sleet/.test(c)) return 'pioggia mista a neve';
  if (/snow/.test(c)) return /^light/.test(c) ? 'neve debole' : 'neve';
  if (/rain/.test(c)) return /^light/.test(c) ? 'pioggia debole' : /^heavy/.test(c) ? 'pioggia forte' : /showers/.test(c) ? 'rovesci' : 'pioggia';
  return { clearsky: 'sereno', fair: 'poco nuvoloso', partlycloudy: 'parzialmente nuvoloso', cloudy: 'coperto', fog: 'nebbia' }[c] || '';
}

const roma = (iso, opzioni) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome', ...opzioni }).format(new Date(iso));

// Tempo previsto nel pomeriggio e temperatura massima tra le 8 e le 20
async function meteo(dataISO) {
  if (!chi()) return null;
  const res = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${LUOGO.lat}&lon=${LUOGO.lon}`,
    { headers: { 'User-Agent': chi() }, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const ore = ((await res.json()).properties.timeseries || [])
    .filter(x => roma(x.time, { dateStyle: 'short' }) === dataISO)
    .map(x => ({ ora: Number(roma(x.time, { hour: '2-digit', hour12: false })), d: x.data }))
    .filter(x => x.ora >= 8 && x.ora <= 20);
  const gradi = ore.map(x => x.d.instant.details.air_temperature).filter(Number.isFinite);
  const pomeriggio = ore.filter(x => x.d.next_6_hours || x.d.next_1_hours).sort((a, b) => Math.abs(a.ora - 12) - Math.abs(b.ora - 12))[0];
  const testo = pomeriggio ? descrivi((pomeriggio.d.next_6_hours || pomeriggio.d.next_1_hours).summary.symbol_code) : '';
  if (!testo || !gradi.length) return null;
  return { luogo: LUOGO.nome, testo, gradi: Math.round(Math.max(...gradi)), fonte: { nome: 'MET Norway', url: 'https://api.met.no/', licenza: 'CC BY 4.0' } };
}

async function santo() {
  const res = await fetch('https://www.santodelgiorno.it/santi.json', { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const elenco = Object.values(await res.json());
  const s = elenco.find(x => x && String(x.default) === '1') || elenco[0];
  const nome = String((s && s.nome) || '').replace(/\s+/g, ' ').trim();
  return nome && nome.length <= 80 && !/[<>]/.test(nome) ? nome : null;
}

// prima: ciò che è già salvato nell'edizione di oggi, così non si richiede due volte
async function giorno(dataISO, prima) {
  const out = { ...(prima || {}) };
  for (const [nome, leggi] of [['santo', santo], ['meteo', () => meteo(dataISO)]]) {
    if (out[nome]) continue;
    try { const v = await leggi(); if (v) out[nome] = v; } catch (err) { console.warn(`${nome} non disponibile: ${err.message}`); }
  }
  return Object.keys(out).length ? out : undefined;
}

module.exports = { giorno, descrivi };
