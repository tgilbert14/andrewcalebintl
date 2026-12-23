/* ============================================================
   SHOWTIME. "Play the Whole Tape": one press, and the site performs itself,
   channel by channel, then turns the tape over and lets Side B drive to the end.

   It owns nothing it shows. Every cue asks a module to do what a visitor could
   have done (the same flight, the same buttons, the hooks marked "for show.js"),
   so there is no second version of the page to keep in step, and stopping is
   just not asking for the next one.

   One list of cues, one timer. Waits are rounded to the half bar of whatever
   record is on, so the cuts land on the music at any tempo.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, root = document.documentElement;
  var doors = [].slice.call(document.querySelectorAll('.sw-go'));
  if (!ACI || !ACI.travel || !doors.length) return;
  var $ = function (s) { return document.querySelector(s); };
  var on = false, cues = [], at = 0, timer = 0, capT = 0, idleT = 0, done = 0, total = 0, t0 = 0, lock = null, owed = null;
  root.classList.add('sw-can');

  /* ---------- the lower third ---------- */
  var ui = document.createElement('div');
  ui.className = 'sw'; ui.setAttribute('role', 'region'); ui.setAttribute('aria-label', 'Showtime');
  ui.innerHTML = '<div class="sw-cap" aria-live="polite"><small></small><b></b></div>' +
    '<button type="button" class="sw-stop"><i aria-hidden="true"></i>Stop</button><div class="sw-bar" aria-hidden="true"><i></i></div>';
  var cap = ui.firstChild, bar = ui.querySelector('.sw-bar i'), stopKey = ui.querySelector('.sw-stop'), pops = 'popover' in ui;
  if (pops) ui.setAttribute('popover', 'manual'); /* top layer: it has to clear the feed viewer, which is a modal */
  function raise() { if (pops && on) try { if (ui.matches(':popover-open')) ui.hidePopover(); ui.showPopover(); } catch (e) {} }
  function say(k, line) {
    clearTimeout(capT);
    if (!line) { cap.classList.remove('on'); return; }
    var swap = function () { cap.children[0].textContent = k; cap.children[1].textContent = line; cap.classList.add('on'); };
    if (cap.classList.contains('on')) { cap.classList.remove('on'); capT = setTimeout(swap, 240); } else swap();
  }

  /* ---------- hands ---------- */
  function press(el) {
    if (!el) return;
    el.classList.add('sw-press'); setTimeout(function () { el.classList.remove('sw-press'); }, 260);
    el.click();
  }
  function go(sel) { /* returns how long the trip takes */
    return function () {
      var el = $(sel), sec = el.closest('[data-ch]');
      say();
      var ms = ACI.travel(el);
      if (sec) ACI.burst(sec.dataset.ch, sec.dataset.name, null, ms * 0.86);
      return ms;
    };
  }
  /* The flat map has no hook; it takes a click like anybody else's */
  function flat(lon, lat) {
    var m = $('#fleetMap'), r = m && m.getBoundingClientRect();
    if (r && r.width) m.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + (lon + 180) / 360 * r.width, clientY: r.top + (90 - lat) / 0.36 / 460 * r.height }));
  }
  function dial(n) { return function () { owed = owed && owed.length ? owed.slice(1) : null; press($('.tt-keys [data-d="' + n + '"]')); }; }
  function record() {
    var m = /^"?(.*?)"?\s*·\s*(.*)$/.exec(ACI.radio.tracks[ACI.radio.index()].title) || [0, 'Skywave', ''];
    return m[1] + ', ' + m[2] + '.';
  }

  /* ---------- the score ----------
     d: seconds to hold after `run` (plus the trip, where run returns one).
     k / cap: the lower third. when: skip the cue if this says no.
     grid: sixteenths the cut is rounded to, 8 = half a bar. */
  function write() {
    var globe = function () { return !!(ACI.globe && ACI.globe.ready()); };
    var wall = function () { return !!(ACI.feeds && ACI.feeds.ready()); };
    var tube = function () { return wall() && ACI.feeds.open(); };
    var cab = function () { return !!(ACI.arcade && ACI.arcade.ready()); };
    return [
      { when: function () { return scrollY > 4; }, run: go('#top'), d: 0 },
      { d: 4.4, k: 'Master Tape 001', cap: 'Side A. Go anywhere, meet anyone.' },

      { run: go('#fleetFrame'), d: 0.2 },
      { d: 2.6, k: 'Fleet Tracker', cap: 'Seven stations. Three oceans. One signal.' },
      { run: function () { if (globe()) ACI.globe.fly(47, -19); else flat(47, -19); }, d: 5, k: 'Go anywhere', cap: 'Point at the map and the nearest station answers.' },
      { when: globe, run: function () { ACI.globe.hub('TOKYO'); }, d: 4.6, k: 'Hub: Tokyo', cap: 'Seven hubs, each on its own clock.' },

      { run: go('#ethos'), d: 0.2 },
      { d: 4.4 }, /* four rules, already in large type: say nothing */

      { run: function () { if (ACI.globe) ACI.globe.close(); return go('.monitors')(); }, d: 0.2 },
      { d: 3, k: 'Channels', cap: 'Six frequencies, one network.' },
      { when: wall, run: function () { say(); ACI.feeds.tune(0); setTimeout(raise, 60); setTimeout(raise, 900); }, d: 5 },
      { when: tube, run: function () { ACI.feeds.flip(2); }, d: 4.4 },
      { when: tube, run: function () { ACI.feeds.shut(); }, d: 1.4 },

      { run: go('#opFeed'), d: 0.2 },
      { d: 3, k: 'The Operator', cap: 'A. Caleb. Callsign Skywave.' },
      { run: function () { $('#opFeed').click(); }, d: 1.3, grid: 4 },
      { d: 3.4, k: 'Feed B', cap: 'Off the record.' },

      /* have the cabinet's tubes hot by the time we get there */
      { run: function () { if (ACI.arcade && ACI.arcade.warm) ACI.arcade.warm(); return go('.tape-card')(); }, d: 0.2 },
      { d: 4.2, k: 'Transmission', cap: 'All transmissions answered. No exceptions.' },

      { run: go('.tt-set'), d: 0.2 },
      { d: 2, k: 'ACI Text', cap: 'The company pages, broadcast the 1986 way.' },
      { run: function () { owed = ['5', '0', '0']; dial('5')(); }, d: 0.55, grid: 4 },
      { run: dial('0'), d: 0.55, grid: 4 },
      { run: dial('0'), d: 4.4, k: 'Page 500', cap: 'Hubs today. Refreshed daily.' },

      { run: go('#dkStage'), d: 0.2 },
      { d: 3.4, k: 'Skywave 99.9', cap: 'Synthesized live on this machine while you listen.' },
      { run: function () { press($('#dkNext')); setTimeout(function () { if (on) say('Next record', record()); }, 500); }, d: 7.2 },

      { when: cab, run: go('#arStage'), d: 0.2 },
      { when: cab, run: function () { ACI.arcade.demo(true); }, d: 13, k: 'Night Courier', cap: 'The cabinet has the stick.' },

      { run: function () { if (ACI.arcade) ACI.arcade.demo(false); return go('.footer')(); }, d: 0.4 },
      { d: 6.4, k: 'End of Side A', cap: 'Be kind. Do not rewind yet.' },
      { d: 1.2, run: function () { say(); } },
      { d: 0, run: flip }
    ];
  }
  function flip() {
    ACI.store.set('aci_play', String(Date.now())); /* src/flip/flip.js presses Play over there */
    var a = $('.footer a.flip');
    stop(true);
    if (a) a.click();
  }

  /* ---------- the projectionist ---------- */
  function next() {
    if (!on) return;
    var c = cues[at++];
    if (!c) return stop();
    if (c.when && !c.when()) { done += c.d; next(); return; }
    var trip = 0;
    try { trip = c.run && c.run() || 0; } catch (e) { if (window.console) console.warn('showtime:', e.message); }
    if (!on) return; /* the last cue leaves the building */
    if (c.cap) say(c.k, c.cap);
    var ms = ACI.radio.beatIn(trip + c.d * 1000, c.grid || 8);
    done += c.d + (c.cap || !trip ? 0 : 1.9);
    bar.style.transitionDuration = Math.round(ms) + 'ms';
    bar.style.transform = 'scaleX(' + Math.min(1, done / total).toFixed(4) + ')';
    clearTimeout(timer); timer = setTimeout(next, ms);
  }
  function start() {
    if (on || ACI.rm()) return;
    on = true; at = 0; done = 0; t0 = performance.now(); owed = null;
    cues = write();
    total = cues.reduce(function (s, c) { return s + c.d + (c.cap || c.d > 0.4 || !c.d ? 0 : 1.9); }, 0);
    try { $('#remote').hidePopover(); } catch (e) {}
    ACI.store.set('aci_audio', '1');
    ACI.radio.set(true); /* inside their gesture, or it would be a silent film */
    root.classList.add('sw-on');
    document.body.appendChild(ui); raise();
    bar.style.transition = 'none'; bar.style.transform = 'scaleX(0)'; void bar.offsetWidth; bar.style.transition = '';
    try { stopKey.focus({ preventScroll: true }); } catch (e) {}
    try { navigator.wakeLock.request('screen').then(function (l) { if (on) lock = l; else l.release(); }, function () {}); } catch (e) {}
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { addEventListener(n, hand, { capture: true, passive: true }); });
    addEventListener('pointermove', stir, { passive: true }); stir();
    ACI.emit('show', true);
    timer = setTimeout(next, 350);
  }
  /* Leaves the page exactly where it is, minus whatever the show left running */
  function stop(leaving) {
    if (!on) return;
    on = false; clearTimeout(timer); clearTimeout(capT); clearTimeout(idleT);
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { removeEventListener(n, hand, true); });
    removeEventListener('pointermove', stir);
    ACI.halt();
    if (ACI.feeds) ACI.feeds.shut();
    if (ACI.arcade) ACI.arcade.demo(false);
    if (ACI.globe && !leaving) ACI.globe.close();
    (owed || []).forEach(function (n) { var b = $('.tt-keys [data-d="' + n + '"]'); if (b) b.click(); }); owed = null; /* no half-dialled page */
    root.classList.remove('sw-on', 'sw-idle'); say();
    if (pops) try { ui.hidePopover(); } catch (e) {}
    ui.remove();
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
    ACI.emit('show', false);
  }
  /* Any real input is a hand on the wheel. Ours are not trusted events, a coast
     left over from before the press is not a decision, and the presenter may
     still go full screen or turn the volume up. */
  function hand(e) {
    if (!e.isTrusted) return;
    /* Stop has its own click, and it holds the focus from the first frame: only
       the keys that work a button are its own, Escape and the arrows still count */
    if (stopKey.contains(e.target) && (e.type !== 'keydown' || /^(Enter| |Tab)$/.test(e.key))) return;
    if (e.type === 'wheel' && (performance.now() - t0 < 900 || Math.abs(e.deltaY) + Math.abs(e.deltaX) < 4)) return;
    if (e.type === 'keydown' && (e.repeat || e.ctrlKey || e.metaKey || e.altKey || /^(Shift|Control|Alt|AltGraph|Meta|CapsLock|F\d+|Audio.*|Media.*|Unidentified)$/.test(e.key))) return;
    stop();
    /* A press that means "enough" must not also open whatever it landed on:
       the nav has just come back under the finger. */
    if (e.type === 'pointerdown' || e.type === 'touchstart') {
      var eat = function (c) { if (c.isTrusted) { c.preventDefault(); c.stopPropagation(); } done(); };
      var done = function () { clearTimeout(late); removeEventListener('click', eat, true); }, late = setTimeout(done, 700);
      addEventListener('click', eat, true);
    }
  }
  function stir() { root.classList.remove('sw-idle'); clearTimeout(idleT); idleT = setTimeout(function () { root.classList.add('sw-idle'); }, 2200); }

  stopKey.addEventListener('click', function () { stop(); });
  doors.forEach(function (b) { b.addEventListener('click', start); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
  addEventListener('pagehide', function () { stop(); });
  ACI.on('fx', function () { if (ACI.rm()) stop(); });
  /* P, but only with the Remote in your hand: the page keeps its keyboard */
  document.addEventListener('keydown', function (e) {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'p' && e.key !== 'P')) return;
    try { if (!$('#remote').matches(':popover-open')) return; } catch (x) { return; }
    e.preventDefault(); start();
  });
  /* for tuning: __aciShow(12) starts at cue 12 */
  window.__aciShow = function (n) { start(); clearTimeout(timer); at = n || 0; next(); return cues.length; };
})();
