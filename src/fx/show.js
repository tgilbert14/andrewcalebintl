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
  /* The hero's Play key and the small one that follows the visitor down the
     page. src/shared/playkey.js draws both and gives a press its answer;
     this file says what they play, what they are called, and when the small
     one is on show. PK is null if that script never arrived: the keys are
     then plain buttons, and everything below still runs.
     played: the tape has been played this visit (sessionStorage aci_toured).
     seen: the hero's key is on screen. */
  var PK = ACI.playKey || null, key = $('#heroPlay'), mini = $('#playMini');
  var played = ACI.store.get('aci_toured') === '1', seen = true;
  root.classList.add('sw-can');
  if (played) root.classList.add('sw-played');

  /* ---------- the lower third ---------- */
  var ui = document.createElement('div');
  ui.className = 'sw'; ui.setAttribute('role', 'region'); ui.setAttribute('aria-label', 'Showtime');
  /* Stop carries the time left on this side, so nobody has to guess whether
     they sat down for one minute or five. The ask key is only there for the
     last card: the show ends on a question and that is where the answer goes. */
  /* Stop first in the markup: it holds the focus from the first frame, and
     one Tab from it is the ask key when the last card brings it up. */
  ui.innerHTML = '<button type="button" class="sw-stop" aria-label="Stop the show"><i aria-hidden="true"></i><span>Stop</span><em aria-hidden="true"></em></button>' +
    '<div class="sw-cap" aria-live="polite"><small></small><b></b></div>' +
    '<div class="sw-bar" aria-hidden="true"><i></i></div>';
  var cap = ui.querySelector('.sw-cap'), bar = ui.querySelector('.sw-bar i'), stopKey = ui.querySelector('.sw-stop'), pops = 'popover' in ui;
  var clock = stopKey.querySelector('em'), endAt = 0, clockT = 0, asking = false;
  function est(c) { return c.d + (c.cap || c.d > 0.4 || !c.d ? 0 : 1.2); } /* a bare trip runs 0.85 to 1.9 s; the clock corrects itself at every cue */
  function tick() {
    var s = Math.max(0, Math.round((endAt - performance.now()) / 1000));
    clock.textContent = Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60;
  }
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
  /* A move inside the channel we are already on: no static, no new number */
  function slide(sel) { return function () { return ACI.travel($(sel)); }; }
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
     grid: sixteenths the cut is rounded to, 8 = half a bar.
     to, as: the cue opens a stop: the element it lands on, and what the
     Continue key calls it.
     gl: the cue needs a tube lit (1: a 3D picture that runs behind the page,
     2: the cabinet's, which starts on a press). runtime() and the Stop clock read it. */
  function write() {
    var globe = function () { return !!(ACI.globe && ACI.globe.ready()); };
    var wall = function () { return !!(ACI.feeds && ACI.feeds.ready()); };
    var tube = function () { return wall() && ACI.feeds.open(); };
    var cab = function () { return !!(ACI.arcade && ACI.arcade.ready()); };
    /* The pitch, in the order a stranger needs it: who, what, how, who you
       would be dealing with, how to reach us. The page says it to the eye;
       k and cap say it to a screen reader. The toys get one beat each, and
       the last stop is the ask, the page's own Make Contact, held ten seconds:
       long enough to read it and decide before the tape turns over. About 84 s. */
    return [
      { to: '#top', as: 'Signal', when: function () { return scrollY > 4; }, run: go('#top'), d: 0 },
      { d: 4.4, k: 'Andrew Caleb International', cap: 'An international prospecting company. Go anywhere, meet anyone.' },

      { to: '#fleetFrame', as: 'Fleet', run: go('#fleetFrame'), d: 0.2 },
      { d: 2.6, k: 'Go anywhere', cap: 'Pick a place. We go, we look, we come back with names.' },
      { run: function () { if (globe()) ACI.globe.fly(47, -19); else flat(47, -19); }, d: 4.6, k: 'Fleet simulation', cap: 'Point at the map and the nearest station answers.' },

      { to: '#ethos', as: 'What we do', run: function () { if (ACI.globe) ACI.globe.close(); return go('#ethos')(); }, d: 0.2 },
      { d: 4.2, k: 'What we do', cap: 'You name the target. We name the holder and the terms.' },
      { to: '.work-run', as: 'How it runs', when: function () { return !!$('.work-run'); }, run: slide('.work-run'), d: 3.8, k: 'How an engagement runs', cap: 'The brief. The sweep. The findings. The close.' },

      { to: '.monitors', as: 'Ventures', run: go('.monitors'), d: 0.2 },
      { d: 2.4, k: 'Ventures', cap: 'One is on the air. The rest are warming up.' },
      { when: wall, gl: 1, run: function () { say(); ACI.feeds.tune(0); setTimeout(raise, 60); setTimeout(raise, 900); }, d: 4.4 },
      { when: tube, gl: 1, run: function () { ACI.feeds.shut(); }, d: 1.4 },

      { to: '#opFeed', as: 'The Operator', run: go('#opFeed'), d: 0.2 },
      { d: 3.6, k: 'The Operator', cap: 'The call you make when the opportunity is real but the path to it is not.' },
      { run: function () { $('#opFeed').click(); }, d: 2.2, grid: 4 },

      /* have the cabinet's tubes hot by the time we get there; a cabinet
         with no tubes must not cost us the trip */
      { to: '.tape-card', as: 'Contact', run: function () { try { if (ACI.arcade && ACI.arcade.warm) ACI.arcade.warm(); } catch (e) {} return go('.tape-card')(); }, d: 0.2 },
      { d: 3, k: 'Transmission', cap: 'One message is enough. All transmissions answered.' },

      { to: '.tt-set', as: 'ACI Text', run: go('.tt-set'), d: 0.2 },
      { d: 2, k: 'ACI Text', cap: 'The company pages, broadcast the 1986 way.' },
      { run: function () { owed = ['2', '0', '0']; dial('2')(); }, d: 0.55, grid: 4 },
      { run: dial('0'), d: 0.55, grid: 4 },
      { run: dial('0'), d: 4.2, k: 'Page 200', cap: 'Capabilities. These pages are the paperwork.' },

      { to: '#dkStage', as: 'Radio', run: go('#dkStage'), d: 0.2 },
      { d: 2.8, k: 'Skywave 99.9', cap: 'The station\'s own records, all night.' },
      { run: function () { if (!ACI.radio.index() || ACI.radio.index() !== rec) return; press($('#dkNext')); setTimeout(function () { if (on) say('Next record', record()); }, 500); }, d: 5 },

      { to: '#arStage', as: 'Arcade', when: cab, gl: 2, run: go('#arStage'), d: 0.2 },
      { when: cab, gl: 2, run: function () { ACI.arcade.demo(true); }, d: 8, k: 'Night Courier', cap: 'The cabinet has the stick.' },

      { to: '.foot-cta', as: 'Finale', run: function () { if (ACI.arcade) ACI.arcade.demo(false); return go($('.foot-cta') ? '.foot-cta' : '.footer')(); }, d: 0.4 },
      { d: 10, k: 'The line is open', cap: 'Make contact now, or stay for Side B.', ask: true },
      { d: 1.2, run: function () { say(); } },
      { as: 'Side B', d: 0, run: flip }
    ];
  }
  function flip() {
    ACI.store.set('aci_play', String(Date.now())); /* src/flip/flip.js presses Play over there */
    var a = $('.footer a.flip');
    stop(true);
    if (a) a.click();
  }

  /* ---------- the Play key ---------- */
  /* The number on the key is this side's running time on this machine: the
     sheet's own estimate (est, which the Stop clock starts from) without the
     cues whose tubes cannot light here, to the nearest ten seconds. Nobody
     types it in: the markup's figure is only what stands there until this
     has run. */
  function tubes() {
    var G = ACI.GL, sup = G && G.supported;
    return [true, !!(sup && G.supported()), !!(sup && G.supported(true))];
  }
  function runtime() {
    var can = tubes();
    var s = write().reduce(function (t, c) { return can[c.gl || 0] ? t + est(c) : t; }, 0);
    return Math.max(10, Math.round(s / 10) * 10);
  }
  /* What the keys say, in the lettering and to a reader. Three cases for the
     hero's: the tour; the tour again (and the key turns quiet: its offer has
     been taken up, the ask is Make Contact now); and, with motion off, the
     radio, quiet while the radio is on. playkey.js never touches aria-label. */
  function name() {
    if (!key) return;
    var still = ACI.rm(), n = runtime(), tour = (String(n).charAt(0) === '8' ? 'an ' : 'a ') + n + ' second hands-free tour';
    var title = still ? 'Play the radio' : played ? 'Play it again' : 'Play the whole tape';
    key.setAttribute('aria-label', still ? 'Play the radio: sound on, ACI Skywave 99.9 FM' : title + ': ' + tour + ' of both sides, sound on');
    if (mini) mini.setAttribute('aria-label', 'Play the whole tape: ' + tour + ', sound on');
    if (!PK) { key.textContent = title; return; }
    PK.text(key, title, still ? 'Sound on \u00B7 Skywave 99.9 FM' : n + ' seconds \u00B7 sound on \u00B7 hands free');
    PK.text(mini, 'Play the tape', n + ' sec \u00B7 sound on');
    PK.spent(key, still ? ACI.radio.on() : played);
  }
  /* The small key stands in the chrome (html.sw-dock) only while the hero's
     is out of sight, the tape is unplayed, nothing is rolling and motion is
     on. A round key on a narrower screen goes unlabelled: a tag would lie
     across the copy, and a lit play key needs no telling. */
  function dock() {
    var want = !!mini && !!PK && !seen && !played && !on && !ACI.rm();
    root.classList.toggle('sw-dock', want);
  }
  /* The observer was first asked while the key was still display: none (it
     is not on show until sw-can, above), so its first word can be a stale
     "no". A "no" is checked against where the key actually is. */
  function inFrame() { var r = key.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < innerHeight; }
  /* The hero's key is two doors: the tour, or with motion off, when there is
     no tour, the radio, through the radio's own switch and inside the press. */
  function door() { if (ACI.rm()) ACI.radio.set(true); else start(); }

  /* ---------- Continue ---------- */
  /* A hand on the wheel stops the show; it need not end it. heldAt is the cue
     the show was on. Continue goes to the first stop they have not had yet:
     past the one it was stopped at, and past anything they have scrolled down
     to by themselves. The key says which, so it is never a surprise. */
  var goOn = $('#goOn'), heldAt = -1, hushT = 0, upNext = -1, rec = -1, stoppedAt = 0, lookT = 0;
  function look() {
    lookT = 0;
    if (heldAt < 0) return;
    var from = 0, i, el;
    for (i = 0; i < cues.length; i++) {
      if (!cues[i].to || !(el = $(cues[i].to))) continue;
      if (i < heldAt || (i === heldAt && i === 0) || el.getBoundingClientRect().top < innerHeight * 0.6) from = i;
    }
    for (i = from + 1; i < cues.length; i++) {
      if (cues[i].as && lit[cues[i].gl || 0] && (cues[i].gl !== 2 || cues[i].when())) break;
    }
    if (i === upNext || i >= cues.length) return;
    upNext = i;
    goOn.querySelector('em').textContent = cues[i].as;
    goOn.setAttribute('aria-label', 'Continue the tour. Next: ' + cues[i].as);
  }
  function peek() { if (!lookT) lookT = setTimeout(look, 150); }
  function hold(cue) { /* -1: nothing to pick up */
    if (!goOn) return;
    heldAt = cue; upNext = -1;
    removeEventListener('scroll', peek);
    if (cue >= 0) { look(); addEventListener('scroll', peek, { passive: true }); }
    root.classList.toggle('sw-held', cue >= 0);
  }
  addEventListener('pageshow', function (e) { if (e.persisted && !on) ACI.desk.hush(false); });
  if (goOn) goOn.addEventListener('click', function () {
    if (performance.now() - stoppedAt < 600) return; /* the second half of a double press on Stop, which stood here */
    look();
    var i = upNext;
    if (i < 0) return;
    if (cues[i].to) start(i); else { hold(-1); flip(); }
  });

  /* ---------- the projectionist ---------- */
  var lit = [true]; /* which cues' tubes can light here, for the clock: it counts what the key promised */
  function next() {
    if (!on) return;
    var c = cues[at++];
    if (!c) return stop();
    if (c.when && !c.when()) { done += c.d; next(); return; }
    var trip = 0, left = est(c);
    for (var j = at; j < cues.length; j++) if (lit[cues[j].gl || 0]) left += est(cues[j]);
    endAt = performance.now() + left * 1000; tick();
    try { trip = c.run && c.run() || 0; } catch (e) { if (ACI.GL) ACI.GL.oops('show', e); } /* a cue that fails is in the logbook; the show goes on to the next */
    if (!on) return; /* the last cue leaves the building */
    asking = !!c.ask;
    if (c.cap) say(c.k, c.cap);
    var ms = ACI.radio.beatIn(trip + c.d * 1000, c.grid || (cues[at] && cues[at].to ? 16 : 8)); /* a move to the next stop leaves on a bar line, a cut within one on the half */
    done += c.d + (c.cap || !trip ? 0 : 1.2);
    bar.style.transitionDuration = Math.round(ms) + 'ms';
    bar.style.transform = 'scaleX(' + Math.min(1, done / total).toFixed(4) + ')';
    clearTimeout(timer); timer = setTimeout(next, ms);
  }
  function start(from) { /* from: the cue Continue picks up at; a press on a Play key hands over its event instead */
    if (on || ACI.rm()) return;
    from = from > 0 ? from : 0;
    hold(-1);
    on = true; at = from; done = 0; t0 = performance.now(); owed = null;
    /* The tour's soundtrack is the station's first record, the recording.
       Continue never changes the record; the deck stop puts the next one on
       once a tour, and only when the recording could not be had. */
    if (!from) { ACI.radio.feature(); rec = ACI.radio.index(); }
    /* the key stays down for as long as what it started lasts; it is seen
       to land, then clears the title shot. The small one leaves the chrome. */
    if (PK && key) { PK.latch(key, true); PK.gone(key, true); }
    dock();
    cues = write();
    lit = tubes();
    var sum = function (s, c) { return lit[c.gl || 0] ? s + est(c) : s; };
    total = cues.reduce(sum, 0); done = cues.slice(0, from).reduce(sum, 0);
    endAt = performance.now() + (total - done) * 1000; tick();
    clearInterval(clockT); clockT = setInterval(tick, 500);
    try { $('#remote').hidePopover(); } catch (e) {}
    /* Inside their gesture, or it would be a silent film. Continue is not a
       sound door: a record that is on plays straight through, and one they
       turned off stays off. */
    if (!from || ACI.store.get('aci_audio') === '1') { ACI.store.set('aci_audio', '1'); if (!ACI.radio.on()) ACI.radio.set(true); }
    /* the tour is the music and nothing else: once the key has landed, no clicks, dials or effects */
    clearTimeout(hushT); hushT = setTimeout(function () { if (on) ACI.desk.hush(true); }, from ? 0 : 650);
    root.classList.add('sw-on');
    document.body.appendChild(ui); raise();
    bar.style.transition = 'none'; bar.style.transform = 'scaleX(' + (done / total).toFixed(4) + ')'; void bar.offsetWidth; bar.style.transition = '';
    try { stopKey.focus({ preventScroll: true }); } catch (e) {}
    try { navigator.wakeLock.request('screen').then(function (l) { if (on) lock = l; else l.release(); }, function () {}); } catch (e) {}
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { addEventListener(n, hand, { capture: true, passive: true }); });
    addEventListener('pointermove', stir, { passive: true }); stir();
    ACI.emit('show', true);
    timer = setTimeout(next, from ? 60 : 350);
  }
  /* Leaves the page exactly where it is, minus whatever the show left running */
  function stop(leaving) {
    if (!on) return;
    on = false; clearTimeout(hushT); if (!leaving) ACI.desk.hush(false); clearTimeout(timer); clearTimeout(capT); clearTimeout(idleT); clearInterval(clockT);
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(function (n) { removeEventListener(n, hand, true); });
    removeEventListener('pointermove', stir);
    ACI.halt();
    if (ACI.feeds) ACI.feeds.shut();
    if (ACI.arcade) ACI.arcade.demo(false);
    if (ACI.globe && !leaving) ACI.globe.close();
    (owed || []).forEach(function (n) { var b = $('.tt-keys [data-d="' + n + '"]'); if (b) b.click(); }); owed = null; /* no half-dialled page */
    /* the channel number sat the show out: it does not walk on now for a stop the tape never reached */
    var num = $('#chlabel'); if (num) num.classList.remove('on');
    root.classList.remove('sw-on', 'sw-idle'); say();
    var held = ui.contains(document.activeElement); /* the Stop key had the keyboard */
    if (pops) try { ui.hidePopover(); } catch (e) {}
    ui.remove();
    if (lock) { try { lock.release(); } catch (e) {} lock = null; }
    /* The tape has been played. The key comes back up, quiet, as "Play it
       again"; Make Contact takes the amber (html.sw-played, show.css); the
       small key has done its job for this visit. */
    played = true; ACI.store.set('aci_toured', '1'); root.classList.add('sw-played');
    if (PK && key) { PK.gone(key, false); PK.latch(key, false); }
    name(); dock();
    stoppedAt = performance.now();
    if (!leaving) hold(Math.max(0, at - 1));
    /* A keyboard's place went with the Stop key. It is handed to Continue,
       instead of being dropped at the top of the document. */
    if (held && !leaving && (goOn || key)) try { (goOn || key).focus({ preventScroll: true }); } catch (e) {}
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
    /* The last stop asks one thing. A press on the page's own way to the desk
       (its Make Contact key, the address under it) is the answer, not "enough":
       the show steps aside and the link's own click does the rest. */
    var answer = asking && (e.type === 'pointerdown' || e.type === 'touchstart') && e.target.closest && e.target.closest('a[href="#contact"], .foot-cta a');
    stop();
    if (answer) return;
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
  doors.forEach(function (b) { b.addEventListener('click', b === key ? door : function () { start(); }); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); });
  addEventListener('pagehide', function () { stop(); });
  /* motion went off or came back: the tour stops, and the key changes doors */
  ACI.on('fx', function () { if (ACI.rm()) stop(); name(); dock(); });
  ACI.on('radio', function () { if (ACI.rm()) name(); });
  if (PK && key) PK.onView(key, function (v) { seen = v || inFrame(); dock(); });
  name(); dock();
  /* P, but only with the Remote in your hand: the page keeps its keyboard.
     It is the handset's own Play key, pressed: one click, so the picture
     answers as it does for a finger. */
  document.addEventListener('keydown', function (e) {
    if (e.repeat || e.altKey || e.ctrlKey || e.metaKey || (e.key !== 'p' && e.key !== 'P')) return;
    try { if (!$('#remote').matches(':popover-open')) return; } catch (x) { return; }
    e.preventDefault();
    if (on || ACI.rm()) return;
    var k = $('#remote .sw-go');
    if (k) press(k); else start();
  });
  /* for tuning: __aciShow(12) starts at cue 12 */
  var jump = function (n) { start(); clearTimeout(timer); at = n || 0; next(); return cues.length; };
  if (ACI.GL && ACI.GL.hook) ACI.GL.hook('show', jump, '__aciShow');
})();
