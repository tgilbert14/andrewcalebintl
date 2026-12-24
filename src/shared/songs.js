/* ============================================================
   THE SONG KEY (ACI.songKeys): another song, from anywhere on the tape.
   One small key beside the radio's, there only while the radio is on. A
   press puts the next song on and shows the list for a moment, so a song
   can also be picked by name; a mouse resting on the key shows the list and
   changes nothing. Neither stops the tour or takes the wheel. Headphones
   and a phone's own player can skip as well (Media Session).

     var keys = ACI.songKeys({ on: fn, at: fn, tune: fn(i) });
     keys.key(host, before)   put a key in a row, ahead of `before`
     keys.sync()              the radio went on or off, or the song changed
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, SONG = ACI && ACI.desk && ACI.desk.song;
  if (!SONG) return;
  var names = SONG.defs.map(function (d) { return /"(.*?)"/.exec(d.title)[1]; });
  ACI.songKeys = function (o) {
    var all = [], MS = navigator.mediaSession;
    function put(i) { if (o.on()) o.tune(i); }
    function skip(d) { put(d < 0 ? SONG.prev() : SONG.next()); }
    function key(host, before) {
      var el = document.createElement('div'), t = 0;
      el.className = 'sk'; el.hidden = true;
      el.innerHTML = '<button type="button" class="audio-btn sk-key"><i aria-hidden="true"></i><span>Next song</span></button><div class="sk-list" role="group" aria-label="Songs"></div>';
      var btn = el.firstChild, list = el.lastChild;
      function show(v, ms) {
        clearTimeout(t); el.classList.toggle('open', v);
        if (v && ms) t = setTimeout(function () { show(false); }, ms);
      }
      names.forEach(function (n, i) {
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = n;
        b.addEventListener('click', function () { if (i !== o.at()) put(i); show(true, 1400); });
        list.appendChild(b);
      });
      btn.addEventListener('click', function () { skip(1); show(true, 4000); });
      el.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { clearTimeout(t); t = setTimeout(function () { show(true); }, 140); } });
      el.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { clearTimeout(t); t = setTimeout(function () { show(false); }, 350); } });
      el.addEventListener('focusin', function () { if (el.matches(':has(:focus-visible)')) show(true); });
      el.addEventListener('focusout', function (e) { if (!el.contains(e.relatedTarget)) show(false); });
      el.addEventListener('keydown', function (e) { if (e.key === 'Escape' && el.classList.contains('open')) { e.stopPropagation(); btn.focus(); show(false); } });
      document.addEventListener('pointerdown', function (e) { if (!el.contains(e.target)) show(false); }, true);
      host.insertBefore(el, before || null);
      all.push({ el: el, list: list, show: show });
      sync();
    }
    function sync() {
      var on = o.on(), at = o.at();
      all.forEach(function (k) {
        if (k.el.hidden === on) { k.el.hidden = !on; if (!on) k.show(false); }
        [].forEach.call(k.list.children, function (b, i) { if (i === at) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      });
      if (MS && window.MediaMetadata && on && names[at]) try { MS.metadata = new MediaMetadata({ title: names[at], artist: 'Andrew Caleb International', album: 'Skywave 99.9 FM' }); } catch (e) {}
    }
    if (MS) [['nexttrack', 1], ['previoustrack', -1]].forEach(function (a) { try { MS.setActionHandler(a[0], function () { skip(a[1]); }); } catch (e) {} });
    return { key: key, sync: sync };
  };
})();
