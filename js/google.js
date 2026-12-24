/* =========================================================
   Live-Bewertungen von Google (Johannes 22.12.2026, aus PR #35). Geladen von js/infos.js auf Seiten mit
   data-google="bewertungen" und direkt von /ga/ratingen/. Setzt Note, Anzahl und die »Bewertung der Woche« statt des
   ersten Zitats ein. Abruf erst, wenn die Bewertungen in Sicht kommen (Kontingent). Ohne Antwort bleibt der feste Text.
   Texte von Google nur als Text einsetzen, nie als HTML. Google-Vorgaben: Quelle »Google Maps« (nicht übersetzen),
   Autor mit Link, Link zur Bewertung, Hinweis zur Auswahl. Öffnungszeiten: js/zeiten.js.
   ========================================================= */
(function () {
  'use strict';
  function el(tag, text, klasse) {
    var n = document.createElement(tag);
    if (text != null) n.textContent = text;
    if (klasse) n.className = klasse;
    return n;
  }
  function datumText(iso) { var t = iso.split('-'); return t[2] + '.' + t[1] + '.'; }
  function jetzt() { return new Date(new Date().toLocaleString('en-US', { timeZone: 'Europe/Berlin' })); }
  function heuteIso() {
    var n = jetzt(), m = n.getMonth() + 1, t = n.getDate();
    return n.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (t < 10 ? '0' : '') + t;
  }
  function setzeText(knoten, text) { // Text ersetzen, Bildzeichen (z. B. Stern-SVG) im Knoten behalten
    Array.prototype.slice.call(knoten.childNodes).forEach(function (c) { if (c.nodeType === 3) knoten.removeChild(c); });
    knoten.appendChild(document.createTextNode(text));
  }
  function maps() { var s = el('span', 'Google Maps'); s.setAttribute('translate', 'no'); return s; }
  function satz(teile) { // Text und Knoten zu einem Absatzinhalt
    var f = document.createDocumentFragment();
    teile.forEach(function (t) { f.appendChild(typeof t === 'string' ? document.createTextNode(t) : t); });
    return f;
  }

  /* ---------- Bewertungen ---------- */
  function bewertungen(b) {
    var box = document.querySelector('[data-google="bewertungen"]');
    if (!box || !b) return;
    var h2 = box.querySelector('h2'), lead = box.querySelector('.section__head .lead');
    if (h2 && b.sterne) setzeText(h2, b.sterne + ' Sterne bei Google.');
    // nur die Zahl am Anfang tauschen, der Rest des Satzes bleibt (z. B. auf /ga/ratingen/)
    if (lead && b.anzahl && /^\s*[\d.]+/.test(lead.textContent)) {
      lead.textContent = lead.textContent.replace(/^\s*[\d.]+/, b.anzahl.toLocaleString('de-DE'));
    }
    var stand = box.querySelector('[data-google="bewertung-stand"]');
    if (stand) stand.textContent = 'Stand: ' + datumText(heuteIso()) + heuteIso().slice(0, 4) + '.';
    var w = b.woche, karte = box.querySelector('.stimmen .stimme'), raster = box.querySelector('.stimmen');
    if (raster && !box.querySelector('.google-quelle')) {
      var q = el('p', null, 'google-quelle');
      q.appendChild(satz(w ? ['Note, Anzahl und die Bewertung der Woche live von ', maps(),
        '. Gezeigt wird die neueste Bewertung mit mindestens vier Sternen aus den Bewertungen, die Google als relevanteste liefert. Sie wechselt montags.']
        : ['Note und Anzahl live von ', maps(), '.']));
      raster.parentNode.insertBefore(q, raster.nextSibling);
    }
    if (!w || !karte) return;
    var neu = document.createElement('blockquote');
    neu.className = karte.className;
    neu.appendChild(el('p', 'Bewertung der Woche', 'stimme__neu'));
    neu.appendChild(el('p', '„' + w.text + '“'));
    var fuss = document.createElement('footer');
    if (w.autorLink) {
      var a = el('a', w.name);
      a.href = w.autorLink; a.target = '_blank'; a.rel = 'nofollow noopener';
      fuss.appendChild(a);
    } else {
      fuss.appendChild(document.createTextNode(w.name));
    }
    if (w.monat) fuss.appendChild(document.createTextNode(', ' + w.monat));
    if (w.link) {
      fuss.appendChild(document.createTextNode(' · '));
      var l = el('a');
      l.appendChild(satz(['auf ', maps(), ' ansehen']));
      l.href = w.link; l.target = '_blank'; l.rel = 'nofollow noopener';
      fuss.appendChild(l);
    }
    neu.appendChild(fuss);
    karte.parentNode.replaceChild(neu, karte);
  }

  var ziel = document.querySelector('[data-google="bewertungen"]');
  if (!ziel || !window.fetch) return;
  function lade() {
    fetch('/api/google', { headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d && d.ok) bewertungen(d.bewertungen); })
      .catch(function () { /* fester Text bleibt */ });
  }
  if (!('IntersectionObserver' in window)) { lade(); return; }
  var b = new IntersectionObserver(function (e) {
    if (!e.some(function (x) { return x.isIntersecting; })) return;
    b.disconnect();
    lade();
  }, { rootMargin: '400px 0px' });
  b.observe(ziel);
})();
