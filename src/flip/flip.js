/* ============================================================
   THE FLIP. Side A and Side B are two documents and one tape. The leaving
   page pulls its picture back into the window of a cassette, lifts it out of
   the deck and turns it over; the arriving page paints the same cassette on
   its first frame, seats it, and lets its own picture swell out of the window.

   How two pages share one movement: the whole thing is a function of ONE
   clock, and the documents change only while nothing moves. The leaving page
   plays the whole turn, other side up and seated in the deck; the arriving
   page paints that same resting picture and opens it. However long the hop
   takes, it is a held picture and never a jump. The other side is fetched
   while the tape turns, so the turn is not time added to the wait.

   Not a cross-document View Transition: that freezes the old picture while the
   new page loads (mid-turn, the worst moment), and one browser in three does
   not have it. This is WAAPI on transform and opacity, so it runs on the
   compositor and stays smooth while the new side parses and compiles shaders.
   ============================================================ */
(function () {
  'use strict';
  var KEY = 'aci_flip', TTL = 15000;
  var COVER = 0.66;  /* page fully hidden */
  var REST = 1.52;   /* seated in the deck, other side up: the documents change here, and it is safe to wait */
  var SWELL = 0.68;  /* then the new picture opens */
  /* The first turn of a session plays at full length. After that they know
     the trick, and the same choreography runs RATE times faster (2.2 s
     becomes about 1.3): it is the one shared clock that speeds up, so both
     pages, the hop between them and the sounds all keep their places. */
  var RATE = 1.7, rate = 1;
  var root = document.documentElement;
  /* This runs before <body>, so which side we are comes from the canonical link */
  var canon = document.querySelector('link[rel=canonical]');
  var HERE = canon && /\/drive\/$/.test(canon.href) ? 'B' : 'A', THERE = HERE === 'A' ? 'B' : 'A';
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } },
    set: function (k, v) { try { sessionStorage.setItem(k, v); return sessionStorage.getItem(k) === v; } catch (e) { return false; } },
    del: function (k) { try { sessionStorage.removeItem(k); } catch (e) {} } };
  function still() {
    var p = ss.get('aci_fx');
    if (p === '0' || p === '1') return p === '0';
    try { return root.classList.contains('rm') || matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; }
  }
  var able = false, basic = !!root.animate;
  try { able = basic && CSS.supports('translate', '1px') && CSS.supports('clip-path', 'polygon(evenodd, 0 0, 1px 0, 1px 1px)'); } catch (e) {}

  /* ---------- the print ---------- */
  /* Lettering is outlines, not fonts: the page faces are inlined further down
     the document, and a label that re-sets itself in another typeface on the
     second frame gives the whole trick away. */
  var TXT = {
    aci: [103, 'M38 0l-6 0l0-9l-23 0l0 9l-6 0l0-18q0-3 1-7q2-3 4-5q2-2 6-4q3-1 7-1l14 0q0 0 1 0q1 0 1 1q1 0 1 1q0 1 0 1zm-29-15l23 0l0-14l-11 0q-1 0-2 0q-1 1-2 1q-1 0-2 1q-2 1-3 2q-1 1-2 3q-1 2-1 4zm73 15l-23 0q-1 0-2 0q-1 0-2-1q-1 0-2-1q-1-1-2-2q0-1-1-2q0-1 0-3l0-17q0-1 0-2q0-1 1-2q0-1 1-2q1-1 2-1q1-1 2-2q1 0 3 0l23 0l0 6l-23 0q-1 0-2 1q-1 1-1 2l0 17q0 1 1 2q1 1 2 1l23 0zm17 0l-6 0l0-35l6 0z'],
    A: [125, 'M114 0l-19 0l0-26l-67 0l0 26l-19 0l0-53q0-11 4-21q4-9 11-16q7-7 17-11q9-4 21-4l43 0q1 0 3 1q2 0 3 2q2 1 2 3q1 2 1 4zm-86-45l67 0l0-41l-33 0q-1 0-4 0q-3 1-7 2q-3 1-7 3q-5 2-8 6q-3 3-6 9q-2 6-2 13z'],
    B: [121, 'M116-23q0 3-1 7q-2 5-4 8q-3 3-7 6q-5 2-11 2l-72 0q-3 0-4-1q-2 0-3-2q-2-1-2-3q-1-2-1-4l0-85q0-2 1-4q0-2 2-3q1-2 3-2q1-1 4-1l63 0q4 0 8 1q4 1 7 4q4 3 6 7q2 5 2 11l0 4q0 5-1 11q-2 5-6 11q3 2 6 4q3 3 5 7q2 3 4 8q1 5 1 10zm-19-4q0-3-1-6q-2-3-4-6q-2-2-5-3q-3-1-7-1l-42 0l0-19l34 0q4 0 7-1q3-1 5-4q2-2 3-5q1-3 1-6l0-4q0-4-4-4l-54 0l0 67l63 0q0 0 1 0q1 0 1-1q1 0 1-1q1-1 1-2z'],
    side: [102, 'M25-7q0 1 0 2q0 1-1 2q0 1-1 1q-1 1-2 1q0 1-1 1q-1 0-2 0l-16 0l0-4l16 0q2 0 2-1q1-1 1-2q0-1 0-1q0-1-1-1q0 0 0-1q-1 0-2 0l-9 0q-2 0-3 0q-1 0-2-1q-1-1-2-2q0-2 0-4q0-2 0-3q1-1 2-2q1-1 2-1q1-1 3-1l14 0l0 5l-14 0q-2 0-2 0q-1 1-1 2q0 1 1 2q0 1 2 1l9 0l0 0q1 0 2 0q1 0 2 1q0 0 1 1q1 0 1 1q1 1 1 2q0 1 0 2zm12 7l-4 0l0-24l4 0zm33-10q0 2-1 4q0 2-2 3q-1 2-3 2q-2 1-4 1l-11 0q-1 0-1 0q-1 0-1-1q0 0-1 0q0-1 0-1l0-20q0 0 0 0q1-1 1-1q0 0 1-1q0 0 1 0l11 0q2 0 4 1q2 1 3 2q2 1 2 3q1 2 1 4zm-4-4q0-1-1-2q0-1-1-2q-1-1-2-1q-1 0-2 0l-9 0l0 15l9 0q1 0 2-1q1 0 2-1q1-1 1-2q1-1 1-2zm32 4l-14 0l0-4l14 0zm2 10l-16 0q-1 0-2 0q-1-1-2-1q-1-1-1-2q-1-1-1-3l0-16q0 0 0 0q1-1 1-1q0 0 1-1q0 0 0 0l20 0l0 5l-17 0l0 13q0 1 0 1q0 1 1 1l16 0z'],
    tA: [583, 'M81-19l0 2q0 1-1 3q-3 4-11 10q-7 6-11 6q-3 0-5-2q-2-2-2-5q0-3 6-14q10-16 26-37q-3 3-17 18q-32 32-37 37q-1 0-2 0q-2 0-4-1q-2-1-2-3l0 0q1-2 10-21q10-19 16-30q-9 11-19 24q-19 24-27 42q-1 1-2 1q-1 0-3 0q-5-2-5-5q0-1 8-13q7-11 17-24q10-14 20-26q15-17 19-17q1 0 1 0q1 1 1 1q0 0 0 0q1-1 3-1q2 0 4 1q2 0 2 1q0 1-5 10q-17 30-23 41q5-6 16-18q10-11 21-22q15-14 18-14q1 0 3 0q3 1 6 1q1 0 2 1q0 0 0 1q0 0 0 1q-17 22-28 39q-11 16-14 22q5-1 16-13q0 0 1 0q0-1 0-1q1-1 1 2q1 1 1 1q0 1 0 1q0 1 0 1zm41-20q4 0 4 3q0 1-1 2q0 1-2 5q-3 3-5 9q-3 6-4 10q0 1 0 1q0 3 2 3q1 0 3-1q3-2 4-3q2-2 3-4q2-1 2-2q0 0 1 0q1 0 1 2q0 1 0 3q0 1 0 2q-1 3-6 7q-5 4-9 4q-5 0-6-3q-2-2-2-5q0-3 1-6q-5 6-10 10q-5 4-9 4q-3 0-6-3q-2-2-2-7q0-4 2-9q2-5 5-8q3-4 7-7q9-7 16-7q3 0 4 1q2 1 3 2q1-2 2-2q1-1 2-1zm-7 6q-8 0-17 10q-4 3-7 8q-2 5-2 7q0 1 1 1q1 0 8-5q6-6 8-9q3-2 9-12zm16 23l0 1q0 1 1 2q1 1 2 1q6 0 11-2q5-2 5-4q0-1-2-1q-2-1-6-2q-4-1-6-1q-2-1-3-1q-1-1-2-2q-2-1-2-5q0-3 2-6q3-3 6-6q4-2 8-4q9-3 15-3q5 0 7 2q0 1 0 2l0 0q0 3-1 5q-1 1-4 2q-2 2-4 2q-1 0-2-1q0 0 0 0q0-1-1-1q0 0 0 0q0-1 0-2q1 0 1-1q-3 0-7 2q-4 1-6 3q-3 1-5 3q-1 2-1 2q0 1 2 1q11 3 14 4q3 2 4 3q2 2 2 4q0 3-3 6q-2 3-6 5q-8 4-15 4q-6 0-8-2q-2-2-2-4q0-3 1-5q1-2 3-2q2 0 2 1zm68-55l2 0q1 0 1 1q0 0 0 0q0 1-1 3q-1 1-2 4q-2 2-2 2q4 0 6 0q1 0 2 0q1 0 1 1q1 1 2 2q1 0 1 1q0 2-2 2q-1 1-3 1q-11 1-13 1q-4 7-11 20q-7 13-8 17q0 1 0 2q0 2 2 2q2 0 5-1q2-2 4-4q6-5 6-5q2 0 2 5q0 2-3 4q-5 4-8 7q-4 2-7 2q-1 0-2 0q-4-1-6-3q-2-2-2-6q1-4 3-9q2-6 5-12q6-10 11-18l-2 0q-6 1-7 1l0 0q-1 0-3-1q-1 0-1-1q0-1 1-2q0-1 0-1q1-1 3-3q2-1 4-1q1 0 2 0q1 0 2 0q2 0 2 0l5-1q4-6 6-8q1-2 2-2q0 0 1 0zm22 27q0 3-2 6q-3 2-7 2q-1 0-1 0q0-1 0-1q0-1 0-2q-2 0-4 2q-2 1-6 3q-3 3-3 4q0 1 1 1q1 0 4-1q2-1 3-1q1 0 2 0q0 0 1 2q1 1 1 1q0 1-1 2q-2 1-3 2q-2 1-3 1q-10 6-10 8q0 4 6 4q5 0 9-3q4-2 7-4q3-3 3-3q1-1 2-1q1 0 1 3q0 3 0 4q-1 1-2 2q-11 9-21 9q-5 0-8-1q-6-3-6-8q0-7 10-11q-2-1-3-2q0-2 0-5q0-2 3-6q2-3 6-5q9-5 16-5q2 0 4 1q1 1 1 2zm15 10q12-13 20-13q3 0 4 1q1 1 1 3q0 2-3 7q-2 4-5 8q-1 1-3 1q-1 0-2-1q-1-1-1-3q0-3 4-8l0 0q-2 1-9 7q-6 6-11 12q-5 5-10 12q-2 2-3 2q-1 0-3-1q-1 0-2-1q0 0 0-1q0 0 0-1q1-1 2-3q1-2 3-5q2-4 7-12q5-8 5-10q2-3 4-4q2-3 7-3q2 0 2 1q0 3-5 9zm65 12l0 1q0 0 0 0q1 1 1 1q0 0 1-1q7-10 12-17q5-8 7-12q3-3 4-5q4-6 7-10q-13 3-21 3q-8 0-11-1q-4-1-5-2q-1-1-1-3q0-1 0-2q0-3 3-4q3-2 5-2q2 0 2 1q0 0-1 1q-1 1-1 1q0 2 12 2q12 0 27-3q9-7 15-7q4 0 6 2q1 2 1 3q0 1-2 3q-2 1-4 2q-6 2-12 3q-3 4-9 12q-5 8-7 10q-2 3-6 10q-4 7-8 12q-3 5-6 10q-8 10-13 10q-3 0-4-1q-2-1-2-4q0-3 3-7q3-4 5-6q1-1 2-1q0 0 0 1zm74-23q4 0 4 3q0 1-1 2q0 1-3 5q-2 3-4 9q-3 6-4 10q0 1 0 1q0 3 2 3q1 0 3-1q2-2 4-3q2-2 3-4q2-1 2-2q0 0 1 0q1 0 1 2q0 1 0 3q0 1 0 2q-2 3-7 7q-5 4-9 4q-4 0-6-3q-2-2-2-5q0-3 1-6q-4 6-9 10q-6 4-9 4q-4 0-6-3q-3-2-3-7q0-4 2-9q3-5 6-8q3-4 7-7q9-7 16-7q3 0 4 1q2 1 2 2q2-2 3-2q0-1 2-1zm-7 6q-8 0-18 10q-3 3-6 8q-3 5-3 7q0 1 1 1q2 0 8-5q7-6 9-9q2-2 9-12zm39-21l1 0q1 0 1 1q1 2 1 2q0 0-2 2l-14 22q8-8 16-11q3-2 5-2q2 0 4 2q1 1 1 4q0 2-1 6q-1 3-3 7q-3 4-6 8q-3 4-7 7q-3 4-7 6q-5 2-8 2q-6 0-6-6q-6 9-14 21q-8 13-8 14q-1 0-1 0q0 0-1 0q-1-1-2-2q-1-1-1-3q0-2 1-4q7-11 27-43q19-31 21-32q1-1 2-1zm4 23q0-1-1-1q-2 0-11 9q-9 8-14 15q1 2 4 2q2 0 6-3q4-3 8-7q3-4 6-8q2-4 2-7zm43-7q0 3-2 6q-3 2-7 2q-1 0-1 0q0-1 0-1q0-1 0-2q-2 0-4 2q-3 1-6 3q-3 3-3 4q0 1 1 1q1 0 4-1q2-1 3-1q1 0 2 0q0 0 1 2q1 1 1 1q0 1-2 2q-1 1-3 2q-1 1-2 1q-11 6-11 8q0 4 7 4q5 0 9-3q4-2 7-4q3-3 3-3q1-1 2-1q1 0 1 3q0 3 0 4q-1 1-3 2q-10 9-20 9q-5 0-8-1q-6-3-6-8q0-7 10-11q-2-1-3-2q0-2 0-5q0-2 2-6q3-3 7-5q9-5 16-5q2 0 4 1q1 1 1 2zm73-17q0 1 0 5q-1 3-4 8q0 0 0 1q0 1 0 2q0 2-2 6q-2 3-5 8q-3 5-7 9q-4 5-9 9q-4 4-9 6q-5 2-8 2q-4 0-7-2q-2-2-2-7q0-4 2-10q2-6 6-12q4-6 9-12q5-6 10-11q6-4 11-7q5-3 8-3q4 0 5 3q2 2 2 5zm-44 43q0 5 3 5q3 0 7-4q8-6 18-19q-3 2-5 2q-1 0-2-1q-1-2-1-4q0-2 1-2q7-3 11-8q4-5 4-10q-1-2-3-2q-2 0-7 5q-5 4-10 11q-6 6-10 13q-4 7-6 13q0 0 0 1zm89-43q0 1-1 5q0 3-4 8q0 0 0 1q1 1 0 2q0 2-2 6q-2 3-5 8q-3 5-7 9q-4 5-8 9q-4 4-9 6q-5 2-9 2q-4 0-6-2q-3-2-3-7q0-4 2-10q3-6 6-12q4-6 9-12q6-6 11-11q5-4 10-7q5-3 9-3q3 0 5 3q2 2 2 5zm-45 43q1 5 3 5q3 0 8-4q7-6 17-19q-3 2-4 2q-2 0-3-1q-1-2-1-4q0-2 2-2q6-3 10-8q4-5 4-10q0-2-2-2q-3 0-8 5q-5 4-10 11q-5 6-10 13q-4 7-5 13q-1 0-1 1zm57-18q-16 26-17 30q0 0-2 1q-1 0-2 0q0 0 0 0q-2-2-2-3q-1-1-1-1q-1 0-1 0q0-2 11-19q10-18 16-26q-1 1-3 2q-1 1-2 1q0 0 0 0q0-1-1-1q0-1 0-1q0-1 0-1q0-1 0-2q0 0 4-4q3-3 7-6q4-3 6-3q1 0 3 2q1 2 1 3q0 1-7 11q-7 11-10 17z'],
    tB: [459, 'M53-78l4-1q2 0 3 1q1 1 1 1q0 1 0 2q-1 1-5 21q-4 21-6 30q9-12 22-31q12-18 14-24q1-2 2-3q1-1 2-1q1-1 2-1q2 0 4 1q3 1 3 3q0 3-10 18q-9 16-22 33q-12 17-20 27q-2 2-4 2q-2 0-4-1q-3 0-3-2q0-6 11-58q-9 12-22 32q-13 22-15 27q-1 3-2 4q-1 0-2 0l-5 1q-1 0-2-1q-1-1-1-1q0-3 6-14q6-10 14-23q8-13 17-25q9-12 14-16q1-1 2-1zm58 18q0 3-2 6q-3 3-6 3q-4 0-4-3q0-3 3-6q3-3 6-3q2 0 3 1q0 0 0 2zm-8 48q0 1-1 2q-2 6-8 9q-6 3-10 3q-5 0-8-3q-3-3-3-6q0-3 3-8q3-6 6-11q3-5 3-5q0-1-1-2q-1-1-1-2q0 0 2-3q2-2 6-4q3-3 5-3q1 0 3 2q1 1 1 3q0 1-13 23q0 1-1 2q-1 1-1 2q0 0-1 1q-1 2-1 4q0 2 2 2q3 0 6-2q2-2 4-4q5-5 6-5q2 0 2 5zm37-30q2-2 5-2q1 0 2 0q1 0 2 0q0 0 0 1q1 1 1 1q0 0 0 1q0 0 0 0q-1 1-1 1q0 0-1 0q-12 18-24 40q13-12 23-17q1 0 1 0q1 0 1 1q1 1 1 3q0 2-1 3q0 0-2 2q-2 1-6 4q-4 2-8 5q-10 7-16 14q-8 10-12 16q-1 3-4 3q-6 0-6-6q0-6 6-12q4-5 8-8q3-3 4-3q4-6 11-18q-6 7-12 10q-5 4-8 4q-9 0-9-7q0-6 3-12q3-6 8-10q4-5 10-8q5-4 10-6q5-2 9-2q3 0 5 2zm-4 4q-6 2-12 5q-5 3-9 7q-3 3-6 7q-5 7-5 11q0 1 1 1q0 0 2-1q1-1 4-4q3-2 7-5q8-8 18-21zm58 22q0 2 0 4q0 1-1 2q0 1-2 3q-2 2-4 4q-6 5-12 5q-9 0-9-8q0-7 12-28q0 0 0-1q-4 3-16 16q-12 14-16 19q0 0-1 1q-2 1-2 1q-1 0-2-1q-1 0-1 0q-1 0-1-1q0 0 2-5q2-4 5-11q9-19 26-49q6-10 10-15q2-3 8-3q1 0 1 1q0 1 0 2q0 0 0 1l-6 9q-17 27-26 45q8-10 16-16q5-3 8-3q2 0 4 0q2 1 2 4q0 1-3 8q-11 21-11 24q0 2 2 2q3 0 9-5q4-5 5-6q1 0 1 0q1 0 2 1zm33-54l2 0q1 0 1 1q1 0 1 1q0 0-2 2q-1 2-2 4q-2 3-2 3q4 0 6 0q2 0 3 0q0 0 1 1q1 1 2 2q0 0 0 2q0 1-1 2q-2 0-3 0q-13 2-14 2q-5 7-12 21q-8 14-9 18q0 2 0 3q0 2 2 2q2 0 5-2q3-2 5-4q6-5 7-5q1 0 1 5q0 2-2 5q-6 4-10 7q-3 2-7 2q-1 0-2 0q-4-1-6-3q-2-3-2-7q0-4 2-10q3-5 6-12q6-10 12-20l-2 1q-6 0-7 0l-1 0q-2 0-3 0q-1-1-1-2q0-1 0-2q1-1 1-1q1-1 3-3q3-1 4-1q1 0 2 0q1-1 3-1q1 0 2 0l5 0q5-7 6-9q2-2 2-2q1 0 1 0zm33 16l-1 0l-1 0q-1 0-3-1q-1-1-1-4q0-3 3-6q3-4 8-7q5-3 13-5q8-1 17-1q17 0 27 6q10 7 10 18q0 7-3 14q-3 7-8 13q-6 6-13 11q-6 5-14 8q-16 8-31 8q-8 0-10-1q0-1-1-1q-1-1-1-1q-1-1-1-3q0-2 0-4q2-6 15-26q13-19 22-31q0-1 6-1q2 0 3 0q1 0 1 1q0 1-3 5q-3 4-18 28q-15 24-15 24q0 1 4 1q5 0 12-2q7-2 14-6q6-3 12-7q5-5 9-9q9-10 9-18q0-8-7-14q-7-5-20-5q-8 0-15 3q-8 3-11 5q-2 2-2 3q0 0 0 0l3 0q0 0 0 0q0 0-1 1q-1 0-1 1q-1 1-3 2q-2 1-4 1zm83 24q12-14 21-14q3 0 4 1q2 1 2 3q0 2-3 7q-3 5-6 9q-1 2-3 2q-2 0-3-2q-1-1-1-3q0-3 4-8l0 0q-2 0-9 7q-7 7-12 12q-5 6-11 14q-1 2-3 2q-1 0-3-1q-2 0-2-1q0 0 0-1q0-1 0-2q0-1 2-2q1-2 3-6q3-5 8-13q5-8 6-10q2-4 3-5q2-4 8-4q2 0 2 2q0 3-5 10zm56-30q0 3-3 6q-2 3-6 3q-3 0-3-3q0-3 3-6q3-3 6-3q2 0 2 1q1 0 1 2zm-9 48q0 1 0 2q-3 6-8 9q-6 3-11 3q-4 0-7-3q-3-3-3-6q0-3 3-8q3-6 6-11q3-5 3-5q0-1-1-2q-1-1-1-2q0 0 2-3q2-2 5-4q4-3 5-3q2 0 4 2q1 1 1 3q0 1-13 23q0 1-1 2q-1 1-1 2q-1 0-1 1q-1 2-1 4q0 2 2 2q3 0 6-2q2-2 4-4q5-5 6-5q1 0 1 5zm42-30q0 4-4 11q-4 7-11 15q-7 7-14 12q-7 6-11 6q-3 0-5-2q-1-1-1-5q0-4 3-11q3-8 7-13q-3 2-4 2q-1 0-2-2q0-1 0-2q0-1 0-1q11-12 15-12q2 0 3 1q1 1 1 3q0 1-3 9q-4 7-8 14q-3 8-3 10q0 0 0 0q1 0 8-6q6-5 10-10q4-5 6-10q3-5 3-6q0-2 0-3q-1-1-1-2q0-1 2-3q1-1 4-1q5 0 5 6zm33 1q0 4-3 6q-3 3-7 3q-1 0-1 0q-1-1-1-2q0-1 0-2q-1 1-4 2q-2 2-6 4q-3 3-3 4q0 1 1 1q1 0 4-1q3-1 4-1q1 0 1 0q1 0 2 2q0 1 0 2q0 1-1 2q-1 1-3 2q-2 0-3 1q-11 6-11 8q0 5 7 5q5 0 9-3q4-3 8-5q3-3 4-4q1 0 1 0q1 0 1 3q0 3 0 4q0 1-2 3q-12 9-22 9q-6 0-9-1q-6-3-6-9q0-7 10-11q-2-1-3-3q0-1 0-4q0-4 3-7q3-4 7-6q10-5 17-5q2 0 4 1q2 1 2 2z']
  };
  /* the small print is a 5x7 character generator, one base-32 digit per row */
  var PIX = { A: 'ehhvhhh', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e', J: '72222ic',
    L: 'ggggggv', M: 'hrllhhh', N: 'hpljhhh', O: 'ehhhhhe', P: 'uhhuggg', R: 'uhhukih', S: 'fgge11u', T: 'v444444', W: 'hhhllrh', Y: 'hha4444', '-': '000e000', 0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v' };
  function pix(s) {
    var d = '';
    for (var i = 0; i < s.length; i++) {
      var g = (PIX[s[i]] || '').replace(' ', '');
      for (var y = 0; y < g.length; y++) for (var x = 0, b = parseInt(g[y], 32), n; x < 5; x += n + 1) {
        for (n = 0; x + n < 5 && b >> 4 - x - n & 1; n++);
        if (n) d += 'M' + (i * 6 + x) + ' ' + y + 'h' + n + 'v1.06h-' + n + 'z';
      }
    }
    return d;
  }
  function P(d, x, y, k, fill, more) { return '<path transform="translate(' + x + ' ' + y + ')scale(' + k + ')" fill="' + fill + '" ' + (more || '') + ' d="' + d + '"/>'; }
  function word(s, cx, y, k, fill) { return P(pix(s), cx - (s.length * 6 - 1) * k / 2, y, k, fill); }
  function mark(name, cx, y, k, fill, more) { return P(TXT[name][1], cx - TXT[name][0] * k / 2, y, k, fill, more); }
  function grad(id, stops, flat) {
    return '<linearGradient id="' + id + '" x1="0" y1="0" ' + (flat ? 'x2="1" y2="0"' : 'x2="0" y2="1"') + '>' + stops.map(function (s) { return '<stop offset="' + s[0] + '" stop-color="' + s[1] + '"/>'; }).join('') + '</linearGradient>';
  }
  function svg(w, h, s) { return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">' + s + '</svg>'; }

  var LOOK = { /* A is the daylight pressing, B the night one */
    A: { bar: [[0, '#ff00c8'], [.5, '#a020ff'], [1, '#00c8f0']], paper: '#f7f1ff', ink: '#25084a', big: '#d4009f', rule: 'rgba(60,20,120,.3)', tag: '#e00048', l1: 'DO NOT', l2: 'ERASE' },
    B: { bar: [[0, '#ffd91f'], [.5, '#ff6a00'], [1, '#ff2d78']], paper: '#1a0740', ink: '#ffe9f8', big: '#ffcc00', rule: 'rgba(0,242,255,.35)', tag: '#00f2ff', l1: 'THE LONG', l2: 'WAY WEST' }
  };
  var HOLE = 'M250 180H750a14 14 0 0 1 14 14V442a14 14 0 0 1-14 14H250a14 14 0 0 1-14-14V194a14 14 0 0 1 14-14z';
  function shell(k) {
    var L = LOOK[k], i = 'fl' + k, s = '<defs>' + grad(i + 's', [[0, '#5a2aa6'], [.05, '#3b1670'], [.7, '#260b50'], [1, '#17062f']]) + grad(i + 'b', L.bar, 1) + grad(i + 'n', [[0, '#ff00ff'], [1, '#00f2ff']], 1) + '</defs>';
    s += '<path fill-rule="evenodd" fill="url(#' + i + 's)" d="M30 0H970a30 30 0 0 1 30 30V606a30 30 0 0 1-30 30H30a30 30 0 0 1-30-30V30a30 30 0 0 1 30-30z' + HOLE + '"/>';
    s += '<rect x="3" y="3" width="994" height="630" rx="28" fill="none" stroke="url(#' + i + 'n)" stroke-width="5" opacity=".8"/>';
    /* paper */
    s += '<path fill-rule="evenodd" fill="' + L.paper + '" d="M72 38H928a16 16 0 0 1 16 16V482a16 16 0 0 1-16 16H72a16 16 0 0 1-16-16V54a16 16 0 0 1 16-16z' + HOLE + '"/>';
    s += '<path fill="url(#' + i + 'b)" d="M72 38H928a16 16 0 0 1 16 16V160H56V54a16 16 0 0 1 16-16zM56 468H944v8H56zM56 482H944a16 16 0 0 1-16 16H72a16 16 0 0 1-16-16z"/>';
    s += '<path fill="none" stroke="' + L.rule + '" stroke-width="2" d="M78 292H216M784 262H922M784 420H922"/>';
    s += mark('t' + k, 506, 137, 1, 'rgba(30,0,60,.55)') + mark('t' + k, 500, 131, 1, '#fff');
    s += mark('side', 147, 262, 1.12, L.ink) + mark(k, 147, 430, 1.02, L.big);
    s += mark('aci', 853, 238, 1.2, L.ink) + '<rect x="786" y="290" width="134" height="100" fill="none" stroke="' + L.tag + '" stroke-width="5"/>' + word(L.l1, 853, 312, 2.5, L.tag) + word(L.l2, 853, 350, 2.5, L.tag);
    s += '<path fill="none" stroke="#07001a" stroke-width="12" d="' + HOLE + '"/><path fill="none" stroke="url(#' + i + 'n)" stroke-width="3" d="' + HOLE + '"/>';
    /* the thick end where the heads go in, and what holds it all together */
    s += '<path fill="#2c0f5c" stroke="#6a3cc0" stroke-width="3" d="M186 634L218 524H782L814 634z"/><path stroke="#8f62e6" stroke-width="3" opacity=".7" d="M220 526H780"/>';
    s += [[300, 588, 17], [700, 588, 17], [400, 600, 11], [600, 600, 11]].map(function (c) { return '<circle cx="' + c[0] + '" cy="' + c[1] + '" r="' + c[2] + '" fill="#070014" stroke="#6a3cc0" stroke-width="2.5"/>'; }).join('');
    s += [[26, 22], [974, 22], [26, 612], [974, 612], [500, 562]].map(function (c) { return '<g transform="translate(' + c + ')rotate(' + (c[0] + c[1]) % 90 + ')"><circle r="12" fill="#8a7bb8"/><path stroke="#160630" stroke-width="3.4" d="M-8 0H8M0-8V8"/></g>'; }).join('');
    s += word('HI-FI STEREO', 116, 572, 1.7, 'rgba(215,200,255,.8)') + word('T-120', 884, 566, 2.7, 'rgba(215,200,255,.8)');
    return svg(1000, 636, s);
  }
  /* What the window settles on: the side's own sky, so the live picture has
     somewhere to go and the next one has somewhere to come from. */
  function print(k) {
    var i = 'fp' + k, A = k === 'A', s = '<defs>' + grad(i, A ? [[0, '#2a0a66'], [.45, '#a3129f'], [.66, '#ff4fa0'], [.67, '#3a0f5e'], [1, '#120230']] : [[0, '#0a0428'], [.4, '#3a0f5e'], [.66, '#c2257a'], [.67, '#1c0738'], [1, '#07001a']])
      + grad(i + 'u', [[0, '#fff0a0'], [.45, '#ffb020'], [1, '#ff2d78']]) + '</defs>';
    s += '<rect width="528" height="276" fill="url(#' + i + ')"/><circle cx="264" cy="' + (A ? 150 : 172) + '" r="' + (A ? 74 : 62) + '" fill="url(#' + i + 'u)"/>';
    for (var y = 0; y < 5; y++) s += '<rect x="180" y="' + (138 + y * 11) + '" width="168" height="' + (2 + y) + '" fill="' + (A ? '#c81f9d' : '#8d1c78') + '"/>';
    s += '<rect y="185" width="528" height="91" fill="' + (A ? '#2a0850' : '#12042a') + '"/>';
    var g = 'M0 185H528M0 195H528M0 211H528M0 236H528'; for (var x = -9; x <= 9; x++) g += 'M' + (264 + x * 22) + ' 185L' + (264 + x * 92) + ' 276';
    s += '<path fill="none" stroke="' + (A ? '#ff3df0' : '#6a3cc0') + '" stroke-width="1.6" opacity=".75" d="' + g + '"/>';
    if (A) s += '<g fill="none" stroke="#0a0118" stroke-width="7" stroke-linecap="round">' + ['150 276', '392 276'].map(function (o, j) { return '<path transform="translate(' + o + ')scale(' + (j ? -.86 : 1) + ' ' + (j ? .86 : 1) + ')" d="M0 0Q4-80 18-136M18-136q-34-26-58 4M18-136q-20-36-52-26M18-136q8-38 40-32M18-136q36-20 56 8M18-136q26 2 34 34"/>'; }).join('') + '</g>';
    else s += '<path fill="#07001a" d="M110 185v-34h14v-18h16v52h8v-30h18v-14h10v44zM352 185v-40h16v-20h12v28h12v-12h18v44z"/><path fill="#05000f" d="M234 185L294 185L430 276H98z"/><path stroke="#ffcc00" stroke-width="5" stroke-dasharray="6 8 12 12 24 40" d="M264 188V276"/>';
    return svg(528, 276, s);
  }
  var PACKS = svg(528, 276, '<g stroke="#0d0322" stroke-width="2"><circle cx="52" cy="138" r="132" fill="#2a1038" opacity=".93"/><circle cx="476" cy="138" r="86" fill="#2a1038" opacity=".93"/></g><g fill="none" stroke="#6b3a7e" opacity=".5"><circle cx="52" cy="138" r="118"/><circle cx="52" cy="138" r="101"/><circle cx="52" cy="138" r="82"/><circle cx="476" cy="138" r="74"/><circle cx="476" cy="138" r="62"/></g>');
  var HUB = svg(92, 92, '<circle cx="46" cy="46" r="44" fill="#efeaff"/><circle cx="46" cy="46" r="27" fill="#0b0220"/><g fill="#efeaff">' + [0, 60, 120, 180, 240, 300].map(function (a) { return '<rect x="42" y="16" width="8" height="14" transform="rotate(' + a + ' 46 46)"/>'; }).join('') + '</g><path stroke="#a99cd6" stroke-width="3" d="M46 4V14M46 78V88"/>');
  function face(k, cls) {
    return '<div class="fl-face ' + cls + '"><div class="fl-win"><div class="fl-print" style="inset:0">' + print(k) + '</div><div class="fl-reels" style="inset:0">' + PACKS + '<div class="fl-hub">' + HUB + '</div><div class="fl-hub r">' + HUB + '</div></div><div class="fl-gloss"></div></div>' + shell(k) + '<div class="fl-shade"></div><div class="fl-sheen"></div></div>';
  }
  /* the spine, which is all you see for a moment at the top of the turn */
  var SPINE = svg(956, 110, '<defs>' + grad('fls', [[0, '#ff00c8'], [.34, '#a020ff'], [.66, '#ff6a00'], [1, '#ffd91f']], 1) + grad('flv', [[0, '#12042a'], [.16, '#4b2390'], [.5, '#5a2aa6'], [.84, '#4b2390'], [1, '#12042a']]) + '</defs><rect width="956" height="110" rx="6" fill="url(#flv)"/><rect x="60" y="24" width="836" height="62" rx="5" fill="#f7f1ff"/><rect x="60" y="24" width="836" height="13" fill="url(#fls)"/><rect x="60" y="76" width="836" height="10" fill="url(#fls)"/>' + word('ACI MASTER TAPE 001 - ONE TAPE - TWO SIDES', 478, 45, 3.2, '#25084a'));
  /* where the deck stands: a horizon and a grid, same light as the site */
  var FLOOR = (function () {
    var d = '', i; for (i = -14; i <= 14; i++) d += 'M' + (500 + i * 26) + ' 0L' + (500 + i * 190) + ' 300';
    for (i = 0; i < 9; i++) d += 'M-900 ' + (300 * Math.pow(i / 9, 2.2)).toFixed(1) + 'H1900';
    return '<svg viewBox="0 0 1000 300" preserveAspectRatio="xMidYMin slice"><defs><linearGradient id="flf" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ff00ff" stop-opacity=".1"/><stop offset="1" stop-color="#ff00ff" stop-opacity=".75"/></linearGradient></defs><rect x="-900" width="2800" height="300" fill="#0d0226"/><path d="' + d + '" fill="none" stroke="url(#flf)" stroke-width="1.6"/><path d="M-900 0H1900" stroke="#00f2ff" stroke-width="1.6" opacity=".7"/></svg>';
  })();
  function osd(s) { return svg(170, 34, word(s, 2 + (s.length * 6 - 1) * 1.9, 3, 3.8, '#ffcc00')); }

  /* ---------- the movement, as curves of the shared clock ---------- */
  var cl = function (x) { return x < 0 ? 0 : x > 1 ? 1 : x; }, sg = function (t, a, b) { return cl((t - a) / (b - a)); };
  var ss5 = function (x) { return x * x * x * (x * (x * 6 - 15) + 10); };
  var go = function (x) { return 1 - Math.pow(1 - Math.pow(x, 1.6), 3); }; /* leans in, lands soft */
  var pull = function (t) { return go(sg(t, 0, COVER)); };
  var lift = function (t) { return ss5(sg(t, 0.50, 0.98)) * (1 - ss5(sg(t, 1.10, 1.46))); };
  /* a small lean the wrong way first, like a wrist */
  var turn = function (t) { return 180 * ss5(sg(t, 0.68, 1.34)) - 9 * Math.sin(Math.PI * ss5(sg(t, 0.52, 0.92))); };
  /* the clunk: everything gives by one percent and comes back */
  var clunk = function (t) { return t < 1.42 ? 0 : Math.sin(Math.PI * sg(t, 1.42, REST)) * (1 - sg(t, 1.42, REST)); };
  var swell = function (t) { return go(sg(t, REST + 0.05, REST + SWELL)); };

  var fl = null, anims = [], busy = false, geo = null;
  function A(el, fn, a, b, n) { /* sample a curve into keyframes and give them to the compositor */
    var k = [], N = n || Math.ceil((b - a) * 45);
    for (var i = 0; i <= N; i++) k.push(fn(a + (b - a) * i / N));
    var an = el.animate(k, { duration: (b - a) * 1000, fill: 'both', easing: 'linear' });
    an.pause(); an.base = a; an.playbackRate = rate; anims.push(an); return an;
  }
  function at(t) { anims.forEach(function (a) { a.currentTime = a.loop ? t * 1000 : (t - a.base) * 1000; }); }
  /* A page that joins at the rest is given the finished pose and stays in it:
     play() on an animation that has ended would start the whole turn again. */
  function run(t) { at(t); anims.forEach(function (a) { if (a.loop || t < REST) a.play(); }); }

  function mount(from, to, ink) {
    strike();
    fl = document.createElement('div'); fl.className = 'fl' + (ink ? ' fl-ink' : ''); fl.setAttribute('aria-hidden', 'true');
    if (!ink) fl.innerHTML = '<div class="fl-zoom"><div class="fl-c"><div class="fl-well"></div></div><div class="fl-plate"><div class="fl-floor">' + FLOOR + '</div><div class="fl-bay"></div></div><div class="fl-c"><div class="fl-lamp"></div><div class="fl-shadow"></div><div class="fl-stage"><div class="fl-tape">'
      + '<div class="fl-end l"></div><div class="fl-end r"></div><div class="fl-edge t">' + SPINE + '</div><div class="fl-edge b">' + SPINE + '</div>' + face(from, 'fl-from') + face(to, 'fl-to') + '</div></div></div></div><div class="fl-osd">' + osd('EJECT') + osd('FLIP') + osd('PLAY') + '</div>';
    /* the page under the tape stays put while it plays */
    ['wheel', 'touchmove'].forEach(function (e) { fl.addEventListener(e, function (v) { v.preventDefault(); }, { passive: false }); });
    root.appendChild(fl);
    return fl;
  }
  var q = function (s) { return fl.querySelector(s); }, qa = function (s) { return [].slice.call(fl.querySelectorAll(s)); };

  /* How far out the deck starts so that its window clears the whole screen,
     and how small the page is when it exactly fills that window. */
  function measure() {
    var em = parseFloat(getComputedStyle(fl).fontSize), W = fl.clientWidth, H = fl.clientHeight, c = q('.fl-c').offsetLeft, d = q('.fl-c').offsetTop;
    var hw = 2.64 * em, hh = 1.38 * em;
    geo = { x: c, y: d, S: 1.05 * Math.max(Math.max(c, W - c) / hw, Math.max(d, H - d) / hh), e: Math.max(hw / Math.min(c, W - c), hh / Math.min(d, H - d)) };
  }
  /* The live page cannot be scaled as one piece: a transform on <body> would
     re-anchor every fixed layer to the top of the document. Each top layer
     gets its own scale about the same point instead. translate and scale are
     used because they compose with whatever transform the layer already has. */
  function layers() {
    var out = [];
    (function walk(p) {
      [].forEach.call(p.children, function (el) {
        if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return;
        /* Side B's scenes are fixed, inside static parents: go down to them */
        if (el.querySelector('.scene')) { walk(el); return; }
        var cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden' || (cs.opacity === '0' && !el.children.length) || !el.offsetWidth) return;
        out.push([el, cs]);
      });
    })(document.body);
    return out.map(function (o) {
      var el = o[0], cs = o[1], w = el.offsetWidth, h = el.offsetHeight, r = el.getBoundingClientRect(), O = cs.transformOrigin.split(' ').map(parseFloat);
      var tr = cs.translate === 'none' ? [] : cs.translate.split(' '), sc = cs.scale === 'none' ? [1] : cs.scale.split(' ').map(parseFloat);
      var tx = parseFloat(tr[0]) || 0, ty = parseFloat(tr[1]) || 0, sx = sc[0], sy = sc.length > 1 ? sc[1] : sc[0];
      if (/%/.test(tr[0] || '')) tx *= w / 100; if (/%/.test(tr[1] || '')) ty *= h / 100;
      /* undo the layer's own transform to find where its box really sits */
      var m = new DOMMatrix(cs.transform === 'none' ? '' : cs.transform), X = 1e9, Y = 1e9;
      [[0, 0], [w, 0], [0, h], [w, h]].forEach(function (p) {
        var a = p[0] - O[0], b = p[1] - O[1];
        X = Math.min(X, O[0] + tx + sx * (m.a * a + m.c * b + m.e)); Y = Math.min(Y, O[1] + ty + sy * (m.b * a + m.d * b + m.f));
      });
      var dx = geo.x - (r.left - X) - O[0], dy = geo.y - (r.top - Y) - O[1];
      return { el: el, f: function (s) { return { translate: (dx * (1 - s) + tx * s).toFixed(2) + 'px ' + (dy * (1 - s) + ty * s).toFixed(2) + 'px', scale: (sx * s).toFixed(5) + ' ' + (sy * s).toFixed(5) }; } };
    });
  }
  /* Zoom is even to the eye when its logarithm is */
  function camera(out, a, b) {
    measure();
    var S = Math.log(geo.S), e = geo.e * 1.07;
    var zoom = function (t) { return Math.exp(S * (out ? 1 - pull(t) : swell(t))); };
    /* The picture is hooked by the window frame as it comes in from the edges
       and carried with it, never smaller than the glass. A soft minimum, so it
       is picked up rather than jerked; divided by its own value at full size
       so that the untouched page is exactly the untouched page. */
    var hook = function (z) { return Math.pow(1 + Math.pow(e * z, -14), -1 / 14); }, full = hook(geo.S);
    layers().forEach(function (l) { A(l.el, function (t) { return l.f(hook(zoom(t)) / full); }, a, b); });
    A(q('.fl-zoom'), function (t) { return { transform: 'scale(' + zoom(t).toFixed(5) + ')' }; }, a, b);
  }
  function stage(from, to) { /* everything between the two pictures; same on both pages */
    /* B to A turns it back the way it came */
    var dir = to === 'B' ? 1 : -1;
    A(q('.fl-tape'), function (t) {
      var u = turn(t), l = lift(t), k = Math.sin(Math.PI * cl(u / 180));
      return { transform: 'translate3d(0,' + (-0.55 * l + 0.05 * clunk(t)).toFixed(4) + 'em,' + (-0.55 + 3.9 * l - 0.5 * clunk(t)).toFixed(4) + 'em) rotateZ(' + (dir * -3.2 * k).toFixed(3) + 'deg) rotateY(' + (dir * 11 * k).toFixed(3) + 'deg) rotateX(' + (dir * u).toFixed(3) + 'deg)' };
    }, 0, REST, 90);
    qa('.fl-face').forEach(function (f, i) {
      /* light sits above the deck, so a face darkens as it turns from us */
      A(f.querySelector('.fl-shade'), function (t) { var c = Math.cos((turn(t) + (i ? 180 : 0)) * Math.PI / 180); return { opacity: (0.72 * (1 - Math.max(0, c))).toFixed(4) }; }, 0, REST);
      A(f.querySelector('.fl-sheen'), function (t) {
        var u = i ? sg(t, 1.06, REST) : sg(t, 0.44, 0.98);
        return { transform: 'translateX(' + (-120 + 420 * u).toFixed(2) + '%)', opacity: (0.62 * Math.sin(Math.PI * u)).toFixed(4) };
      }, 0, REST);
    });
    /* The sides of the box exist only while it is out of the deck. Zoomed in and
       seen dead on they show nothing, but Chrome still sorts them against the
       faces and drops half of a face that runs off a narrow screen. */
    qa('.fl-edge, .fl-end').forEach(function (s) { A(s, function (t) { return { visibility: t > 0.52 && t < 1.45 ? 'visible' : 'hidden' }; }, 0, REST, 80); });
    A(q('.fl-lamp'), function (t) { return { opacity: (0.95 * lift(t) + 0.8 * clunk(t)).toFixed(4) }; }, 0, REST);
    A(q('.fl-shadow'), function (t) { var l = lift(t); return { opacity: (0.75 * Math.min(1, l * 5) * (1 - 0.35 * l)).toFixed(4), transform: 'translateY(' + (1.1 * l).toFixed(3) + 'em) scale(' + (0.88 + 0.16 * l).toFixed(4) + ')' }; }, 0, REST);
    qa('.fl-osd svg').forEach(function (s, i) {
      var w = [[0.30, 0.72], [0.80, 1.34], [1.42, 9]][i];
      A(s, function (t) { return { opacity: cl(Math.min((t - w[0]) / 0.05, (w[1] - t) / 0.05)).toFixed(3) }; }, 0, REST, 80);
    });
    qa('.fl-hub').forEach(function (h) {
      var an = h.animate([{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + (dir * -360) + 'deg)' }], { duration: 2600, iterations: Infinity });
      an.pause(); an.loop = 1; an.playbackRate = rate; anims.push(an);
    });
  }
  function glassOut(face) { /* leaving: the reels come up over the picture, then the picture prints */
    var on = function (a, b) { return function (t) { return { opacity: ss5(sg(t, a, b)).toFixed(4) }; }; };
    A(q(face + ' .fl-gloss'), on(0, 0.2), 0, REST); A(q(face + ' .fl-reels'), on(0.22, 0.48), 0, REST); A(q(face + ' .fl-print'), on(0.38, 0.62), 0, REST); A(q('.fl-well'), on(0.5, 0.63), 0, REST);
  }

  function strike() {
    anims.forEach(function (a) { try { a.cancel(); } catch (e) {} }); anims = [];
    if (fl && fl.parentNode) fl.parentNode.removeChild(fl);
    fl = null; busy = false;
    if (window.ACI && ACI.claim) ACI.claim('flip', false);
  }
  function tell(phase, to, snd) { /* true = nobody else is looking after the music */
    try { return window.dispatchEvent(new CustomEvent('aci:flip', { cancelable: true, detail: { phase: phase, to: to, snd: !!snd } })); } catch (e) { return true; }
  }

  /* ---------- sound: only if the tape was already making some ---------- */
  var deck = null;
  function playing() {
    var b = document.getElementById('audioBtn');
    return !!(b && b.getAttribute('aria-pressed') === 'true');
  }
  /* Both pages score the same events on the same clock, through the house
     desk (src/shared/desk.js): the machine's own key bus, so the flip sits
     where every other key on the deck sits, under the same ceiling and the
     same volume knob, and does not duck the record that is winding down.
     Leaving, that is the page's desk, which is playing. Arriving, the page
     has not made one (and may not be allowed to yet), so the flip brings a
     desk of its own on a small context and takes it away afterwards. */
  var LEVEL = 1.15; /* the clunk into the bay lands where the desk's own clunk does: docs/sound.md, "The flip" */
  function score(t0, stop) {
    var DK = window.ACI && ACI.desk, D = DK && DK.live(), own = null, c;
    if (!DK) { /* arriving, this runs in the head, before the desk's script: score it as soon as there is one */
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { score(t0, stop); }, { once: true });
      return;
    }
    if (D && D.ctx.state === 'running') c = D.ctx;
    else {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { c = own = new AC(); D = DK.create(c, {}); } catch (e) { if (own) { try { own.close(); } catch (e2) {} } return; }
    }
    var out = c.createGain(), mine = deck = { ctx: own, out: out };
    out.gain.value = LEVEL; out.connect(D.uiIn);
    function lay() {
      if (mine !== deck || c.state !== 'running') return;
      var z = c.currentTime + 0.01 - t0() / rate, buf = D.noise;
      var env = function (t, a, dur, v) { var g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + a);
        /* hits ring off, movements swell and leave */
        if (a > 0.02) g.gain.linearRampToValueAtTime(0, t + dur); else g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.connect(out); return g; };
      function hiss(t, dur, v, type, f0, f1, Q, a) {
        t = z + t / rate; dur /= rate; if (t < c.currentTime) return;
        var s = c.createBufferSource(), f = c.createBiquadFilter(); s.buffer = buf; s.loop = true; f.type = type; f.Q.value = Q || 0.8;
        f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); s.connect(f); f.connect(env(t, a || 0.002, dur, v)); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.02);
      }
      function tone(t, dur, v, type, f0, f1, lp, a) {
        t = z + t / rate; dur /= rate; if (t < c.currentTime) return;
        var o = c.createOscillator(), f = c.createBiquadFilter(); o.type = type; f.type = 'lowpass'; f.frequency.value = lp || 4000;
        o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur); o.connect(f); f.connect(env(t, a || 0.002, dur, v)); o.start(t); o.stop(t + dur + 0.02);
      }
      hiss(0, 0.03, 0.22, 'bandpass', 2400, 1500, 1.5); tone(0, 0.09, 0.22, 'sine', 170, 80);                     /* the key goes down */
      if (stop) [220, 277.2, 329.6].forEach(function (f) { tone(0.03, 0.58, 0.07, 'sawtooth', f, f * 0.09, 900, 0.03); }); /* the capstan lets go */
      hiss(0.50, 0.04, 0.26, 'highpass', 1800, 3000); tone(0.50, 0.12, 0.22, 'sine', 210, 95);                    /* latch */
      [523, 1310, 2140].forEach(function (f, i) { tone(0.51, 0.34 - i * 0.08, 0.035 / (i + 1), 'triangle', f * 0.86, f, 6000); }); /* spring */
      hiss(0.70, 0.60, 0.17, 'bandpass', 420, 1600, 0.9, 0.3);                                                      /* it goes round */
      [0.93, 1.03, 1.16].forEach(function (t, i) { hiss(t, 0.025, 0.16 - i * 0.03, 'bandpass', 3400 - i * 500, 2600, 5); }); /* loose reels */
      hiss(1.34, 0.09, 0.08, 'bandpass', 900, 2200, 1.4, 0.05);                                                       /* into the bay */
      tone(1.42, 0.17, 0.5, 'sine', 105, 44); hiss(1.42, 0.05, 0.3, 'lowpass', 1100, 500); hiss(1.47, 0.02, 0.16, 'bandpass', 3000, 2200, 2); /* clunk */
      tone(1.54, 0.6, 0.09, 'sawtooth', 34, 88, 320, 0.2); hiss(1.54, 0.7, 0.05, 'lowpass', 1500, 5200, 0.7, 0.3); /* motor, tape hiss */
    }
    if (c.state === 'running') lay(); else { var p = c.resume(); if (p && p.then) p.then(lay, function () {}); }
    setTimeout(function () { if (mine === deck) hush(); }, 3200);
  }
  /* unplug from the page's desk; a context the flip brought itself is closed */
  function hush() {
    var d = deck; deck = null;
    if (!d) return;
    try { d.out.disconnect(); } catch (e) {}
    if (d.ctx) { try { d.ctx.close(); } catch (e) {} }
  }
  /* No tape-stop wired in the house script? Its own FM switch fades the record
     in a tenth of a second; put the listener's stored choice back afterwards
     (one radio, one key for both sides), because turning the tape over is not
     turning the radio off. */
  var cut = false;
  function radio(on) {
    var k = 'aci_audio', was = ss.get(k), b = document.getElementById('audioBtn');
    try { if (HERE === 'A' && window.ACI && ACI.radio) ACI.radio.set(on); else if (b && playing() !== on) b.click(); } catch (e) {}
    if (was !== null) ss.set(k, was);
  }

  /* the song plays straight through the flip: the machine keeps its noises to itself */
  function song() { var d = window.ACI && ACI.desk; return !!(d && d.song && d.song.on()); }

  /* ---------- leaving ---------- */
  var navT = 0, giveUp = 0;
  function leave(href) {
    if (busy) return;
    var ink = !able || still(), to = THERE, snd = playing(), t0 = performance.now(), first;
    /* storage off: nothing could tell the other side to pick the tape up */
    if (!basic || !ss.set(KEY, '-')) { location.href = href; return; }
    ss.del(KEY);
    try { [].forEach.call(document.querySelectorAll('[popover]:popover-open'), function (p) { p.hidePopover(); }); } catch (e) {}
    var turns = +ss.get('aci_flips') || 0;
    rate = turns > 0 ? RATE : 1;
    mount(HERE, to, ink); busy = true; warm(href);
    if (window.ACI && ACI.claim) ACI.claim('flip', true);
    if (ink) A(fl, function (t) { return { opacity: cl(t / 0.2) }; }, 0, 0.2, 2);
    else { glassOut('.fl-from'); stage(HERE, to); camera(true, 0, COVER); }
    first = anims[0]; run(0);
    var clock = function () { return (first.currentTime || 0) / 1000; };
    if (tell('out', to, snd) && snd) { cut = true; radio(false); }
    if (snd && !ink && !song()) score(clock, cut); /* the record winds itself down when the page can do it; otherwise hum it */
    navT = setTimeout(function hop() {
      /* a machine short of frames is not seated yet when this fires; give it
         a little longer, then go anyway: a click must always go somewhere */
      if (!ink && clock() < REST - 0.001 && performance.now() - t0 < 3000 && document.visibilityState === 'visible') { navT = setTimeout(hop, 30); return; }
      /* Covered, so the page can be itself again, and must: the browser files
         the scroll position by a landmark element, and measuring that on a
         shrunken page would make Back land a screen off. */
      letGo(); document.body.getBoundingClientRect();
      ss.set(KEY, JSON.stringify({ to: to, at: Date.now() - clock() * 1000 / rate, ink: ink ? 1 : 0, snd: snd ? 1 : 0, q: song() ? 1 : 0, k: rate }));
      ss.set('aci_flips', String(turns + 1));
      location.href = href;
      /* it never came: put the picture back rather than hold them hostage */
      giveUp = setTimeout(back, 12000);
    }, (ink ? 0.21 : REST / rate) * 1000);
  }
  function letGo() { var f = fl; anims = anims.filter(function (a) { return f.contains(a.effect.target) || a.cancel(); }); }
  function back() {
    clearTimeout(navT); clearTimeout(giveUp); ss.del(KEY);
    try { window.stop(); } catch (e) {}
    var f = fl; hush(); if (cut) { cut = false; radio(true); }
    tell('back', HERE);
    if (!f) return;
    letGo();
    var o = f.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, fill: 'forwards' });
    o.onfinish = strike;
  }

  /* ---------- arriving ---------- */
  function ready() {
    if (document.readyState === 'loading') return false; /* the house scripts are inline: parsed means run */
    var c = root.classList, GL = window.ACI && ACI.GL;
    if (HERE === 'B') return c.contains('gl-drive') || !c.contains('gl-pending');
    return c.contains('gl-world') || !GL || !GL.supported();
  }
  function ticket() {
    var v = ss.get(KEY); if (!v) return null;
    ss.del(KEY);
    try { v = JSON.parse(v); } catch (e) { return null; }
    var age = Date.now() - v.at;
    return v.to === HERE && age >= -50 && age < TTL ? v : null;
  }
  function cover(ink, t) {
    mount(THERE, HERE, ink); busy = true;
    if (!ink) { stage(THERE, HERE); at(t); }
  }
  function arrive(late) {
    var k = ticket();
    if (!k) {
      /* A page woken from prerender swaps its private copy of the storage for
         the real one a moment after it is told to wake. Ask again, briefly. */
      if (late > 0) setTimeout(function () { arrive(late - 1); }, 25);
      else { strike(); if (document.readyState === 'complete') encore(); else addEventListener('load', encore); }
      return;
    }
    if (HERE === 'A') ss.set('aci_boot', '1'); /* they have seen this tape go in already */
    rate = k.k > 1 ? Math.min(3, +k.k) : 1; /* the leaving page set the tempo */
    var ink = !!k.ink || !able || still(), t = Math.min(REST, Math.max(0, (Date.now() - k.at) / 1000 * rate)), born = performance.now();
    if (!fl || ink !== fl.classList.contains('fl-ink')) cover(ink, t);
    else { busy = true; anims.forEach(function (a) { a.playbackRate = rate; }); } /* laid down while prerendering, before the ticket could be read */
    if (!ink) run(t);
    var clock = ink ? function () { return 9; } : function () { return (anims[0].currentTime || 0) / 1000; };
    if (k.snd && !ink && !k.q) score(clock, false);
    (function wait() {
      if (!fl) return;
      var up = performance.now() - born;
      /* 1.5 s is all the darkness a scene can ask for; a document that is
         still downloading gets longer, there is nothing to show yet */
      if (clock() < REST || !(ready() || up > (document.readyState === 'loading' ? 8000 : 1500))) { setTimeout(wait, 16); return; }
      /* and not in the middle of a scene's first heavy frames: open on a
         machine that has caught its breath, or after a second regardless */
      var from = performance.now(), last = 0, calm = 0;
      requestAnimationFrame(function settle(now) {
        calm = last && now - last < 34 ? calm + 1 : 0; last = now;
        if (calm >= 6 || performance.now() - from > 1000) open(); else requestAnimationFrame(settle);
      });
    })();
    function open() {
      if (!fl) return;
      var end;
      if (ink) { end = fl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, easing: 'ease-out', fill: 'forwards' }); }
      else { var n = anims.length; unfold(); end = anims[anims.length - 1]; anims.slice(n).forEach(function (a) { a.play(); }); }
      end.onfinish = function () { strike(); tell('in', HERE, k.snd); encore(); land(); };
      fl.style.pointerEvents = 'none'; /* the wheel is theirs again as soon as they can see */
    }
  }
  /* A link to a place on the page (Side B's Make Contact) is landed on by the
     browser while the cover is on, and on a slow machine it can measure the
     page mid-unfold, when the layers are shrunk, and stop half way. Land
     again on the page as it is, unless somebody has taken hold of it. */
  var held = false;
  ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { addEventListener(n, function (e) { if (e.isTrusted) held = true; }, { capture: true, passive: true }); });
  function land() {
    var id = location.hash.slice(1), el = HERE === 'A' && id && !held && document.getElementById(id);
    if (!el) return;
    var was = root.style.scrollBehavior; root.style.scrollBehavior = 'auto'; el.scrollIntoView(); root.style.scrollBehavior = was;
  }
  /* Showtime (src/fx/show.js) flipped the tape: Side B presses its own Play once
     the picture has stood a moment. One shot, and only while it is fresh. */
  function encore() {
    var at = +ss.get('aci_play'); ss.del('aci_play');
    if (HERE !== 'B' || !at || Date.now() - at > 30000 || still()) return;
    var touched = false, evs = ['wheel', 'touchstart', 'pointerdown', 'keydown'], hand = function (e) { if (e.isTrusted) touched = true; };
    evs.forEach(function (n) { addEventListener(n, hand, { capture: true, passive: true }); });
    setTimeout(function () {
      evs.forEach(function (n) { removeEventListener(n, hand, true); });
      /* Play is a sound door; a radio they turned off stays off, so then it is Auto Drive */
      var b = ss.get('aci_audio') !== '0' && document.getElementById('playCue') || document.getElementById('cruiseBtn');
      if (b && !touched && !document.hidden && b.getAttribute('aria-pressed') !== 'true') b.click();
    }, 1600);
  }
  function unfold() {
    var off = function (a, b) { return function (t) { return { opacity: (1 - ss5(sg(t, REST + a, REST + b))).toFixed(4) }; }; }, E = REST + SWELL;
    A(q('.fl-to .fl-print'), off(0, 0.2), REST, E); A(q('.fl-well'), off(0, 0.12), REST, E); A(q('.fl-to .fl-reels'), off(0.12, 0.34), REST, E);
    A(q('.fl-to .fl-gloss'), off(0.3, 0.62), REST, E); A(q('.fl-osd'), off(0.36, 0.6), REST, E);
    camera(false, REST, E);
  }

  /* ---------- wiring ---------- */
  var other = null;
  function side(a) { /* is this link the way to the other side of the tape? */
    if (!a || a.target && a.target !== '_self' || a.hasAttribute('download') || a.origin !== location.origin) return false;
    if (!other) other = new URL(HERE === 'A' ? 'drive/' : '../', document.baseURI).pathname;
    return a.pathname.replace(/index\.html$/, '') === other;
  }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || !side(a)) return;
    e.preventDefault(); leave(a.href);
  });
  addEventListener('keydown', function (e) { if (busy && giveUp && e.key === 'Escape') back(); });
  /* The other side, fetched ahead: at the press at the latest, and from a
     hover on where the browser has no speculation rules to do it for us */
  function warm(href) {
    if (document.getElementById('flwarm')) return;
    var l = document.createElement('link'); l.id = 'flwarm'; l.rel = 'prefetch'; l.href = href.split('#')[0]; document.head.appendChild(l);
  }
  function near(e) {
    var a = e.target && e.target.closest && e.target.closest('a[href]');
    if (side(a) && !(window.HTMLScriptElement && HTMLScriptElement.supports && HTMLScriptElement.supports('speculationrules'))) warm(a.href);
  }
  addEventListener('pointerover', near, { passive: true }); addEventListener('focusin', near);
  /* Out of the back/forward cache the page returns exactly as it left, which
     was behind a cassette. Clear it, and give them their music back. */
  function clean() { clearTimeout(navT); clearTimeout(giveUp); giveUp = 0; ss.del(KEY); strike(); }
  addEventListener('pagehide', function () { clearTimeout(giveUp); hush(); });
  document.addEventListener('freeze', clean);
  addEventListener('pageshow', function (e) { if (e.persisted) { clean(); if (cut) { cut = false; radio(true); } tell('back', HERE); } });

  if (document.prerendering) {
    /* Nobody is looking yet, and the ticket may not be written yet either. Lay
       the tape over the page now so that activation cannot show a bare frame. */
    if (HERE === 'A') ss.set('aci_boot', '1');
    if (basic) cover(!able || still(), REST);
    document.addEventListener('prerenderingchange', function () { arrive(12); }, { once: true });
  } else if (basic) arrive(0);

  /* ?fl=1.2 holds the flip at that second: leaving up to the rest, arriving
     after. A capture rig's switch, so it waits for the engine (which loads
     after this script) to say that this is a rig; a visitor's link does nothing. */
  var pin = /[?&]fl=([\d.]+)/.exec(location.search);
  if (pin) addEventListener('load', function () {
    var G = window.ACI && ACI.GL;
    if (!G || !G.debug) return;
    var hold = function (t) {
      strike();
      if (t <= REST) { mount(HERE, THERE); glassOut('.fl-from'); stage(HERE, THERE); camera(true, 0, COVER); at(t); }
      else { cover(false, REST); unfold(); at(t); }
    };
    G.hook('flip', hold, 'ACI_FLIP');
    hold(+pin[1]);
  });
})();
