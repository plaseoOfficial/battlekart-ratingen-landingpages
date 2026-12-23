/* Live-Bewertungen von Google (Vercel-Funktion, GET /api/google), Johannes 22.12.2026, aus PR #35
   Liefert Note, Anzahl und die »Bewertung der Woche« aus dem Google-Profil. Geladen von js/google.js, das nur auf Seiten
   mit data-google="bewertungen" läuft. Öffnungszeiten kommen aus js/zeiten.js, nicht von hier.
   Vercel → Settings → Environment Variables, danach neu deployen:
     GOOGLE_PLACES_KEY   API-Schlüssel, nur für »Places API (New)« zugelassen
     GOOGLE_PLACE_ID     optional, Standard: Profil BattleKart Düsseldorf-Ratingen
   Ohne Schlüssel oder bei einem Fehler: bewertungen = null, die Seite behält den Stand aus stimmen.json.
   »Bewertung der Woche«: die neueste mit mindestens 4 Sternen und Text, geschrieben vor Montag 0 Uhr. Google liefert
   höchstens fünf Bewertungen. Google-Daten nie zwischenspeichern (Nutzungsbedingungen der Places API); die Kosten
   begrenzt das Tageskontingent in der Google Cloud (32 Abrufe). Einrichtung: README, »Live-Bewertungen von Google«. */
'use strict';

const PLACE_ID = process.env.GOOGLE_PLACE_ID || 'ChIJm8oliZbJuEcRxrACm8RJ8fE';
const FELDER = 'rating,userRatingCount,reviews';
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];

const heuteBerlin = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' });
function plusTage(isoDatum, n) {
  const d = new Date(isoDatum + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
const wochentag = (isoDatum) => new Date(isoDatum + 'T12:00:00Z').getUTCDay();

async function holeGoogle(schluessel) {
  const ab = new AbortController();
  const uhr = setTimeout(() => ab.abort(), 6000);
  try {
    const r = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(PLACE_ID)}?languageCode=de&regionCode=DE`, {
      headers: { 'X-Goog-Api-Key': schluessel, 'X-Goog-FieldMask': FELDER },
      signal: ab.signal,
    });
    if (!r.ok) throw new Error('Google antwortet mit ' + r.status);
    return await r.json();
  } finally {
    clearTimeout(uhr);
  }
}

function bewertungDerWoche(g, heute) {
  const liste = (g && Array.isArray(g.reviews) ? g.reviews : [])
    .map((r) => ({
      sterne: r.rating,
      zeit: r.publishTime || '',
      text: ((r.originalText && r.originalText.languageCode === 'de' ? r.originalText.text : (r.text && r.text.text)) || '').trim(),
      name: (r.authorAttribution && r.authorAttribution.displayName) || '',
      autorLink: (r.authorAttribution && r.authorAttribution.uri) || '',
      link: r.googleMapsUri || '',
    }))
    .filter((r) => r.sterne >= 4 && r.text && r.name)
    .sort((a, b) => (a.zeit < b.zeit ? 1 : -1));
  if (!liste.length) return null;
  const montag = plusTage(heute, -((wochentag(heute) + 6) % 7)); // Beginn der laufenden Woche
  const r = liste.find((x) => x.zeit.slice(0, 10) < montag) || liste[liste.length - 1];
  let text = r.text.replace(/\s+/g, ' ');
  if (text.length > 320) text = text.slice(0, 320).replace(/\s+\S*$/, '') + ' […]';
  const d = new Date(r.zeit);
  const monat = isNaN(d) ? '' : `${MONATE[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
  const https = (u) => (/^https:\/\//.test(u) ? u : '');
  return { sterne: r.sterne, text, name: r.name, monat, autorLink: https(r.autorLink), link: https(r.link) };
}

module.exports = async (req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405;
    res.setHeader('Allow', 'GET, HEAD');
    return res.end(JSON.stringify({ ok: false }));
  }
  let g = null;
  if (process.env.GOOGLE_PLACES_KEY) {
    try { g = await holeGoogle(process.env.GOOGLE_PLACES_KEY); } catch (fehler) { console.error('Google-Daten:', fehler.message); }
  }
  const bewertungen = g && typeof g.rating === 'number' && typeof g.userRatingCount === 'number'
    ? { sterne: g.rating.toFixed(1).replace('.', ','), anzahl: g.userRatingCount, woche: bewertungDerWoche(g, heuteBerlin()) }
    : null;
  // Leere Antwort eine Stunde im CDN halten, das schont das Kontingent, wenn Google gerade nicht antwortet
  res.setHeader('Cache-Control', g ? 'private, no-store' : 'public, max-age=0, s-maxage=3600');
  res.statusCode = 200;
  return res.end(JSON.stringify({ ok: true, bewertungen }));
};
