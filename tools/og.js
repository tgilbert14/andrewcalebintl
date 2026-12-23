#!/usr/bin/env node
/*
 * Cuts the pictures a link to the site is shown with, from the site itself:
 *   og.jpg, drive/og.jpg                  1200x630 share cards, one per side
 *   icon-192.png, apple-touch-icon.png    and the same two under drive/
 *
 *   node tools/og.js                build, serve, shoot, write into the repo
 *   node tools/og.js --out DIR      write somewhere else
 *   node tools/og.js --url http://localhost:8137/    shoot a build that is
 *                                   already being served, instead of making one
 *
 * Development only: needs Playwright with its Chromium, nothing here ships.
 * The film is rendered in software (SwiftShader) so the picture is the same
 * on a laptop and on a machine with no GPU; that takes about a minute.
 *
 * A card is the running page with its DOM cleared away and one lock-up laid
 * over the film, set in the page's own fonts. Everything that must survive a
 * square crop (WhatsApp, iMessage and Slack all cut one from the middle) sits
 * inside the centre 630px, and no line is set smaller than 26px, so the name
 * still reads on a 300px-wide thumbnail.
 */
const fs = require('fs');
const os = require('os');
const http = require('http');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
const arg = k => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = path.resolve(arg('--out') || REPO);
const W = 1200, H = 630, LIMIT = 195e3; /* some messengers drop a preview over 200 KB */

/* Each side: where it is, the canvas the film plays on, the class that says
   the first good frame is up, a stills-rig line to frame the shot, and the
   lock-up as [class, words] lines. The words have to be on the page: the
   script refuses to cut a card that says something its page does not. */
const CARDS = [
  {
    out: 'og.jpg', page: '', query: '?gl=1&glq=1', film: '.wd-canvas', up: 'gl-world', pose: '',
    lines: [['k', 'An International Prospecting Company'], ['n', 'ANDREW CALEB'], ['s', 'International'], ['t', 'Go Anywhere, Meet Anyone']],
  },
  {
    out: 'drive/og.jpg', page: 'drive/', query: '?gl=1&glq=1&vt=1.4', film: '#world3d', up: 'gl-drive',
    /* sx, sy: where the car sits in the frame (NDC). Out of its lane to the
       middle, and under the title, so a square crop keeps both. */
    pose: 'if (window.ACI && ACI.B3D) ACI.B3D.pose = { sx: 0, sy: -.42 };',
    lines: [['n', 'NIGHT DRIVE'], ['s', 'The Long Way West'], ['k', 'Side B · Andrew Caleb International']],
    css: '#og { align-content: start; padding-top: 30px; background: linear-gradient(180deg, rgba(9,0,28,.8) 0%, rgba(9,0,28,.46) 40%, rgba(9,0,28,0) 64%); }'
      + '#og .n { font-size: 112px; } #og .s { font-size: 70px; margin-top: -.3em; } #og .k { margin: 4px 0 0; }',
  },
];

const CSS = `
  html, body { overflow: hidden !important; }
  body *:not(#og):not(#og *):not(.og-film) { visibility: hidden !important; }
  .og-film { visibility: visible !important; }
  #og { position: fixed; inset: 0; z-index: 2147483647; display: grid; align-content: center; justify-items: center;
        text-align: center; color: #fff; pointer-events: none; }
  #og p { margin: 0; padding: 0; max-width: 600px; white-space: nowrap; }
  #og .k { font: 400 26px/1 'VT323', monospace; letter-spacing: .16em; text-transform: uppercase; color: #00f2ff;
           text-shadow: 0 0 10px rgba(0,242,255,.55), 2px 2px 0 rgba(0,0,0,.85); margin-bottom: 12px; }
  #og .n { font: 400 106px/.98 'Audiowide', sans-serif; letter-spacing: .02em;
           background: linear-gradient(180deg, #fff 0%, #dff3ff 28%, #9fb0d8 47%, #fff 51%, #5a4f82 55%, #ffe2f8 78%, #f6faff 100%);
           -webkit-background-clip: text; background-clip: text; color: transparent;
           filter: drop-shadow(0 0 3px rgba(0,242,255,.75)) drop-shadow(0 5px 0 rgba(18,2,48,.55)) drop-shadow(0 8px 22px rgba(255,0,255,.7)); }
  #og .s { font: 400 86px/1.1 'Yellowtail', cursive; color: #ffe3fb; transform: rotate(-4deg); margin-top: -.36em;
           text-shadow: 0 0 3px #ff6bff, 0 0 9px #ff00e6, 0 0 20px rgba(255,0,214,.95), 0 0 46px rgba(255,0,214,.6), 3px 4px 2px rgba(40,0,62,.95); }
  #og .t { font: 400 44px/1 'VT323', monospace; letter-spacing: .08em; text-transform: uppercase; color: #ffcc00;
           text-shadow: 0 0 12px rgba(255,204,0,.85), 2px 2px 0 rgba(0,0,0,.85);
           padding: 9px 20px 6px; margin-top: 14px; border: 1px solid rgba(255,204,0,.7); border-width: 1px 6px;
           background: rgba(18,2,48,.72); box-shadow: 0 0 18px rgba(255,204,0,.2); }
`;

function build() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-og-'));
  const r = spawnSync(process.execPath, [path.join(REPO, 'build.js')], { env: Object.assign({}, process.env, { OUT: dir, ONLY: '' }), encoding: 'utf8' });
  if (r.status) throw new Error('build failed:\n' + r.stderr);
  return dir;
}

function serve(dir) {
  const TYPES = { '.html': 'text/html; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.xml': 'application/xml', '.txt': 'text/plain' };
  const srv = http.createServer((req, res) => {
    let f = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
    if (f.endsWith(path.sep)) f = path.join(f, 'index.html');
    if (!f.startsWith(dir) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  return new Promise(ok => srv.listen(0, '127.0.0.1', () => ok(srv)));
}

async function card(browser, base, c) {
  const p = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  /* a returning visitor: no intro curtain between the camera and the hero */
  await p.addInitScript(() => { try { sessionStorage.setItem('aci_boot', '1'); } catch (e) {} });
  await p.goto(base + c.page + c.query);
  await p.waitForFunction(cls => document.documentElement.classList.contains(cls), c.up, { timeout: 60000 })
    .catch(() => { throw new Error(c.out + ': the 3D film never came up (html.' + c.up + '); has the class been renamed?'); });
  const err = await p.evaluate(([c, css]) => {
    var film = document.querySelector(c.film);
    if (!film) return 'no film canvas at ' + c.film;
    var flat = function (t) { return t.replace(/\s+/g, ' ').toLowerCase(); };
    var copy = flat((document.querySelector('#page') || document.querySelector('main') || document.body).textContent);
    var og = document.createElement('div'); og.id = 'og';
    for (var i = 0; i < c.lines.length; i++) {
      var words = c.lines[i][1].split(' · ');
      for (var j = 0; j < words.length; j++) if (copy.indexOf(flat(words[j])) < 0) return 'the card says "' + words[j] + '" and the page does not';
      var line = document.createElement('p'); line.className = c.lines[i][0];
      /* the name is set one word to a line: that is what keeps it inside the square */
      if (line.className === 'n') line.innerHTML = c.lines[i][1].split(' ').join('<br>'); else line.textContent = c.lines[i][1];
      og.appendChild(line);
    }
    film.classList.add('og-film');
    var st = document.createElement('style'); st.textContent = css + (c.css || ''); document.head.appendChild(st);
    document.body.appendChild(og);
    if (c.pose) (0, eval)(c.pose);
    return document.fonts.ready.then(function () { return ''; });
  }, [c, CSS]);
  if (err) throw new Error(c.out + ': ' + err);
  /* let the governor settle on its scale and the camera on its pose */
  await p.waitForTimeout(+(arg('--settle') || 9000));
  let buf, q = 92;
  do { buf = await p.screenshot({ type: 'jpeg', quality: q }); q -= 4; } while (buf.length > LIMIT && q > 50);
  await p.close();
  return buf;
}

/* The icons are the page's own inline SVG mark, rasterised. The touch icon
   is full-bleed on the mark's ground colour: iOS rounds the corners itself
   and paints anything transparent black. */
async function icons(browser, base, c) {
  const p = await browser.newPage({ viewport: { width: 256, height: 256 }, deviceScaleFactor: 1 });
  await p.goto(base + c.page + '?gl=0');
  const mark = await p.evaluate(() => {
    var l = document.querySelector('link[rel="icon"][type="image/svg+xml"]'), m = document.querySelector('meta[name="theme-color"]');
    return l && { href: l.href, ground: m ? m.content : '#120230' };
  });
  if (!mark) throw new Error(c.page + 'index.html: no inline SVG icon to draw from');
  const shot = async (n, ground) => {
    await p.setContent(`<body style="margin:0;background:${ground}"><img src="${mark.href}" width="${n}" height="${n}" style="display:block">`);
    return p.screenshot({ type: 'png', omitBackground: true, clip: { x: 0, y: 0, width: n, height: n } });
  };
  const out = { 'icon-192.png': await shot(192, 'transparent'), 'apple-touch-icon.png': await shot(180, mark.ground) };
  await p.close();
  return out;
}

(async () => {
  let chromium;
  try { chromium = require('playwright').chromium; } catch (e) {
    console.error('tools/og.js needs Playwright: npm i -g playwright && npx playwright install chromium'); process.exit(1);
  }
  let base = arg('--url'), srv = null, dir = null;
  if (!base) { dir = build(); srv = await serve(dir); base = 'http://127.0.0.1:' + srv.address().port + '/'; }
  if (!/\/$/.test(base)) base += '/';
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const only = arg('--only'), files = {};
  try {
    /* one after the other: two software-rendered films at once starve each other */
    for (const c of CARDS) {
      if (only && c.out !== only) continue;
      files[c.out] = await card(browser, base, c);
      const ic = await icons(browser, base, c);
      for (const f of Object.keys(ic)) files[path.join(path.dirname(c.out), f)] = ic[f];
    }
  } finally {
    await browser.close();
    if (srv) srv.close();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
  let bad = false;
  for (const f of Object.keys(files)) {
    fs.mkdirSync(path.dirname(path.join(OUT, f)), { recursive: true });
    fs.writeFileSync(path.join(OUT, f), files[f]);
    const over = /og\.jpg$/.test(f) && files[f].length > 200e3;
    console.log((over ? 'TOO BIG  ' : 'wrote    ') + path.join(OUT, f) + '  ' + (files[f].length / 1024).toFixed(0) + 'KB');
    bad = bad || over;
  }
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error('FAILED: ' + e.message); process.exit(1); });
