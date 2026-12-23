/* ============================================================
   THE RISE, WITHOUT SCROLL TIMELINES
   Where CSS has no animation-timeline (Firefox, Safari before 26) the
   channel entrances are fenced out and the page never moves. This is the
   same motion from an IntersectionObserver: each piece is marked, and lifts
   once, as it enters. It owns nothing else and touches nothing else.
   The order matters: elements are only hidden (html.no-sda, see rise.css)
   after every one of them is being watched, and a watchdog lights anything
   the observer has not reached, so no reader is ever left with a blank.
   ============================================================ */
(function () {
  'use strict';
  var root = document.documentElement;
  if (window.CSS && CSS.supports && CSS.supports('animation-timeline: view()')) return; /* the stylesheet does it */
  if (!('IntersectionObserver' in window) || !document.querySelectorAll) return;
  if (root.classList.contains('rm')) return;
  try { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) {}

  /* the house stylesheet's own lists (02-style-b.html, "Channel entrance
     choreography" and the footer's), kept in step with them by hand */
  var SEL = '.channel > .ch-tab, .channel > .section-title, .channel > .section-kicker, ' +
    '.channel .fleet-wrap, .channel .fleet-log, .channel .contact-wrap, .channel .tt-set, ' +
    '.channel .operator-grid > *, .channel .work-run, .ethos-item, .monitor, ' +
    '.footer .foot-cta, .footer a.flip, .footer .signoff, .footer .legal';
  var els = [].slice.call(document.querySelectorAll(SEL));
  if (!els.length) return;

  function light(el) { el.classList.add('in'); }
  var io = new IntersectionObserver(function (list) {
    list.forEach(function (e) {
      if (e.isIntersecting) { light(e.target); io.unobserve(e.target); }
    });
  }, { rootMargin: '0px 0px -8% 0px' });

  els.forEach(function (el) {
    el.classList.add('rz');
    /* the operator's two-shot converges from its two sides, as in the stylesheet */
    var grid = el.parentNode && el.parentNode.classList && el.parentNode.classList.contains('operator-grid');
    if (grid) el.setAttribute('data-rz', el.classList.contains('dossier') ? 'r' : 'l');
    /* the card grids cascade */
    if (el.classList.contains('ethos-item') || el.classList.contains('monitor')) {
      var i = [].indexOf.call(el.parentNode.children, el);
      el.style.setProperty('--rz', String(i % 3));
    }
    /* anything already on screen at load is simply there */
    var r = el.getBoundingClientRect();
    if (r.top < innerHeight && r.bottom > 0) light(el);
    io.observe(el);
  });
  root.classList.add('no-sda');

  /* A jump (a nav key, a hash, the End key) can land past pieces the
     observer has not reported yet: anything above the fold line is lit. */
  var t = 0;
  function sweep() {
    t = 0;
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (!el.classList.contains('in') && el.getBoundingClientRect().top < innerHeight * .92) light(el);
    }
  }
  addEventListener('scroll', function () { if (!t) t = setTimeout(sweep, 180); }, { passive: true });
  addEventListener('pageshow', sweep);
})();
