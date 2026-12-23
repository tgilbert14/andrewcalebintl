/* ============================================================
   THE PLAY KEY (ACI.playKey). The script half of src/shared/playkey.css,
   inlined on both sides after the markup and before any page script.

   It dresses the page's own Play buttons as the medallion and never
   replaces one: the id, the listeners, aria-label and aria-pressed stay
   where the page put them, so every press still goes to the page's own
   handler. What this file owns is the look, the pointer's approach, the
   press and its answer (PLAY printed on the picture, a tracking bar, a
   buzz, the deck's clunk), the countdown lamp, and resting the key when
   nobody can see it.

   In the markup:
     <button class="pk pk--stack" data-pk-title="Play the whole tape"
             data-pk-line="90 seconds &middot; sound on">Play the whole tape</button>
   Every .pk in the document is dressed when this script runs. The words
   inside the button are what a page without script shows; data-pk-title
   (default: those words) and data-pk-line become the lockup. A button that
   already holds a .pk-text (with a .pk-title and perhaps a .pk-line in it)
   keeps it untouched and only gains the medallion in front of it: that is
   the form for a title another script writes into.
     data-pk="count floor nopool noshade nostamp dry"   options, any of:
        count     build the countdown dial and lamp (see count())
        floor     light on the floor under the key
        nopool    without the amber pool        noshade   without the dark ground
        nostamp   a press prints nothing on the picture
        dry       the clunk without the transport (roll: false)
     data-pk-for="ID"       on a .pk--mini: a press on it presses that key
     data-pk-tag="(query)"  on a .pk--mini: wear the label as a tag (.pk--tag)
                            while the media query matches
     data-pk-echo           on any other button that plays the tape: its
                            click gets the same answer ("nostamp", "roll")

   ACI.playKey:
     dress(button, options)      the same, from script; options are
                                 {title, line, form, count, floor, pool,
                                 shade, stamp, roll, for, tag}
     scan()                      dress every .pk not yet dressed
     form(button, name)          'stack' | 'row' | 'compact' | 'mini'
     text(button, title, line)   rewrite the lockup (null leaves a part alone)
     latch(button, on)           hold the key down, or let it up
     spent(button, on)           the tape has been played
     gone(button, on)            the key leaves the picture after its press
     count(button, left, total)  the lamp shows `left` seconds of `total`;
                                 count(button, null) puts it out
     near(button)                0..1, how close the mouse is
     onNear(button, fn)          fn(n, button) whenever that changes
     onView(button, fn)          fn(inView, button) as it enters or leaves the screen
     stamp()                     print PLAY on the picture, nothing else
     mirror(mini, main)          a press on mini presses main (data-pk-for)
     tag(button, ms)             show a tagged mini's label for ms (4 s)
     echo(button, options)       give another button the answer (data-pk-echo)
     still()                     motion is off (html.rm or the OS setting)
     REACH, PRESS_MS, SEEN_MS, TAG_MS
   html.pk-first is kept by this file: set while a lockup that is neither
   spent nor gone is on screen.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI = window.ACI || {};
  var doc = document, root = doc.documentElement;

  /* REACH     px from the tube at which a mouse starts to count as near
     PRESS_MS  how long a click holds the key down, and PLAY on the picture,
               unless the page takes the latch
     SEEN_MS   how long a pressed key stays on screen before .pk-gone fades
               it (the delay in playkey.css; here for pages that time to it)
     TAG_MS    how long a tagged mini shows its label when asked */
  var REACH = 260, PRESS_MS = 1400, SEEN_MS = 340, TAG_MS = 4000;
  var FORMS = ['stack', 'row', 'compact', 'mini'];

  function media(q) { try { return window.matchMedia ? window.matchMedia(q) : null; } catch (e) { return null; } }
  var calm = media('(prefers-reduced-motion: reduce)');
  function still() { return root.classList.contains('rm') || !!(calm && calm.matches); }
  /* a page's callback must not take the key down with it */
  function call(fn, a, b) {
    try { fn(a, b); } catch (e) {
      var G = ACI.GL;
      if (G && G.oops) G.oops('playkey', e); else if (window.console) console.warn('[aci] playkey: ' + (e && e.message || e));
    }
  }
  function el(tag, cls) { var n = doc.createElement(tag); n.className = cls; return n; }

  /* ---------- the medallion ---------- */
  /* Units are percent of the part's own radius. Six teeth of a cassette
     hub; sixty hairlines, every fifth one longer. */
  function teeth() {
    for (var s = '', i = 0; i < 6; i++) s += '<rect x="-2.6" y="-45" width="5.2" height="7.5" rx="1.6" transform="rotate(' + i * 60 + ')"/>';
    return s;
  }
  function ticks() {
    for (var s = '', i = 0; i < 60; i++) s += '<line x1="0" y1="-49" x2="0" y2="' + (i % 5 ? -47.4 : -45.6) + '" transform="rotate(' + i * 6 + ')"/>';
    return s;
  }
  function medallion(o) {
    return (o.shade ? '<span class="pk-shade"></span>' : '') +
      (o.floor ? '<span class="pk-floor"></span>' : '') +
      (o.pool ? '<span class="pk-pool"></span>' : '') +
      (o.count ? '<svg class="pk-dial" viewBox="-50 -50 100 100" focusable="false"><g stroke="#fff" stroke-width=".7" stroke-linecap="round">' + ticks() + '</g></svg><span class="pk-lamp"></span>' : '') +
      '<span class="pk-reel"><svg viewBox="-50 -50 100 100" focusable="false"><g fill="#eef1f8">' + teeth() + '</g></svg></span>' +
      '<span class="pk-ring"></span><span class="pk-comet"></span>' +
      '<span class="pk-key"><span class="pk-edge"></span><span class="pk-cap"><span class="pk-sheen"></span>' +
      '<svg class="pk-tri" viewBox="0 0 24 24" focusable="false"><path d="M6.5 4.6 L20 12 L6.5 19.4 Z" fill="#1a0b00" stroke="#1a0b00" stroke-width="2.6" stroke-linejoin="round"/></svg>' +
      '</span></span><span class="pk-wave"></span>';
  }
  /* A line of promises: "90 seconds \u00B7 sound on". The dots between them
     are set back (.pk-dot), and where the line has to wrap it may only do
     so after a dot: every other space is made a hard one, so no promise is
     ever cut in two. The copy only ever goes in as text. */
  function words(node, s) {
    var bits = String(s).split('\u00B7'), last = bits.length - 1, i, dot;
    node.textContent = '';
    for (i = 0; i <= last; i++) {
      node.appendChild(doc.createTextNode((i ? ' ' : '') + bits[i].replace(/^\s+|\s+$/g, '').replace(/\s+/g, '\u00A0') + (i < last ? '\u00A0' : '')));
      if (i < last) { dot = el('span', 'pk-dot'); dot.textContent = '\u00B7'; node.appendChild(dot); }
    }
  }

  /* ---------- the keys ---------- */
  var keys = [];   /* one record a dressed button: {b, o, disc, reel, comet, lamp, n, vis, down, hold, until, at, near, view} */
  function rec(b) { for (var i = 0; i < keys.length; i++) if (keys[i].b === b) return keys[i]; return null; }
  function has(k, cls) { return k.b.classList.contains(cls); }

  /* options: what the call says, else what the markup says, else the default */
  function options(b, o) {
    var said = (b.getAttribute('data-pk') || '').split(/\s+/);
    function opt(name, word, yes) { return o[name] !== undefined ? !!o[name] : said.indexOf(word) >= 0 ? yes : !yes; }
    function str(name, attr) { return o[name] != null ? o[name] : b.getAttribute(attr); }
    return {
      title: str('title', 'data-pk-title'), line: str('line', 'data-pk-line'), form: o.form,
      count: opt('count', 'count', true), floor: opt('floor', 'floor', true),
      pool: opt('pool', 'nopool', false), shade: opt('shade', 'noshade', false),
      stamp: opt('stamp', 'nostamp', false),
      roll: o.roll !== undefined ? !!o.roll : said.indexOf('dry') >= 0 ? false : null,   /* null: by form, see press() */
      main: str('for', 'data-pk-for'), tag: str('tag', 'data-pk-tag')
    };
  }

  function dress(b, o) {
    if (!b || b.nodeType !== 1) return null;
    if (rec(b)) return b;
    o = options(b, o || {});
    var disc = el('span', 'pk-disc'), text = b.querySelector('.pk-text'), title, line, k;
    disc.setAttribute('aria-hidden', 'true');
    disc.innerHTML = medallion(o);
    if (text) b.insertBefore(disc, b.firstChild);
    else {
      /* the words in the button were the fallback; they become the title unless one was given */
      text = el('span', 'pk-text'); title = el('span', 'pk-title'); line = el('span', 'pk-line');
      title.textContent = o.title != null ? o.title : b.textContent.replace(/\s+/g, ' ').replace(/^ | $/g, '');
      if (o.line) words(line, o.line);
      text.appendChild(title); text.appendChild(line);
      b.textContent = ''; b.appendChild(disc); b.appendChild(text);
    }
    b.classList.add('pk', 'pk-on');
    k = {
      b: b, o: o, disc: disc, reel: disc.querySelector('.pk-reel'), comet: disc.querySelector('.pk-comet'), lamp: disc.querySelector('.pk-lamp'),
      n: 0, vis: true, down: false, hold: false, until: 0, at: 0, near: [], view: []
    };
    keys.push(k);
    if (o.form) form(b, o.form);
    wire(k);
    if (o.tag) tagWhile(k, o.tag);
    if (io) io.observe(b);
    first();
    return b;
  }
  function scan() {
    var all = doc.querySelectorAll('.pk'), i;
    for (i = 0; i < all.length; i++) dress(all[i]);
    all = doc.querySelectorAll('[data-pk-echo]');
    for (i = 0; i < all.length; i++) echo(all[i]);
  }

  function form(b, name) {
    var k = rec(b), i;
    if (!k || FORMS.indexOf(name) < 0) return;
    for (i = 0; i < FORMS.length; i++) b.classList.toggle('pk--' + FORMS[i], FORMS[i] === name);
    if (name !== 'mini') b.classList.remove('pk--tag');
    first();
  }
  function text(b, title, line) {
    var k = rec(b), t, l, box;
    if (!k) return;
    if (title != null && (t = b.querySelector('.pk-title'))) t.textContent = title;
    if (line != null) {
      l = b.querySelector('.pk-line');
      if (!l && (box = b.querySelector('.pk-text'))) { l = el('span', 'pk-line'); box.appendChild(l); }
      if (l) words(l, line);
    }
  }

  /* ---------- speed ---------- */
  /* The reel and the highlight are CSS loops; their rate is the only thing
     script touches. With motion off there is no loop and this finds nothing. */
  function rate(node, r) {
    if (!node || !node.getAnimations) return;
    try { for (var a = node.getAnimations(), i = 0; i < a.length; i++) a[i].playbackRate = r; } catch (e) {}
  }
  function spin(k) { rate(k.reel, k.down ? 9 : 1 + 3 * k.n); rate(k.comet, k.down ? 4 : 1); }

  /* ---------- the press ---------- */
  /* Down on the frame the finger lands, by a class: :active arrives late on
     touch. .pk-hit is the ring leaving, and only a real press sets it. */
  function down(k, hit) {
    if (hit) k.b.classList.add('pk-hit');
    if (k.down) return;
    k.down = true; k.b.classList.add('pk-down'); spin(k);
  }
  function lift(k) {
    if (!k.down) return;
    k.down = false; k.b.classList.remove('pk-down', 'pk-hit'); spin(k);
  }
  /* Let go a moment late: on touch the pointer leaves just before the
     click arrives, and the cap must not bob up between the two. A click
     that did come holds the key itself (k.until). */
  function soon(k) { setTimeout(function () { if (!k.hold && !k.until) lift(k); }, 120); }

  var via = null;   /* the mini whose press is being passed on, while main.click() runs */
  function target(k) { var m = k.o.main; return typeof m === 'string' ? doc.getElementById(m) : m || null; }
  function press(k) {
    var relayed = !!via, main = target(k);
    down(k, true);
    clearTimeout(k.until);
    k.until = setTimeout(function () { k.until = 0; if (!k.hold) lift(k); }, PRESS_MS);
    if (main && main !== k.b) {
      /* one handler: the main key's own. If it is one of ours it answers
         (dry, because a mini asked); if it is not, this key does. */
      via = k;
      try { main.click(); } finally { via = null; }
      if (rec(main)) return;
    }
    answer(k.o.stamp, relayed ? false : k.o.roll !== null ? k.o.roll : !has(k, 'pk--mini'));
  }
  function wire(k) {
    var b = k.b, go = function () { soon(k); };
    b.addEventListener('pointerdown', function (e) { if (!e.button) down(k, true); });
    b.addEventListener('keydown', function (e) { if (!e.repeat && (e.key === 'Enter' || e.key === ' ')) down(k, true); });
    b.addEventListener('pointerup', go); b.addEventListener('pointerleave', go); b.addEventListener('pointercancel', go);
    b.addEventListener('keyup', go); b.addEventListener('blur', go);
    b.addEventListener('click', function () { press(k); });
  }
  function latch(b, on) {
    var k = rec(b);
    if (!k) return;
    k.hold = !!on;
    if (on) down(k, false);
    else { clearTimeout(k.until); k.until = 0; lift(k); }
  }

  /* ---------- the answer ---------- */
  /* PLAY and the tracking bar are made the first time they are needed and
     kept. The stamp is lit by a class and put out by a timer, so it shows
     with motion off too; the bar is a loop and only runs with motion on. */
  var stampEl = null, rollEl = null, stampT = 0, rollT = 0, answered = 0;
  function stamp() {
    if (!doc.body) return;
    if (!stampEl) {
      stampEl = el('div', 'pk-stamp'); stampEl.setAttribute('aria-hidden', 'true');
      stampEl.appendChild(doc.createTextNode('Play')); stampEl.appendChild(el('span', 'pk-arrow'));
      rollEl = el('div', 'pk-roll'); rollEl.setAttribute('aria-hidden', 'true');
      doc.body.appendChild(rollEl); doc.body.appendChild(stampEl);
    }
    stampEl.classList.add('pk-lit');
    clearTimeout(stampT); stampT = setTimeout(function () { stampEl.classList.remove('pk-lit'); }, PRESS_MS);
    if (still() || rollT) return;
    rollEl.classList.add('pk-run');
    rollT = setTimeout(function () { rollT = 0; rollEl.classList.remove('pk-run'); }, 800);
  }
  function answer(print, roll) {
    var now = Date.now(), act = navigator.userActivation;
    if (now - answered < 400) return;   /* a double click is one press */
    answered = now;
    if (print) stamp();
    /* a buzz under the thumb, where the phone has one and the press is a real one */
    try { if (navigator.vibrate && (!act || act.isActive)) navigator.vibrate([8, 40, 14]); } catch (e) {}
    /* The clunk. On a zero-delay timer, so the page's own handler (which
       runs after this one, in the same click) has opened the desk first.
       The desk keeps quiet unless the listener has chosen sound. */
    setTimeout(function () {
      try { var d = ACI.desk; if (d && d.ui) d.ui('play', { roll: !!roll }); } catch (e) {}
    }, 0);
  }
  var echoes = [];   /* the other buttons that already give the answer */
  function echo(b, o) {
    if (!b || b.nodeType !== 1 || echoes.indexOf(b) >= 0) return;
    var said = (b.getAttribute('data-pk-echo') || '').split(/\s+/);
    o = o || {};
    echoes.push(b);
    b.addEventListener('click', function () {
      answer(o.stamp !== undefined ? !!o.stamp : said.indexOf('nostamp') < 0, o.roll !== undefined ? !!o.roll : said.indexOf('roll') >= 0);
    });
  }

  /* ---------- the mini ---------- */
  function mirror(mini, main) { var k = rec(mini); if (k) k.o.main = main; }
  function tagWhile(k, q) {
    var m = media(q), set = function () { k.b.classList.toggle('pk--tag', m.matches && has(k, 'pk--mini')); };
    if (!m) return;
    set();
    if (m.addEventListener) m.addEventListener('change', set); else if (m.addListener) m.addListener(set);
  }
  function tag(b, ms) {
    var k = rec(b);
    if (!k) return;
    b.classList.add('pk-new');
    clearTimeout(k.tagT); k.tagT = setTimeout(function () { b.classList.remove('pk-new'); }, ms > 0 ? ms : TAG_MS);
  }

  /* ---------- the countdown lamp ---------- */
  /* The lamp stands where the clock says: at the top with all of `total`
     left, once round by zero. It travels to each reading over the time
     since the last one, aimed that far ahead, so it walks at the clock's
     pace whether the page calls every frame or once a second, and stops
     within one call of the clock stopping. A first call, or one after a
     pause of 1.5 s or more, is drawn where it is with no travel. Style
     writes only. */
  function count(b, left, total) {
    var k = rec(b), now, dt;
    if (!k || !k.lamp) return;
    if (left == null || still()) { b.classList.remove('pk-count'); k.at = 0; return; }
    total = total > 0 ? total : 5;
    now = Date.now(); dt = k.at && now - k.at < 1500 ? Math.min(1000, Math.max(0, now - k.at)) : 0; k.at = now;
    left = Math.min(total, Math.max(0, left - dt / 1000));
    k.lamp.style.transitionDuration = dt + 'ms';
    k.lamp.style.transform = 'rotate(' + (360 * (1 - left / total)).toFixed(1) + 'deg)';
    b.classList.add('pk-count');
  }

  /* ---------- seen, and first ---------- */
  /* html.pk-first: a lockup that still has something to offer is on
     screen, and the rest of the chrome keeps its amber to itself. */
  var isFirst = false;
  function first() {
    for (var on = false, i = 0, k; i < keys.length && !on; i++) {
      k = keys[i];
      on = k.vis && !has(k, 'pk--mini') && !has(k, 'pk-spent') && !has(k, 'pk-gone');
    }
    if (on !== isFirst) { isFirst = on; root.classList.toggle('pk-first', on); }
  }
  /* loops run only where they can be seen: on screen, in a tab that is showing */
  function rest(k) { k.b.classList.toggle('pk-off', !k.vis || doc.hidden); }
  /* A key is taken to be on screen until the observer says otherwise (it
     reports within a frame of being asked). display: none counts as off. */
  var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (es) {
    for (var i = 0, k, v, j; i < es.length; i++) {
      k = rec(es[i].target); v = es[i].isIntersecting;
      if (!k || (k.known && v === k.vis)) continue;
      k.known = true; k.vis = v; rest(k);
      if (!v && k.n) setNear(k, 0);
      for (j = 0; j < k.view.length; j++) call(k.view[j], v, k.b);
    }
    first();
  }) : null;
  doc.addEventListener('visibilitychange', function () { for (var i = 0; i < keys.length; i++) rest(keys[i]); });
  function onView(b, fn) {
    var k = rec(b);
    if (!k || typeof fn !== 'function') return;
    k.view.push(fn);
    if (k.known || !io) call(fn, k.vis, b);
  }
  function flag(cls) {
    return function (b, on) { var k = rec(b); if (k) { b.classList.toggle(cls, !!on); first(); } };
  }

  /* ---------- the approach ---------- */
  /* Mice only. How near the pointer is to each key, 0..1, as one custom
     property: the cap lifts toward it, the pool comes up, the reel picks up
     speed. One listener; one pass of reads and then one of writes a frame,
     and no frame at all unless the mouse has moved. With motion off the
     key answers hover, focus and the press, and this stands down: it asks
     for a frame only if a key was left lifted (warm) when motion went off. */
  var px = 0, py = 0, raf = 0, inside = false, warm = false;
  function setNear(k, n) {
    k.n = n;
    k.b.style.setProperty('--pk-near', n.toFixed(2));
    k.b.classList.toggle('pk-near', n > 0.5);
    if (!k.down) spin(k);
    for (var i = 0; i < k.near.length; i++) call(k.near[i], n, k.b);
  }
  function step() {
    raf = 0;
    var got = [], live = inside && !still(), i, k, r, dx, dy, n;
    for (i = 0; i < keys.length; i++) {
      k = keys[i]; n = 0;
      if (live && k.vis) {
        r = k.disc.getBoundingClientRect();
        if (r.width) {   /* zero when the key is not on show */
          dx = px - (r.left + r.width / 2); dy = py - (r.top + r.height / 2);
          n = 1 - (Math.sqrt(dx * dx + dy * dy) - r.width / 2) / REACH;
          n = n < 0 ? 0 : n > 1 ? 1 : n;
        }
      }
      got.push(n);
    }
    for (i = 0; i < keys.length; i++) {
      k = keys[i]; n = got[i];
      /* a hundredth is below what the eye sees; the two ends are always reached */
      if (n === k.n || (Math.abs(n - k.n) < 0.01 && n > 0 && n < 1)) continue;
      setNear(k, n);
    }
    for (warm = false, i = 0; i < keys.length; i++) if (keys[i].n) warm = true;
  }
  function ask() { if (!raf) raf = requestAnimationFrame(step); }
  var mouse = media('(any-pointer: fine)');
  if (mouse && mouse.matches && window.PointerEvent) {
    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'mouse') return;
      px = e.clientX; py = e.clientY; inside = true;
      if (warm || !still()) ask();
    }, { passive: true });
    /* the mouse has left the window: nobody is near any more */
    root.addEventListener('pointerleave', function () { if (inside) { inside = false; if (warm) ask(); } });
  }
  function onNear(b, fn) { var k = rec(b); if (k && typeof fn === 'function') k.near.push(fn); }

  ACI.playKey = {
    dress: dress, scan: scan, form: form, text: text,
    latch: latch, spent: flag('pk-spent'), gone: flag('pk-gone'),
    count: count, near: function (b) { var k = rec(b); return k ? k.n : 0; }, onNear: onNear, onView: onView,
    stamp: stamp, mirror: mirror, tag: tag, echo: echo, still: still,
    REACH: REACH, PRESS_MS: PRESS_MS, SEEN_MS: SEEN_MS, TAG_MS: TAG_MS
  };
  scan();
})();
