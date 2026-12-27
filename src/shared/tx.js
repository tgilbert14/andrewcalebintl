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
  tag.innerHTML = '<span class="tx-scr"><canvas width="192" height="108" aria-hidden="true"></canvas><u aria-hidden="true">&#9654;</u></span><span class="tx-cap"><small><i aria-hidden="true"></i><em>Live<span> Transmission</span></em></small><b>Watch the video</b></span>';
  tag.setAttribute('aria-label', 'Live transmission: watch the video for this song');
  D.body.appendChild(tag);
  var rail = D.querySelector('.rail'), word = tag.querySelector('b'), newT = 0;
  function hail() { /* it announces itself, then says what it is for */
    clearTimeout(newT); word.textContent = 'Incoming signal'; tag.classList.add('tx-new');
    newT = setTimeout(function () { word.textContent = 'Watch the video'; tag.classList.remove('tx-new'); }, 2300);
  }
  function place() { /* above the radio's row, and above Side B's rail where there is one */
    var r = radio.parentNode.getBoundingClientRect(), top = r.top;
    if (rail) { var q = rail.getBoundingClientRect(); if (q.height && q.top < top && q.top > innerHeight / 2) top = q.top; }
    tag.style.right = Math.max(10, innerWidth - r.right) + 'px';
    tag.style.bottom = Math.max(10, innerHeight - top + 10) + 'px';
  }
  /* The tag's own little glass: static as it tunes in, then the two voices of
     the song, his in blue and the chorus in pink, swelling on the beat. */
  var cv = tag.querySelector('canvas'), cx = cv.getContext('2d'), age = 0, drawT = 0, BEAT = 60 / 134.78;
  function line(t, hue, f, sp, amp, ph) {
    var W = cv.width, H = cv.height;
    cx.beginPath();
    for (var x = 0; x <= W; x += 4) {
      var u = x / W, env = Math.sin(Math.PI * u), y = H / 2 + Math.sin(u * f + t * sp + ph) * Math.sin(u * 3.1 - t * 1.7 + ph) * amp * env * H;
      if (x) cx.lineTo(x, y); else cx.moveTo(x, y);
    }
    cx.strokeStyle = hue; cx.shadowColor = hue; cx.stroke();
  }
  function draw() {
    var W = cv.width, H = cv.height, t = performance.now() / 1000;
    if (age++ < 12) { /* tuning in */
      var im = cx.createImageData(W / 4, H / 4);
      for (var i = 0; i < im.data.length; i += 4) { var v = Math.random() * 230; im.data[i] = im.data[i + 1] = im.data[i + 2] = v; im.data[i + 3] = 255; }
      cx.putImageData(im, 0, 0); cx.imageSmoothingEnabled = false; cx.drawImage(cv, 0, 0, W / 4, H / 4, 0, 0, W, H);
      return;
    }
    var ph = ((SONG.pos() - .15) / BEAT) % 1; if (!(ph >= 0)) ph = (t / BEAT) % 1;
    var hit = Math.exp(-4.5 * ph), bar = .5 + .5 * Math.sin(t * .7);
    cx.shadowBlur = 0; cx.fillStyle = '#06011c'; cx.fillRect(0, 0, W, H);
    cx.lineWidth = 3; cx.lineJoin = 'round'; cx.shadowBlur = 10;
    line(t, '#ff4fa8', 15, 3.1, (.1 + .26 * hit) * (1 - bar * .6), 1.3);
    line(t, '#4fd2ff', 9, 2.2, (.12 + .3 * hit) * (.4 + bar * .6), 0);
  }
  function scope() {
    clearInterval(drawT); drawT = 0;
    if (tag.hidden) return;
    if (D.documentElement.classList.contains('rm')) { age = 99; draw(); return; }
    drawT = setInterval(function () { if (!D.hidden) draw(); }, 42);
  }
  function watch() {
    var show = !box && which >= 0 && SONG.on() && SONG.at() === which;
    if (show) place();
    if (tag.hidden === show) { tag.hidden = !show; age = 0; scope(); if (show) hail(); }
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
  function open(e) {
    if (box) return;
    var from = e && e.currentTarget && e.currentTarget.getBoundingClientRect && e.currentTarget.getBoundingClientRect();
    wasOn = radio.getAttribute('aria-pressed') === 'true';
    if (wasOn) radio.click();
    box = D.createElement('div'); box.className = 'tx'; box.tabIndex = -1; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Live transmission');
    box.innerHTML = '<div class="tx-set"><canvas aria-hidden="true"></canvas><video playsinline></video><p class="tx-osd"><i aria-hidden="true"></i>Live Transmission</p><p class="tx-lost" hidden>No signal. The picture could not be had.</p></div><button type="button" class="tx-x">&#9632; Back to the tape</button>';
    D.body.appendChild(box); D.documentElement.classList.add('tx-on'); tag.hidden = true; scope();
    vid = box.querySelector('video');
    if (from && from.width) { /* the little set grows into the big one */
      var set = box.firstChild, sr = set.getBoundingClientRect();
      set.style.transformOrigin = (from.left + from.width / 2 - sr.left) + 'px ' + (from.top + from.height / 2 - sr.top) + 'px';
    }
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
    var b = box; vid.pause(); b.firstChild.style.transformOrigin = ''; b.classList.add('off');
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
  ACI.tx = { open: function () { open(); }, close: close };
})();
