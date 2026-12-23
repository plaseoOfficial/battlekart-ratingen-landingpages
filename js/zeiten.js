/* =========================================================
   Öffnungszeiten mit NRW-Ferien, Feiertagen und Schließtagen (Logik von Johannes, PR #35, 22.12.2026).
   Rechnet nur im Browser: kein Abruf, kein Schlüssel. Setzt ein:
   - #hero-open und #today-open: »Heute geöffnet bis …« bzw. an Schließtagen »Heute geschlossen, wieder ab …«
   - Quick Infos (window.BK_ZEITEN aus js/infos.js): Zeiten der nächsten sieben Tage
   - Karte »Die nächsten sieben Tage« (data-google="woche", Hakenname wie in PR #34/#35)
   Geladen von js/infos.js (alle Seiten mit Gerüst und /gutschein/) und direkt von den Seiten unter /ga/.
   Reihenfolge je Tag: Schließtag, dann Feiertag oder Schulferien (Ferienzeiten), sonst reguläre Zeiten.
   Neue Schließtage hier UND in api/anfrage.js, js/anfrage.js, ga/ratingen/index.html eintragen.
   ========================================================= */
(function () {
  'use strict';
  /* [öffnet, schließt] in Stunden, null = geschlossen. 0 = Sonntag … 6 = Samstag */
  var REGULAER = { 0: [10, 21], 1: null, 2: [15, 21], 3: [15, 21], 4: [15, 21], 5: [15, 22], 6: [10, 22] };
  var FERIENZEITEN = { 0: [10, 21], 1: [10, 21], 2: [10, 21], 3: [10, 21], 4: [10, 21], 5: [10, 22], 6: [10, 22] };
  var GESCHLOSSEN = ['2026-12-24', '2026-12-25', '2026-12-26', '2026-12-31', '2027-01-01'];
  /* Schulferien NRW, erster und letzter Ferientag (schulministerium.nrw, Ferienordnung bis 2029/30, Abruf Johannes 22.12.2026) */
  var FERIEN = [
    ['2026-12-23', '2027-01-06', 'Weihnachtsferien'],
    ['2027-03-22', '2027-04-03', 'Osterferien'],
    ['2027-05-18', '2027-05-18', 'Pfingstferien'],
    ['2027-07-19', '2027-08-31', 'Sommerferien'],
    ['2027-10-23', '2027-11-06', 'Herbstferien'],
    ['2027-12-24', '2028-01-08', 'Weihnachtsferien'],
    ['2028-04-10', '2028-04-22', 'Osterferien'],
    ['2028-07-10', '2028-08-22', 'Sommerferien'],
    ['2028-10-23', '2028-11-04', 'Herbstferien'],
    ['2028-12-21', '2029-01-05', 'Weihnachtsferien'],
    ['2029-03-26', '2029-04-07', 'Osterferien'],
    ['2029-05-22', '2029-05-22', 'Pfingstferien'],
    ['2029-07-02', '2029-08-14', 'Sommerferien'],
    ['2029-10-15', '2029-10-27', 'Herbstferien'],
    ['2029-12-20', '2030-01-04', 'Weihnachtsferien'],
    ['2030-04-15', '2030-04-27', 'Osterferien']
  ];
  var TAGE = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
  var KURZ = ['So.', 'Mo.', 'Di.', 'Mi.', 'Do.', 'Fr.', 'Sa.'];

  function zwei(n) { return (n < 10 ? '0' : '') + n; }
  function iso(j, m, t) { return j + '-' + zwei(m) + '-' + zwei(t); }
  function plus(datum, n) {
    var d = new Date(datum + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function wochentag(datum) { return new Date(datum + 'T12:00:00Z').getUTCDay(); }
  function kurzdatum(datum) { return datum.slice(8, 10) + '.' + datum.slice(5, 7) + '.'; }
  function spanne(z) { return z ? z[0] + '–' + z[1] + ' Uhr' : 'geschlossen'; }

  function feiertage(j) { // gesetzliche Feiertage NRW, Ostern nach dem anonymen gregorianischen Algorithmus
    var a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4;
    var f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    var i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    var o = iso(j, Math.floor((h + l - 7 * m + 114) / 31), ((h + l - 7 * m + 114) % 31) + 1), t = {};
    t[iso(j, 1, 1)] = 'Neujahr'; t[plus(o, -2)] = 'Karfreitag'; t[plus(o, 1)] = 'Ostermontag';
    t[iso(j, 5, 1)] = 'Tag der Arbeit'; t[plus(o, 39)] = 'Christi Himmelfahrt'; t[plus(o, 50)] = 'Pfingstmontag';
    t[plus(o, 60)] = 'Fronleichnam'; t[iso(j, 10, 3)] = 'Tag der Deutschen Einheit'; t[iso(j, 11, 1)] = 'Allerheiligen';
    t[iso(j, 12, 25)] = '1. Weihnachtstag'; t[iso(j, 12, 26)] = '2. Weihnachtstag';
    return t;
  }

  function tag(datum) {
    var wt = wochentag(datum), name = feiertage(Number(datum.slice(0, 4)))[datum] || null;
    if (!name) FERIEN.forEach(function (f) { if (datum >= f[0] && datum <= f[1]) name = f[2]; });
    var zu = GESCHLOSSEN.indexOf(datum) > -1;
    return { datum: datum, wt: wt, name: name, zu: zu, zeit: zu ? null : (name ? FERIENZEITEN : REGULAER)[wt] };
  }

  var jetzt = new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); // wie in js/infos.js
  var heute = iso(jetzt.getFullYear(), jetzt.getMonth() + 1, jetzt.getDate()), stunde = jetzt.getHours() + jetzt.getMinutes() / 60;
  var woche = [0, 1, 2, 3, 4, 5, 6].map(function (n) { return tag(plus(heute, n)); });

  /* ---------- Zeile »Heute …« ---------- */
  function heuteText() {
    var d = woche[0], naechster;
    if (d.zeit && stunde >= d.zeit[0] && stunde < d.zeit[1]) return 'Heute geöffnet bis ' + d.zeit[1] + ' Uhr · ';
    if (d.zeit && stunde < d.zeit[0]) return 'Heute ab ' + d.zeit[0] + ' Uhr geöffnet · ';
    if (!d.zu) return ''; // nach Ladenschluss und am regulären Montag wie bisher keine Zeile
    naechster = woche.slice(1).filter(function (x) { return x.zeit; })[0];
    return 'Heute geschlossen' + (naechster ? ', wieder ab ' + KURZ[naechster.wt] + ' ' + kurzdatum(naechster.datum) + ' um ' + naechster.zeit[0] + ' Uhr' : '') + ' · ';
  }
  var text = heuteText(), oben = document.getElementById('hero-open'), unten = document.getElementById('today-open');
  if (oben) oben.textContent = text;
  if (unten) { unten.textContent = text; unten.style.fontWeight = text ? '800' : ''; }

  /* ---------- Quick Infos ---------- */
  var z = window.BK_ZEITEN;
  if (z) {
    var proTag = {};
    woche.forEach(function (d) { z[d.wt] = d.zeit; proTag[TAGE[d.wt]] = d; });
    Array.prototype.forEach.call(document.querySelectorAll('.infos__zeiten div'), function (zeile) {
      var d = proTag[zeile.querySelector('dt').textContent]; // abweichende Tage mit Datum, sie gelten nur diese Woche
      if (d) zeile.querySelector('dd').textContent = spanne(d.zeit) + (d.zu || d.name ? ' (' + kurzdatum(d.datum) + ')' : '');
    });
  }

  /* ---------- Karte »Die nächsten sieben Tage« ---------- */
  var karte = document.querySelector('[data-google="woche"]'), liste = karte && karte.querySelector('ul');
  if (liste) {
    liste.textContent = '';
    woche.forEach(function (d, i) {
      var li = document.createElement('li'), links = document.createElement('span'), rechts = document.createElement('b');
      links.textContent = (i ? '' : 'Heute, ') + KURZ[d.wt] + ' ' + kurzdatum(d.datum);
      if (d.name) { var em = document.createElement('em'); em.textContent = d.name; links.appendChild(em); }
      rechts.textContent = spanne(d.zeit);
      if (!i) li.className = 'ist-heute';
      li.appendChild(links); li.appendChild(rechts); liste.appendChild(li);
    });
    karte.hidden = false;
  }
})();
