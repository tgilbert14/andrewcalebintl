#!/usr/bin/env node
/*
 * Build: joins the parts in src/, inlines the fonts, the map and the two
 * portraits, and emits
 *   index.html          Side A, served by GitHub Pages from the repo root
 *   drive/index.html    Side B, Night Drive
 *   404.html, robots.txt, sitemap.xml
 *   fragment.html       headless Side A for claude.ai artifact redeploys (gitignored)
 *
 *   node build.js           write them. OUT=/some/dir writes there instead and
 *                           leaves the served files alone; ONLY=globe,deck
 *                           keeps just those fx modules (development).
 *   node build.js --check   write nothing. Build in memory, then hold the
 *                           result to the house laws (see check() below) and
 *                           compare it with the files on disk. Exits 1 on
 *                           any failure.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const CHECK = process.argv.includes('--check');
const src = p => path.join(__dirname, 'src', p);
const has = p => fs.existsSync(p);
const read = p => fs.readFileSync(p, 'utf8');
const esc = s => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Where this repo is actually served. Every absolute URL the site emits
// (canonical, og:*, the vCard, the 404's way home, the sitemap) derives from
// this one line. If a custom domain is ever attached to THIS repo's Pages,
// change it here and rebuild.
const SITE = 'https://tgilbert14.github.io/andrewcalebintl/';
const NAME = 'Andrew Caleb International';
const siteUrl = s => s.split('{{SITE}}').join(SITE);

const FONTS = [['__AUDIOWIDE__', 'fonts/audiowide.b64'], ['__VT323__', 'fonts/vt323.b64'], ['__YELLOWTAIL__', 'fonts/yellowtail.b64']]
  .map(([ph, f]) => [ph, read(src(f)).trim()]);
const fonts = s => FONTS.reduce((t, [ph, b64]) => t.split(ph).join(b64), s);

const FAVICON_A = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='10' fill='%23120230'/%3E%3Cpolygon points='22,16 50,32 22,48' fill='%23ff00ff'/%3E%3Cpolygon points='18,16 46,32 18,48' fill='%2300f2ff' opacity='.55'/%3E%3C/svg%3E";
const FAVICON_B = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='10' fill='%23120230'/%3E%3Cdefs%3E%3ClinearGradient id='s' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23ffd91f'/%3E%3Cstop offset='.55' stop-color='%23ff6a00'/%3E%3Cstop offset='1' stop-color='%23ff2d78'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='32' cy='34' r='20' fill='url(%23s)'/%3E%3Crect x='8' y='38' width='48' height='3' fill='%23120230'/%3E%3Crect x='8' y='45' width='48' height='4' fill='%23120230'/%3E%3Crect x='8' y='53' width='48' height='5' fill='%23120230'/%3E%3C/svg%3E";

/* ---------- THE SHARE KIT ---------- */
// What a link to each side says before anyone has pressed Play: the tab, the
// search result, the card in a message thread. Every sentence is lifted from
// that page's own copy, and `said` is the receipt: --check fails when a line
// quoted here is no longer on the page. The card once promised "fleet
// tracking", which is a widget on CH 02 and not something the company sells.
// The pictures (og.jpg, the PNG icons) are cut from the running site by
// `node tools/og.js`; `alt` describes what that script composes.
// `budget` is what the built page may weigh, in KB, raw and gzip -9. It sits
// a little above today's size so that growth is a decision somebody makes
// here, with the number in front of them, and not something that happens.
const SIDES = {
  a: {
    file: 'index.html',
    url: SITE,
    title: NAME + ' · Go Anywhere, Meet Anyone',
    desc: "An international prospecting company. Markets, partners, properties, people: we find what you're looking for before the rest of the world knows it's available.",
    said: ['An International Prospecting Company', 'Go Anywhere, Meet Anyone',
      "Markets, partners, properties, people: we find what you're looking for before the rest of the world knows it's available."],
    alt: 'ANDREW CALEB in chrome letters with International in pink neon script, over a sunset bay lined with palms. Below it: Go Anywhere, Meet Anyone.',
    favicon: FAVICON_A,
    other: 'drive/',
    // The organisation is named on its home page only, and only by what is
    // not in doubt: its name and its address. No logo, no contact point, no
    // founding date: facts like those come from the owner, not the build.
    more: `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: NAME, url: SITE })}</script>
<noscript><style>.boot{display:none}.fleet-wrap,.fleet-log,.fleet-actions{display:none}</style></noscript>`,
    budget: { raw: 1500, gz: 580 },
  },
  b: {
    file: 'drive/index.html',
    url: SITE + 'drive/',
    title: 'Night Drive: The Long Way West · ' + NAME,
    desc: 'Side B of the ' + NAME + ' tape: a night drive in six tracks, due west toward first light. Press Play for sound on, hands off, or scroll to steer.',
    said: ['Night Drive', 'The Long Way West', 'Six Tracks', 'Due West', 'First Light', 'Press Play', 'Sound on, hands off', 'scroll to steer'],
    alt: 'NIGHT DRIVE, The Long Way West: a red sports car on a wet neon street at night. Side B of the Andrew Caleb International tape.',
    favicon: FAVICON_B,
    other: '../',
    more: '',
    budget: { raw: 580, gz: 230 },
  },
};
// The other side is fetched and brought up in the background as soon as a
// press on its link looks likely, so the tape flip lands on a running page.
const SPECULATE = 'prerender';

// The tape flip (src/flip) goes in <head> whole: the arriving page has to paint
// the cassette on its first frame, before any of <body> has been parsed.
const flip = f => read(path.join(__dirname, 'src', 'flip', f));
const FLIP = `<style>\n${flip('flip.css')}</style>\n<script>\n${flip('flip.js')}</script>`;

// One <head> for both sides. They used to be two hand-kept copies, and the
// copies drifted: Side A lost viewport-fit=cover, so every safe-area inset in
// its stylesheet resolved to zero on a notched phone.
// Icons: the data-URI SVG is listed after the PNG so browsers that can draw it
// (Chrome, Firefox, Edge) take it and fetch nothing. The PNGs are for what
// cannot read a data URI: Safari's tab, a home screen, a search result.
function page(p, body) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(p.title)}</title>
<meta name="description" content="${esc(p.desc)}">
<meta name="theme-color" content="#120230">
<link rel="icon" href="icon-192.png" type="image/png" sizes="192x192">
<link rel="icon" href="${p.favicon}" type="image/svg+xml">
<link rel="apple-touch-icon" href="apple-touch-icon.png">
<link rel="canonical" href="${p.url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(NAME)}">
<meta property="og:title" content="${esc(p.title)}">
<meta property="og:description" content="${esc(p.desc)}">
<meta property="og:url" content="${p.url}">
<meta property="og:image" content="${p.url}og.jpg">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${esc(p.alt)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(p.title)}">
<meta name="twitter:description" content="${esc(p.desc)}">
<meta name="twitter:image" content="${p.url}og.jpg">
<meta name="twitter:image:alt" content="${esc(p.alt)}">
<script>try{if(sessionStorage.getItem('aci_fx')==='0')document.documentElement.classList.add('rm')}catch(e){}</script>
${p.more ? p.more + '\n' : ''}${FLIP}
<script type="speculationrules">{"${SPECULATE}":[{"urls":["${p.other}"],"eagerness":"moderate"}]}</script>
</head>
<body>
${body.replace(/^<title>.*?<\/title>\s*/, '')}
</body>
</html>
`;
}

/* ---------- MODULES ---------- */
// src/fx: self-contained 3D modules. NAME.css joins one stylesheet, NAME.html
// lands at <!--FX:NAME--> in the body, NAME.js gets its own <script> so one
// module failing can never take another (or the house script) down with it.
// ONLY= is for development and never drops a numbered file: those are what
// the others stand on.
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const readDir = (dir, ext, only) => (has(dir) ? fs.readdirSync(dir) : [])
  .filter(f => f.endsWith(ext)).sort()
  .filter(f => !only || /^\d/.test(f) || only.includes(path.basename(f, ext)))
  .map(f => ({ name: path.basename(f, ext), text: read(path.join(dir, f)) }));
const asScripts = list => list.map(f => `<script>\n${f.text}</script>`).join('\n');
const asStyles = list => list.length ? `<style>\n${list.map(f => f.text).join('\n')}</style>` : '';

// Script order is the page's only dependency system and its loading plan.
// Numbered files first, in number order (00-gl, then anything a module has
// split out for the others to read at parse time). Then what a first visit
// needs to roll the cold open and land on the hero. Then the rest by name,
// and the arcade last: the heaviest module, at the bottom of the page.
// A new file needs no entry here; it lands in the middle, by name.
const FIRST = ['boot', 'title', 'world'], LAST = ['arcade'];
const rank = n => /^\d/.test(n) ? 0 : FIRST.includes(n) ? 1 + FIRST.indexOf(n) : LAST.includes(n) ? 99 : 50;
const inOrder = list => list.slice().sort((a, b) => rank(a.name) - rank(b.name) || (a.name < b.name ? -1 : 1));

const FX = path.join(__dirname, 'src', 'fx');
const DFX = path.join(__dirname, 'src', 'drive', 'fx');
// src/shared: code both sides of the tape run (one sound desk, one set of
// rules for the audio session). Every NAME.js here lands in BOTH pages as its
// own <script>, after the body markup and before any page or fx script, so a
// page script may rely on it; NAME.css joins both stylesheets. ONLY= never
// filters these.
const SH = path.join(__dirname, 'src', 'shared');
const SHARED_JS = asScripts(readDir(SH, '.js')), SHARED_CSS = asStyles(readDir(SH, '.css'));

/* ---------- SIDE A ---------- */
// Operator feeds: profile.b64 is the broadcast portrait (feed A, shades on),
// profile_alt.b64 is the frame that bleeds through on tracking slips and on
// tap-to-tune (feed B, shades off). Both webp base64, 560x700: the feed is
// never wider than 434 CSS px and plays under scanlines and noise. Without
// profile.b64 the classified silhouette ships and the reveal code stays dormant.
// Feed B has no alt: the two frames are stacked, and a second name for the
// same man would be read out beside the first while only one is on screen.
const FEEDS = [
  ['profile.b64', 'feed-a', 'Andrew Caleb, the operator'],
  ['profile_alt.b64', 'feed-b', ''],
].filter(([f]) => has(src(f)));
// The frames themselves ride at the very end of the document. A first visit
// has to download everything above the cold open's script before it can roll,
// and the portraits used to sit in front of every script on the page. The
// <img>s stay where they were, without a src, so the house script finds them;
// the silhouette holds the screen until the picture has actually arrived.
const FEED_IMGS = FEEDS.map(([, cls]) => `<img class="portrait ${cls}" alt="">`).join('');
const FEED_CSS = FEEDS.length ? '\n<style>\n.feed.live:has(.portrait.feed-a:not([src])) .silhouette { visibility: visible; }\n</style>' : '';
const FEED_JS = FEEDS.length ? `<script>
/* CH 05's two frames, last on the tape on purpose: nothing above this line
   waits for them. */
(function () {
  var feed = document.getElementById('opFeed');
  var frames = {${FEEDS.map(([f, cls, alt]) => `\n    '${cls}': ['${alt}', '${read(src(f)).trim()}']`).join(',')}
  };
  if (feed) Object.keys(frames).forEach(function (k) {
    var im = feed.querySelector('.portrait.' + k);
    if (im) { im.alt = frames[k][0]; im.src = 'data:image/webp;base64,' + frames[k][1]; }
  });
})();
</script>` : '';

function sideA() {
  let body = read(src('03-body.html'));
  for (const f of readDir(FX, '.html', ONLY)) body = body.replace(`<!--FX:${f.name}-->`, () => f.text);
  body = body.replace('<!--OPERATOR-->', () => FEED_IMGS);
  // Map data is its own script, ahead of the house script that draws with it
  const app = read(src('05-app.html')).replace('/*__MAPDATA__*/', () => read(src('04-mapdata.js')));
  return fonts(siteUrl([
    read(src('01-style-a.html')),
    read(src('02-style-b.html')) + '\n' + asStyles(readDir(FX, '.css', ONLY)) + SHARED_CSS + FEED_CSS,
    body + '\n' + SHARED_JS,
    app,
    asScripts(inOrder(readDir(FX, '.js', ONLY))),
  ].concat(FEED_JS || []).join('\n')));
}

/* ---------- SIDE B: /drive/ (Night Drive) ---------- */
// Same law as the main tape: join the parts, inline the fonts, zero external
// requests. Side B gets the same GL core plus its own fx modules
// (src/drive/fx), loaded BEFORE the app: 03-app.html decides at ignition
// whether the 3D world or the 2D canvas renders.
function sideB() {
  const part = f => read(path.join(__dirname, 'src', 'drive', f));
  const core = readDir(FX, '.js').filter(f => f.name === '00-gl');
  return fonts(siteUrl([
    part('01-style.html'), asStyles(readDir(DFX, '.css', ONLY)), SHARED_CSS,
    part('02-body.html'), SHARED_JS,
    asScripts(core.concat(inOrder(readDir(DFX, '.js', ONLY)))),
    part('03-app.html'),
  ].join('\n')));
}

/* ---------- OUTPUTS ---------- */
// fragment.html keeps its own <title> (artifact embeds use it as the tab
// name); the served pages get theirs from the share kit instead.
const out = {};
const fragment = sideA();
out['fragment.html'] = fragment;
out[SIDES.a.file] = page(SIDES.a, fragment);
if (has(path.join(__dirname, 'src', 'drive', '01-style.html'))) out[SIDES.b.file] = page(SIDES.b, sideB());
// Pages serves 404.html for every path that is not a file, at any depth, so
// it carries everything inline and its links home are absolute.
out['404.html'] = fonts(siteUrl(read(src('404.html')))).split('{{FAVICON}}').join(FAVICON_A);
// Crawlers only read robots.txt at the root of a host. On a project site
// (host/andrewcalebintl/) this file is not at that root and is ignored; it
// starts to count the day SITE becomes a domain of its own. The sitemap works
// either way once its URL is handed to a search console.
const pages = Object.values(SIDES).filter(p => out[p.file]);
out['robots.txt'] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(p => `  <url><loc>${p.url}</loc></url>`).join('\n')}
</urlset>
`;
// The pictures tools/og.js cuts. The build never makes them; it only knows
// their names, so --check can say when a tag points at nothing.
const PICTURES = pages.flatMap(p => ['og.jpg', 'icon-192.png', 'apple-touch-icon.png'].map(f => path.join(path.dirname(p.file), f)));

const ROOT = process.env.OUT ? path.resolve(process.env.OUT) : __dirname;
const kb = n => (n / 1024).toFixed(0) + 'KB';

if (!CHECK) {
  const left = Object.keys(out).filter(f => leftovers(out[f]).length);
  if (left.length) {
    for (const f of left) console.error(`ERROR: ${f}: unreplaced placeholder ${leftovers(out[f]).join(', ')}`);
    process.exit(1);
  }
  for (const f of Object.keys(out)) {
    fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true });
    fs.writeFileSync(path.join(ROOT, f), out[f]);
  }
  // A build somewhere else is a whole site: the pictures come along
  if (ROOT !== __dirname) for (const f of PICTURES) if (has(path.join(__dirname, f))) fs.copyFileSync(path.join(__dirname, f), path.join(ROOT, f));
  console.log('built ' + Object.keys(out).map(f => `${f} (${kb(Buffer.byteLength(out[f]))})`).join(', '));
} else {
  process.exit(check() ? 0 : 1);
}

/* ---------- THE CHECK ---------- */
function leftovers(html) {
  // ONLY= builds leave the absent modules' slots as comments on purpose
  const slots = ONLY ? [] : html.match(/<!--(?:FX:[\w-]+|OPERATOR)-->/g) || [];
  return [...new Set((html.match(/__[A-Z0-9]+__|\{\{[A-Z_]+\}\}/g) || []).concat(slots))];
}

// Zero external requests is the first law of the house. Nothing in a page may
// make the browser fetch: no script, stylesheet, image, frame or font by URL,
// no url() that is not data or a fragment, no network API. The declared
// exceptions are the icon links (a file beside the page, for browsers that
// cannot draw the inline one) and addresses that are only ever read or
// followed: canonical, og:*, anchors.
function fetches(html) {
  const bad = [];
  for (const m of html.matchAll(/<(script|img|iframe|video|audio|source|embed|object|link)\b[^>]*>/g)) {
    const tag = m[0], ref = (/\s(?:src|href|data|srcset)=["']([^"']*)/.exec(tag) || [])[1];
    if (ref === undefined || /^data:/.test(ref)) continue;
    if (m[1] === 'link' && /rel="canonical"/.test(tag)) continue;
    if (m[1] === 'link' && /rel="(?:icon|apple-touch-icon)"/.test(tag) && /^[\w.-]+\.png$/.test(ref)) continue;
    bad.push(tag.slice(0, 90));
  }
  for (const m of html.matchAll(/url\(\s*(?!["']?(?:data:|#|%23))[^)]{0,40}|@import\b[^;]{0,40}|\b(?:fetch|importScripts)\s*\(|\b(?:XMLHttpRequest|WebSocket|EventSource|sendBeacon)\b/g)) bad.push(m[0]);
  return bad;
}

// Width and height of a JPEG, from its first start-of-frame marker
function jpegSize(buf) {
  for (let i = 2; i + 9 < buf.length && buf[i] === 0xff;) {
    if (buf[i + 1] >= 0xc0 && buf[i + 1] <= 0xc2) return [buf.readUInt16BE(i + 7), buf.readUInt16BE(i + 5)];
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return [0, 0];
}

function check() {
  const fails = [], fail = (f, msg) => fails.push(`${f}: ${msg}`);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-check-'));
  for (const f of Object.keys(out)) {
    const html = out[f];
    for (const l of leftovers(html)) fail(f, `unreplaced placeholder ${l}`);
    if (!/\.html$/.test(f)) continue;
    for (const b of fetches(html)) fail(f, `would make a request: ${b}`);

    // Every script, parsed two ways. `node --check` is the reference; the vm
    // pass reads it the way a browser does, as a classic script, where a
    // top-level return or await is an error node's module wrapper forgives.
    // One <script> per module means a syntax error is otherwise silent: the
    // module just never runs and its fallback shows.
    let n = 0;
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
      const at = html.slice(0, m.index).split('\n').length, code = m[2];
      if (/type="(?:application\/ld\+json|speculationrules)"/.test(m[1])) {
        try { JSON.parse(code); } catch (e) { fail(f, `line ${at}: JSON block does not parse: ${e.message}`); }
        continue;
      }
      const file = path.join(tmp, `${f.replace(/\W/g, '_')}-${++n}.js`);
      fs.writeFileSync(file, code);
      const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      let err = r.status ? r.stderr.split('\n').slice(0, 5).join('\n    ').replace(file, 'script') : '';
      if (!err) try { new vm.Script(code); } catch (e) { err = String(e); }
      if (err) fail(f, `<script> opening on line ${at} does not parse:\n    ${err}`);
    }

    // An id is a promise to every script and anchor that uses it
    const ids = {}, markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '');
    for (const m of markup.matchAll(/\sid="([^"]+)"/g)) ids[m[1]] = (ids[m[1]] || 0) + 1;
    for (const id of Object.keys(ids)) if (ids[id] > 1) fail(f, `id="${id}" appears ${ids[id]} times`);

    const p = pages.find(p => p.file === f);
    if (!p) continue;
    // The share text has to be on the page it describes
    const text = markup.replace(/<[^>]+>/g, ' ').replace(/&middot;/g, '·').replace(/&[lr]squo;|&#39;|’/g, "'").replace(/\s+/g, ' ').toLowerCase();
    for (const s of p.said) if (!text.includes(s.toLowerCase())) fail(f, `the share kit quotes "${s}", which the page no longer says: update SIDES in build.js`);
    // ...and a module's markup has to have a slot to land in
    if (f === SIDES.a.file && !ONLY) for (const mod of readDir(FX, '.html')) if (!read(src('03-body.html')).includes(`<!--FX:${mod.name}-->`)) fail(f, `src/fx/${mod.name}.html has no <!--FX:${mod.name}--> slot in src/03-body.html`);

    const raw = Buffer.byteLength(html), gz = zlib.gzipSync(html, { level: 9 }).length;
    console.log(`${f.padEnd(17)} ${kb(raw).padStart(7)} raw (budget ${p.budget.raw}KB)  ${kb(gz).padStart(6)} gzip (budget ${p.budget.gz}KB)  ${n} scripts`);
    if (raw > p.budget.raw * 1024) fail(f, `${kb(raw)} raw is over its ${p.budget.raw}KB budget`);
    if (gz > p.budget.gz * 1024) fail(f, `${kb(gz)} gzip is over its ${p.budget.gz}KB budget`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });

  // What is served is what is built: the outputs are committed, so a source
  // edit without a rebuild ships nothing. fragment.html is not committed.
  if (!ONLY) for (const f of Object.keys(out)) {
    if (f === 'fragment.html') continue;
    const on = path.join(ROOT, f);
    if (!has(on)) fail(f, 'not on disk: run node build.js');
    else if (read(on) !== out[f]) fail(f, 'on disk differs from a fresh build: run node build.js');
  }
  for (const f of PICTURES) {
    const on = path.join(ROOT, f);
    if (!has(on)) { fail(f, 'a head tag points at it and it does not exist: run node tools/og.js'); continue; }
    if (!/og\.jpg$/.test(f)) continue;
    const buf = fs.readFileSync(on), [w, h] = jpegSize(buf);
    if (w !== 1200 || h !== 630) fail(f, `is ${w}x${h}, the tags say 1200x630`);
    if (buf.length > 200e3) fail(f, `${kb(buf.length)} is over the 200KB some messengers stop at`);
  }

  if (fails.length) console.error('\nFAILED\n  ' + fails.join('\n  '));
  else console.log('ok: scripts parse, no leftovers, no requests, inside budget, disk matches the build');
  return !fails.length;
}
