/* =========================================================
   PostHog für die Ads-Landingpages (/ga/kart/, /ga/gutscheine/), EU-Projekt »Plaseo« (364540)

   Seit 03.12.2026 (Ben: »PostHog alles zählen lassen«) ohne Einwilligung: keine Cookies, kein localStorage,
   keine Personenprofile, keine Geodaten, IP wird im Projekt verworfen (anonymize_ips). Die Besuchs-ID lebt nur
   im Speicher dieser Seite und ist beim nächsten Aufruf eine neue. Das Banner fragt nur noch nach dem Google-Tag.
   Keine Formulareingaben, keine Texte außer Knopf- und FAQ-Beschriftungen.

   Ereignisse
     bk_landing_view      Aufruf (mit utm_term = Suchbegriff aus der Anzeige)
     bk_section_view      Abschnitt zu sehen (abschnitt, nr, sekunden seit Aufruf), je Abschnitt einmal
     bk_faq_open          FAQ-Frage aufgeklappt (frage, nr)
     bk_price_tab         Preistabelle umgeschaltet (tab)
     bk_calculator_used   Preisrechner zum ersten Mal bedient
     bk_booking_click     Klick »Jetzt buchen« (cta, calculator_used + Rechnerwerte)
     bk_gift_shop_click   Klick zum Gutscheinshop (dto.)
     bk_call_click / bk_inquiry_click / bk_route_click / bk_mail_click
     bk_click             jeder Klick, für die Heatmap (ziel, abschnitt, x_pct, y_pct, klickbar)
     bk_rage_click        drei Klicks in einer Sekunde auf dieselbe Stelle
     bk_page_leave        Seite verborgen/verlassen: aktive_sekunden, scroll_max, abschnitte, faq, Rechnerwerte,
                          gebucht, Ladezeit (lcp_ms, cls). Kann je Besuch mehrfach kommen (Tab-Wechsel):
                          in Auswertungen je distinct_id den Höchstwert nehmen.
   ========================================================= */
(function () {
  'use strict';
  const projectToken = 'phc_yqTFHTEuhVjbJSFLvkw8cLeKj27bZqnyg9H8FyAbxrZU';
  const ingestionHost = 'https://eu.i.posthog.com';
  if (!projectToken || !ingestionHost) return;

  const page = document.currentScript.dataset.page;
  const params = new URLSearchParams(location.search);
  const isKart = page === 'kart';
  const variants = isKart
    ? ['jga', 'geburtstag', 'firma', 'weihnachtsfeier', 'gaming', 'freunde']
    : ['kart', 'gamer', 'erlebnis', 'lastminute'];
  const variant = params.get(isKart ? 'anlass' : 'gruppe');
  const context = {
    landing_page: page,
    variant: variants.includes(variant) ? variant : (isKart ? 'standard' : 'kart'),
    $geoip_disable: true,
    $process_person_profile: false
  };
  /* Trennung Ads/SEO (seit 30.11.2026): bereich = welche Seite (hier immer ads), kanal = woher, aus /js/kanal.js */
  const messung = window.BK_MESSUNG || {};
  context.bereich = 'ads';
  context.seite = messung.seite || location.pathname;
  context.kanal = messung.kanal || 'unbekannt';
  for (const name of ['utm_campaign', 'utm_source', 'utm_medium', 'utm_content', 'utm_term']) {
    const value = params.get(name);
    if (value && /^[\p{L}\p{N} _.+-]{1,120}$/u.test(value)) context[name] = value.replace(/\+/g, ' ');
  }
  context.viewport = matchMedia('(max-width: 767px)').matches ? 'schmal' : 'breit';

  const visitId = crypto.randomUUID();
  const start = performance.now();
  function capture(event, properties) {
    const body = JSON.stringify({
      api_key: projectToken, distinct_id: visitId, event,
      timestamp: new Date().toISOString(),
      properties: Object.assign({}, context, properties)
    });
    fetch(ingestionHost + '/i/v0/e/', {
      method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'application/json' }, body, keepalive: true
    }).catch(function () { /* Tracking darf die Navigation nicht unterbrechen. */ });
  }
  function sekunden() { return Math.round((performance.now() - start) / 1000); }
  function kurz(text, n) { return (text || '').replace(/\s+/g, ' ').trim().slice(0, n || 60); }

  capture('bk_landing_view');

  /* ---------- Abschnitte: wie weit kommen Besucher, wo hören sie auf ---------- */
  const sections = Array.from(document.querySelectorAll('section')).filter(function (s) { return !s.hidden; });
  function abschnittName(s) {
    if (!s) return '';
    const id = s.id || s.getAttribute('aria-labelledby') || '';
    return id.replace(/-title$/, '') || ('abschnitt-' + (sections.indexOf(s) + 1));
  }
  const gesehen = [];
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (!en.isIntersecting) return;
        const name = abschnittName(en.target);
        io.unobserve(en.target);
        if (gesehen.includes(name)) return;
        gesehen.push(name);
        capture('bk_section_view', { abschnitt: name, nr: sections.indexOf(en.target) + 1, sekunden: sekunden() });
      });
    }, { threshold: 0, rootMargin: '0px 0px -45% 0px' }); /* zählt, wenn der Abschnitt die obere Bildschirmhälfte erreicht */
    sections.forEach(function (s) { io.observe(s); });
  }
  let scrollMax = 0;
  function scrollAnteil() {
    const hoehe = document.documentElement.scrollHeight - innerHeight;
    return hoehe > 0 ? Math.min(100, Math.round(scrollY / hoehe * 100)) : 100;
  }
  addEventListener('scroll', function () { scrollMax = Math.max(scrollMax, scrollAnteil()); }, { passive: true });

  /* ---------- Aktive Zeit (nur solange der Tab sichtbar ist) ---------- */
  let aktivMs = 0, sichtbarSeit = document.visibilityState === 'visible' ? performance.now() : null;

  /* ---------- Preisrechner ---------- */
  let calculatorUsed = false;
  function zahl(sel) {
    const el = document.querySelector(sel);
    if (!el) return null;
    const m = ((el.firstChild && el.firstChild.textContent) || el.textContent || '').match(/\d+/);
    return m ? Number(m[0]) : null;
  }
  function rechner() {
    const spiele = document.querySelector('#games [aria-checked="true"]');
    const total = document.querySelector('#c-total');
    const euro = total ? Number(((total.textContent.match(/[\d.]+/) || [''])[0]).replace('.', '')) : null;
    const a = zahl('#a-out'), k = zahl('#k-out');
    return {
      calculator_used: calculatorUsed,
      erwachsene: a, kinder: k, personen: (a || 0) + (k || 0),
      spiele: spiele ? Number(spiele.dataset.games) : null,
      preis_eur: euro || null
    };
  }

  /* ---------- FAQ und Preistabelle ---------- */
  const faqs = Array.from(document.querySelectorAll('details'));
  const faqOffen = [];
  document.addEventListener('toggle', function (e) {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.open) return;
    const summary = d.querySelector('summary');
    const frage = kurz(summary && summary.textContent, 80);
    if (!faqOffen.includes(frage)) faqOffen.push(frage);
    capture('bk_faq_open', { frage, nr: faqs.indexOf(d) + 1, sekunden: sekunden() });
  }, true);

  /* ---------- Klicks: Ziele, Heatmap, Frust-Klicks ---------- */
  let gebucht = false, letzteKlicks = [];
  document.addEventListener('click', function (e) {
    if (!e.isTrusted || !(e.target instanceof Element)) return;
    const t = e.target;
    const abschnitt = abschnittName(t.closest('section')) || (t.closest('header') ? 'kopf' : t.closest('footer') ? 'fuss' : '');

    if (!calculatorUsed && t.closest('#a-plus, #a-minus, #k-plus, #k-minus, #games button')) {
      calculatorUsed = true;
      capture('bk_calculator_used', { abschnitt });
    }
    const tab = t.closest('[role="tab"]');
    if (tab) capture('bk_price_tab', { tab: kurz(tab.textContent, 30) });

    const a = t.closest('a[href]');
    const href = a ? a.getAttribute('href') || '' : '';
    let ziel = null;
    if (a && a.classList.contains('js-book')) ziel = 'bk_booking_click';
    else if (a && /battlekart\.com.*\/giftcards/.test(href)) ziel = 'bk_gift_shop_click';
    else if (href.indexOf('tel:') === 0) ziel = 'bk_call_click';
    else if (href.indexOf('mailto:') === 0) ziel = 'bk_mail_click';
    else if (href.indexOf('formulier-b2b') > -1) ziel = 'bk_inquiry_click';
    else if (/google\.[a-z.]+\/maps|maps\.app\.goo\.gl/.test(href)) ziel = 'bk_route_click';
    if (ziel) {
      if (ziel === 'bk_booking_click' || ziel === 'bk_gift_shop_click') gebucht = true;
      capture(ziel, Object.assign({ cta: a.dataset.cta || '', abschnitt, sekunden: sekunden() }, rechner()));
    }

    /* Heatmap: Position relativ zur Seite, damit Handy und Desktop getrennt auswertbar sind */
    const klickbar = t.closest('a, button, summary, [role="tab"], [role="radio"], input, label, output');
    const doc = document.documentElement;
    const klasse = typeof t.className === 'string' && t.className ? '.' + t.className.split(' ')[0] : '';
    capture('bk_click', {
      ziel: klickbar ? (klickbar.dataset.cta || klickbar.id || kurz(klickbar.textContent, 40) || klickbar.tagName.toLowerCase())
                     : t.tagName.toLowerCase() + klasse,
      klickbar: !!klickbar,
      abschnitt,
      x_pct: Math.round(e.pageX / doc.scrollWidth * 1000) / 10,
      y_pct: Math.round(e.pageY / doc.scrollHeight * 1000) / 10,
      y_px: Math.round(e.pageY)
    });

    /* Frust-Klick: drei Klicks in einer Sekunde im Umkreis von 30 px */
    const jetzt = performance.now();
    letzteKlicks = letzteKlicks.filter(function (k) {
      return jetzt - k.t < 1000 && Math.abs(k.x - e.clientX) < 30 && Math.abs(k.y - e.clientY) < 30;
    });
    letzteKlicks.push({ t: jetzt, x: e.clientX, y: e.clientY });
    if (letzteKlicks.length === 3) {
      capture('bk_rage_click', { abschnitt, klickbar: !!klickbar, ziel: klickbar ? kurz(klickbar.textContent, 40) : t.tagName.toLowerCase() + klasse });
    }
  });

  /* ---------- Ladezeit (Core Web Vitals) ---------- */
  let lcp = null, cls = 0;
  try {
    new PerformanceObserver(function (l) { const en = l.getEntries(); if (en.length) lcp = Math.round(en[en.length - 1].startTime); })
      .observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver(function (l) { l.getEntries().forEach(function (en) { if (!en.hadRecentInput) cls += en.value; }); })
      .observe({ type: 'layout-shift', buffered: true });
  } catch (err) { /* Safari kennt LCP nicht, dann bleibt der Wert leer */ }

  /* ---------- Verlassen ---------- */
  let leaveNr = 0;
  function verlassen() {
    if (sichtbarSeit !== null) { aktivMs += performance.now() - sichtbarSeit; sichtbarSeit = null; }
    leaveNr += 1;
    const nav = performance.getEntriesByType('navigation')[0];
    capture('bk_page_leave', Object.assign({
      aktive_sekunden: Math.round(aktivMs / 1000),
      gesamt_sekunden: sekunden(),
      scroll_max: Math.max(scrollMax, scrollAnteil()),
      abschnitte_gesehen: gesehen.length,
      letzter_abschnitt: gesehen[gesehen.length - 1] || '',
      faq_offen: faqOffen.length,
      faq_fragen: faqOffen.join(' | ').slice(0, 400),
      gebucht,
      verlassen_nr: leaveNr,
      lcp_ms: lcp,
      cls: Math.round(cls * 1000) / 1000,
      ladezeit_ms: nav ? Math.round(nav.loadEventEnd || nav.domContentLoadedEventEnd) : null
    }, rechner()));
  }
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') verlassen();
    else sichtbarSeit = performance.now();
  });
})();
