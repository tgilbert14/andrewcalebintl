/* ============================================================
   THE LIVE TRANSMISSION (docs/sound.md, "The transmission"). The station's
   one picture: the video for "Nobody Turned Me Off". While that song is on
   the radio a small tag blinks above the radio's row; a press cuts the whole
   screen to static and then to the video, on the set's own glass. The end
   card of Side B offers it as well ([data-tx]). The radio is switched off
   by its own key for as long as the picture has the sound, and back on
   after if it was on. The file is sent for only on that press.
   ============================================================ */
(function () {
  'use strict';
  var ACI = window.ACI, SONG = ACI && ACI.desk && ACI.desk.song, D = document;
  var radio = D.getElementById('audioBtn');
  if (!SONG || !radio || !D.createElement('video').canPlayType) return;
  var which = -1, FILE = 'video/nobody-turned-me-off.mp4';
  SONG.defs.forEach(function (d, i) { if (/nobody/.test(d.src)) which = i; });
  var tag = D.createElement('button'), box = null, vid, wasOn = false, shut = 0;
  tag.type = 'button'; tag.className = 'tx-tag'; tag.hidden = true;
  tag.innerHTML = '<i aria-hidden="true"></i><span>Live<em> Transmission</em></span><b aria-hidden="true"></b>';
  tag.setAttribute('aria-label', 'Live transmission: watch the video for this song');
  D.body.appendChild(tag);
  function place() {
    var r = radio.parentNode.getBoundingClientRect();
    tag.style.right = Math.max(10, innerWidth - r.right) + 'px';
    tag.style.bottom = Math.max(10, innerHeight - r.top + 10) + 'px';
  }
  function watch() {
    var show = !box && which >= 0 && SONG.on() && SONG.at() === which;
    if (show) place();
    if (tag.hidden === show) tag.hidden = !show;
  }
  setInterval(watch, 700); addEventListener('resize', watch);
  function snow(c) { /* the static between channels */
    var x = c.getContext('2d'), w = c.width = 160, h = c.height = 90, im = x.createImageData(w, h), t = 0;
    (function draw() {
      if (!box || t++ > 40 || box.classList.contains('on')) return;
      for (var i = 0; i < im.data.length; i += 4) { var v = Math.random() * 255; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
      x.putImageData(im, 0, 0); requestAnimationFrame(draw);
    })();
  }
  function open() {
    if (box) return;
    wasOn = radio.getAttribute('aria-pressed') === 'true';
    if (wasOn) radio.click();
    box = D.createElement('div'); box.className = 'tx'; box.tabIndex = -1; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Live transmission');
    box.innerHTML = '<div class="tx-set"><canvas aria-hidden="true"></canvas><video playsinline></video><p class="tx-osd"><i aria-hidden="true"></i>Live Transmission</p><p class="tx-lost" hidden>No signal. The picture could not be had.</p></div><button type="button" class="tx-x">&#9632; Back to the tape</button>';
    D.body.appendChild(box); D.documentElement.classList.add('tx-on'); tag.hidden = true;
    vid = box.querySelector('video');
    var x = box.querySelector('.tx-x');
    snow(box.querySelector('canvas'));
    vid.addEventListener('playing', function () { setTimeout(function () { if (box) box.classList.add('on'); }, 450); });
    vid.addEventListener('ended', close);
    vid.addEventListener('error', function () { if (box) { box.querySelector('.tx-lost').hidden = false; box.classList.add('lost'); } });
    vid.addEventListener('click', function () { if (vid.paused) vid.play(); else vid.pause(); });
    x.addEventListener('click', close);
    vid.src = (/\/drive\//.test(location.pathname) ? '../' : '') + FILE;
    var p = vid.play(); if (p && p.catch) p.catch(function () {});
    box.focus();
  }
  function close() {
    if (!box || shut) return;
    var b = box; vid.pause(); b.classList.add('off');
    shut = setTimeout(function () {
      shut = 0; vid.removeAttribute('src'); vid.load(); b.remove(); box = null;
      D.documentElement.classList.remove('tx-on');
      if (wasOn && radio.getAttribute('aria-pressed') !== 'true') radio.click();
      watch();
    }, D.documentElement.classList.contains('rm') ? 0 : 520);
  }
  tag.addEventListener('click', open);
  D.addEventListener('keydown', function (e) { if (box && e.key === 'Escape') { e.stopPropagation(); close(); } }, true);
  [].forEach.call(D.querySelectorAll('[data-tx]'), function (b) { b.hidden = false; b.addEventListener('click', open); });
  ACI.tx = { open: open, close: close };
})();
