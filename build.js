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
 *   KEEP_COMMENTS=1         with either: ship every script and stylesheet as
 *                           it is written, comments and indentation included
 *                           (see THE STRIP below). Build and check with the
 *                           same setting, or the check will say the disk
 *                           differs.
 *
 * `npm run build` and `npm run check` are the same two commands, and
 * `npm run prove` is tools/strip-proof.js: the proof that a stripped page is
 * the page as written. There is nothing to install: the build needs Node and
 * no packages.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const CHECK = process.argv.includes('--check');
const STRIP = !/^(?:1|true|yes|on)$/i.test(process.env.KEEP_COMMENTS || '');
const src = p => path.join(__dirname, 'src', p);
const has = p => fs.existsSync(p);
// Every source the build reads, by path: --check goes back over the stylesheets among them
const SOURCES = new Set();
const read = p => { SOURCES.add(p); return fs.readFileSync(p, 'utf8'); };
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
// `budget` is what the built page may weigh as it ships (stripped, see THE
// STRIP), in KB, raw and gzip -9. It sits a little above today's size so that
// growth is a decision somebody makes here, with the number in front of
// them, and not something that happens.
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
    budget: { raw: 1300, gz: 500 },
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
    budget: { raw: 490, gz: 196 },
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

/* ---------- THE STRIP ---------- */
// What is edited is not what ships. The sources are written to be read: a
// comment on most decisions, two-space indentation. A phone pays for every
// byte of that and reads none of it, so on the way to the page the build
// takes the comments and the leading indentation out of every inline
// <script> and <style>. That is all it does: nothing is renamed, no lines
// are joined, and markup, HTML comments and JSON blocks are never touched.
// A line break stays wherever one stood between two tokens, so automatic
// semicolons fall where they fell, and the inside of every string, template
// literal and regular expression is copied byte for byte (the Side B shaders
// are template literals). A comment that opens with /*! or names a licence,
// a copyright or the public domain stays in.
// Whether the stripped page is still the same program is not taken on trust:
// tools/strip-proof.js compares syntax trees and CSS rule lists, before and
// after. Where a script or stylesheet cannot be followed with certainty the
// function returns null and that block ships as written.
const KEPT = /^\/\*!|licen[cs]e|copyright|public domain|\u00a9/i;
// Words a regular expression may follow; after any other word a slash divides
const RE_AFTER = new Set('return typeof instanceof in of new delete void throw case do else yield await'.split(' '));
// ...and the statements whose closing parenthesis one may follow
const HEADS = new Set(['if', 'while', 'for', 'with']);
const NUM = /0[xX][\da-fA-F_]+n?|0[oO][0-7_]+n?|0[bB][01_]+n?|(?:\d[\d_]*\.?[\d_]*|\.\d[\d_]*)(?:[eE][+-]?\d[\d_]*)?n?/y;
const WORD = /[\w$\u0080-\uffff]+/y;
const EOL = /[\n\r\u2028\u2029]/g;
const blank = c => c === 32 || c === 9 || c === 13;
// The finished lines of a block, and the one being written
function lines() {
  const done = [];
  return {
    cur: '',
    end() { let e = this.cur.length; while (e && blank(this.cur.charCodeAt(e - 1))) e--; if (e) done.push(this.cur.slice(0, e)); this.cur = ''; },
    text() { this.end(); return done.join('\n'); },
  };
}

function stripJS(s) {
  const n = s.length, o = lines(), parens = [], holes = [];
  let i = 0, depth = 0;
  let quoted = 0;   // template literals open around this point: inside one, and inside its ${ }, nothing is removed
  let re = true;    // would a slash here open a regular expression?
  let word = '';    // the last token, when it was a bare word
  let dot = false;  // the last token was a dot: the next word is a property, whatever it spells
  const tok = (text, slash) => { o.cur += text; re = slash; word = ''; dot = false; };
  // From i, the text of a template literal up to its closing tick or its next ${
  const template = () => {
    for (let j = i; j < n; j++) {
      if (s[j] === '\\') j++;
      else if (s[j] === '`') { tok(s.slice(i, j + 1), false); i = j + 1; quoted--; return true; }
      else if (s[j] === '$' && s[j + 1] === '{') { tok(s.slice(i, j + 2), true); i = j + 2; holes.push(depth); depth = 0; return true; }
    }
    return false;
  };
  while (i < n) {
    const c = s[i], d = s[i + 1];
    if (c === '\n') { i++; if (quoted) o.cur += c; else o.end(); continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; if (quoted || o.cur) o.cur += c; continue; }
    if (c === '/' && d === '/') {
      EOL.lastIndex = i; const m = EOL.exec(s), j = m ? m.index : n, text = s.slice(i, j);
      if (quoted || KEPT.test(text)) o.cur += text;
      i = j; continue;
    }
    if (c === '/' && d === '*') {
      const j = s.indexOf('*/', i + 2);
      if (j < 0) return null;
      const text = s.slice(i, j + 2);
      EOL.lastIndex = 0;
      if (quoted || KEPT.test(text)) o.cur += text;
      // a comment with a line break in it counts as a line break; any other as a space
      else if (EOL.test(text)) o.end();
      else if (o.cur && !blank(o.cur.charCodeAt(o.cur.length - 1))) o.cur += ' ';
      i = j + 2; continue;
    }
    // HTML's comment marks are comments in a classic script too. Nothing here uses them.
    if ((c === '<' && s.startsWith('<!--', i)) || (c === '-' && s.startsWith('-->', i) && !o.cur.trim())) return null;
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (; j < n && s[j] !== c; j++) {
        if (s[j] === '\\') { j++; if (s[j] === '\r' && s[j + 1] === '\n') j++; }
        else if (s[j] === '\n' || s[j] === '\r') return null;
      }
      if (j >= n) return null;
      tok(s.slice(i, j + 1), false); i = j + 1; continue;
    }
    if (c === '`') { tok(c, false); i++; quoted++; if (!template()) return null; continue; }
    if (c === '{') { depth++; i++; tok(c, true); continue; }
    if (c === '}') {
      i++;
      if (!depth && holes.length) { o.cur += c; depth = holes.pop(); if (!template()) return null; continue; }
      if (!depth) return null;
      // after a block a statement may open with a regular expression; nothing divides a block
      depth--; tok(c, true); continue;
    }
    if (c === '(') { parens.push(HEADS.has(word)); i++; tok(c, true); continue; }
    if (c === ')') { if (!parens.length) return null; i++; tok(c, parens.pop()); continue; }
    if (c === '/' && re) {
      let j = i + 1, set = false;
      for (; j < n; j++) {
        const e = s[j];
        if (e === '\\') j++;
        else if (e === '\n' || e === '\r') return null;
        else if (e === '[') set = true;
        else if (e === ']') set = false;
        else if (e === '/' && !set) break;
      }
      if (j >= n) return null;
      WORD.lastIndex = j + 1; const flags = WORD.exec(s);
      j += flags ? flags[0].length : 0;
      tok(s.slice(i, j + 1), false); i = j + 1; continue;
    }
    if ((c >= '0' && c <= '9') || (c === '.' && d >= '0' && d <= '9')) {
      NUM.lastIndex = i; const m = NUM.exec(s);
      if (m) { tok(m[0], false); i += m[0].length; continue; }
    }
    WORD.lastIndex = i; const w = WORD.exec(s);
    if (w) {
      const prop = dot;
      tok(w[0], !prop && RE_AFTER.has(w[0]));
      if (!prop) word = w[0];
      i += w[0].length; continue;
    }
    // x++ leaves a value a value, ++x leaves an operator an operator
    if ((c === '+' || c === '-') && d === c) { o.cur += c + c; i += 2; word = ''; dot = false; continue; }
    i++; tok(c, c !== ']'); dot = c === '.';
  }
  return quoted || depth || holes.length || parens.length ? null : o.text();
}

// CSS has one hazard JavaScript does not: a comment can be all that stands
// between two tokens (a/**/b is two names, ab is one, a b is a descendant).
// One goes only where white space or the edge of a block already keeps its
// neighbours apart; anywhere else it stays. And the value of a custom
// property is kept to the letter, comments and line breaks included: it is
// the one value a script can read back as text.
function stripCSS(s) {
  const n = s.length, o = lines(), apart = c => !c || /[\s{};,]/.test(c);
  let custom = false, nest = 0;
  for (let i = 0; i < n;) {
    const c = s[i];
    if (c === '\n') { i++; if (custom) o.cur += c; else o.end(); continue; }
    if ((c === ' ' || c === '\t' || c === '\r') && !o.cur) { i++; continue; }
    if (c === '/' && s[i + 1] === '*') {
      const j = s.indexOf('*/', i + 2);
      if (j < 0) return null;
      const text = s.slice(i, j + 2);
      if (custom || KEPT.test(text) || !(apart(o.cur.slice(-1)) || apart(s[j + 2]))) o.cur += text;
      i = j + 2; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      for (; j < n && s[j] !== c; j++) { if (s[j] === '\\') j++; else if (s[j] === '\n') return null; }
      if (j >= n) return null;
      o.cur += s.slice(i, j + 1); i = j + 1; continue;
    }
    // an address written without quotes runs to its bracket, whatever is in it
    if (c === '(' && /url$/i.test(o.cur.slice(-3)) && !/^\(\s*["']/.test(s.slice(i, i + 80))) {
      let j = i + 1;
      for (; j < n && s[j] !== ')'; j++) if (s[j] === '\\') j++;
      if (j >= n) return null;
      o.cur += s.slice(i, j + 1); i = j + 1; continue;
    }
    if (custom) {
      if (c === '{' || c === '(' || c === '[') nest++;
      else if (c === ')' || c === ']') nest--;
      else if (c === '}' ? --nest <= 0 : c === ';' && nest <= 0) custom = false;
    } else if (c === '-' && s[i + 1] === '-' && apart(o.cur.slice(-1))) { custom = true; nest = 0; }
    o.cur += c; i++;
  }
  return o.text();
}

// Every <script> and <style> in a page, the way a browser finds them: in
// order, each running to its own closing tag, none inside an HTML comment.
// `fn(tag, body, opening tag, offset)` returns the new body, or null to leave it.
function blocks(html, fn) {
  const open = /<!--|<(script|style)\b[^>]*>/gi;
  let out = '', at = 0;
  for (let m; (m = open.exec(html));) {
    if (!m[1]) { const e = html.indexOf('-->', m.index + 2); open.lastIndex = e < 0 ? html.length : e + 3; continue; }
    const tag = m[1].toLowerCase(), from = open.lastIndex;
    const close = new RegExp('</' + tag + '\\b', 'gi');
    close.lastIndex = from;
    const e = close.exec(html);
    if (!e) break;
    open.lastIndex = e.index;
    const body = fn(tag, html.slice(from, e.index), m[0], m.index);
    if (body === null) continue;
    out += html.slice(at, from) + body; at = e.index;
  }
  return out + html.slice(at);
}
// JSON-LD and speculation rules are data, not programs
const isCode = (tag, opening) => tag === 'style' || !/\stype=(?!["']?(?:text\/javascript|module)\b)/i.test(opening);
// Blocks the strip could not follow: [file, line, tag]. They ship as written.
const UNSTRIPPED = [];
function strip(html, f) {
  return blocks(html, (tag, body, opening, index) => {
    if (!isCode(tag, opening)) return null;
    // "<!--" anywhere in a script, a comment included, changes where HTML
    // itself takes the script to end: one that has it is left alone
    const t = tag === 'style' ? stripCSS(body) : body.includes('<!--') ? null : stripJS(body);
    if (t === null) { UNSTRIPPED.push([f, html.slice(0, index).split('\n').length, tag]); return null; }
    return t && (/^[ \t\r]*\n/.test(body) ? '\n' : '') + t + (/\n[ \t\r]*$/.test(body) ? '\n' : '');
  });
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
// What ships is stripped; `written` keeps each page as its sources have it,
// for --check to hold the stripped one against.
const written = {};
for (const f of Object.keys(out)) if (/\.html$/.test(f)) { written[f] = out[f]; if (STRIP) out[f] = strip(out[f], f); }
out['robots.txt'] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}sitemap.xml\n`;
out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(p => `  <url><loc>${p.url}</loc></url>`).join('\n')}
</urlset>
`;
// The pictures tools/og.js cuts. The build never makes them; it only knows
// their names, so --check can say when a tag points at nothing.
// the station's songs: the only files a page may send for (see fetches)
const SONG_FILES = ['long-way-west-remix', 'call-me-from-tokyo', 'nobody-turned-me-off', 'leave-the-summer-on'].map(f => `audio/${f}.mp3`), SONG_KB = 7000;
// ...and its one picture, sent for on a press of the transmission key (src/shared/tx.js)
const VIDEO_FILES = ['video/nobody-turned-me-off.mp4'], VIDEO_KB = 40000;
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
  if (ROOT !== __dirname) { fs.mkdirSync(path.join(ROOT, 'audio'), { recursive: true }); for (const f of SONG_FILES) fs.copyFileSync(path.join(__dirname, f), path.join(ROOT, f)); }
  if (ROOT !== __dirname) { fs.mkdirSync(path.join(ROOT, 'video'), { recursive: true }); for (const f of VIDEO_FILES) fs.copyFileSync(path.join(__dirname, f), path.join(ROOT, f)); }
  console.log('built ' + Object.keys(out).map(f => `${f} (${kb(Buffer.byteLength(out[f]))})`).join(', ') + (STRIP ? '' : '  [KEEP_COMMENTS: as written]'));
  for (const [f, line, tag] of UNSTRIPPED) console.log(`note: ${f}: the <${tag}> opening on line ${line} could not be followed and ships as written`);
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
// make the browser fetch: no script, stylesheet, image, frame, track or font
// by URL, no url() that is not data or a fragment, no network API. The
// declared exceptions are the icon links (a file beside the page, for browsers
// that cannot draw the inline one) and addresses that are only ever read or
// followed: canonical, og:*, anchors.
// It reads text, not behaviour: a URL assembled at run time gets past it. What
// it holds is the plain cases, which is how a request would arrive here: a
// pasted embed, a CDN line, a tracking pixel.
function fetches(html) {
  const bad = [];
  const code = [
    /url\(\s*(?!["']?(?:data:|#|%23))[^)]{0,40}/g,
    /@import\b[^;]{0,40}/g,
    /["'`][^"'`\s]{0,60}\.(?:mp3|m4a|ogg|wav|webm|mp4)["'`]/g,
    /image-set\(\s*["'](?!data:)[^"']{0,40}/g,
    /\b(?:fetch|importScripts)\s*\(/g,
    /\bimport\s*(?:\(|["'`{*])/g,
    /\b(?:XMLHttpRequest|WebSocket|EventSource|sendBeacon|serviceWorker)\b/g,
    // a picture, a sound or a worker made in script and pointed at an address
    /\bnew\s+(?:Image|Audio|Worker|SharedWorker)\s*\(\s*["'`](?!data:|blob:)[^"'`]{0,40}/g,
    /\.(?:src|srcset|poster)\s*=(?!=)\s*(["'`])(?!data:|blob:|\1)[^"'`]{0,40}/g,
    /\.setAttribute\(\s*["'](?:src|srcset|poster)["']\s*,\s*["'`](?!data:|blob:)[^"'`]{0,40}/g,
  ];
  for (const m of html.matchAll(/<(script|img|iframe|video|audio|source|track|embed|object|link|input|use|image|feImage)\b[^>]*>/g)) {
    const tag = m[0], ref = (/\s(?:src|(?:xlink:)?href|data|srcset)=["']([^"']*)/.exec(tag) || [])[1];
    if (ref === undefined || /^data:/.test(ref)) continue;
    if (m[1] === 'link' && /rel="canonical"/.test(tag)) continue;
    if (m[1] === 'link' && /rel="(?:icon|apple-touch-icon)"/.test(tag) && /^[\w.-]+\.png$/.test(ref)) continue;
    // inside an SVG, a fragment points at another part of the same drawing
    if (/^(?:use|image|feImage)$/.test(m[1]) && /^#/.test(ref)) continue;
    bad.push(tag.slice(0, 90));
  }
  // attributes that fetch or send by themselves: a poster frame, a click ping, a form that posts somewhere
  for (const m of html.matchAll(/<(video|a|area|form|button|input|body|table|td|th)\b[^>]*?\s((?:poster|ping|action|formaction|background)=(?!["']?(?:data:|mailto:))["']?[^"'\s>]{0,40})/g)) bad.push(`<${m[1]} ${m[2]}`);
  // The declared requests: the station's songs, sent for once sound has been chosen.
  for (const f of SONG_FILES) html = html.split(`'${f}'`).join("''");
  for (const f of VIDEO_FILES) html = html.split(`'${f}'`).join("''");
  for (const re of code) for (const m of html.matchAll(re)) bad.push(m[0]);
  return bad;
}

// A stylesheet whose braces do not pair up loses every rule after the slip,
// and the browser says nothing. Returns what is wrong and where, or ''.
function braces(css, line = 1) {
  const open = [];
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '\n') line++;
    else if (c === '/' && css[i + 1] === '*') {
      const j = css.indexOf('*/', i + 2);
      if (j < 0) return `the comment opened on line ${line} never closes`;
      line += css.slice(i, j).split('\n').length - 1; i = j + 1;
    } else if (c === '"' || c === "'") {
      let j = i + 1;
      for (; j < css.length && css[j] !== c; j++) { if (css[j] === '\\') j++; else if (css[j] === '\n') break; }
      if (css[j] !== c) return `the string opened on line ${line} never closes`;
      i = j;
    } else if (c === '{') open.push(line);
    else if (c === '}' && !open.pop()) return `the "}" on line ${line} closes nothing`;
  }
  return open.length ? `the "{" on line ${open[0]} is never closed` : '';
}
// The stylesheet text of a source file, each piece with the line it starts
// on. A .css file is one piece. A page part holds what stands between its
// <style> tags, and Side A's sheet is opened by one part and closed by the next.
function sheets(p) {
  const t = fs.readFileSync(p, 'utf8'), found = [];
  if (/\.css$/.test(p)) return [[t, 1]];
  const piece = (from, to) => found.push([t.slice(from, to), t.slice(0, from).split('\n').length]);
  const end = from => { const e = t.indexOf('</style', from); return e < 0 ? t.length : e; };
  const first = t.search(/<style\b/), shut = t.indexOf('</style');
  if (shut >= 0 && (first < 0 || shut < first)) piece(0, shut);
  for (const m of t.matchAll(/<style\b[^>]*>/g)) piece(m.index + m[0].length, end(m.index));
  return found;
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
  // Each source stylesheet by itself first, so a slip is named by file and line
  const SRC = path.join(__dirname, 'src') + path.sep;
  for (const p of SOURCES) if (p.startsWith(SRC) && /\.(?:css|html)$/.test(p)) for (const [css, line] of sheets(p)) {
    const why = braces(css, line);
    if (why) fail(path.relative(__dirname, p), why);
  }
  const sourcesBalance = !fails.length;
  const found = html => { const list = []; blocks(html, (tag, body, opening, index) => { list.push({ tag, body, opening, index }); return null; }); return list; };
  for (const f of Object.keys(out)) {
    const html = out[f];
    for (const l of leftovers(html)) fail(f, `unreplaced placeholder ${l}`);
    if (!/\.html$/.test(f)) continue;
    for (const b of fetches(html)) fail(f, `would make a request: ${b}`);

    // The strip may only have touched the inside of scripts and stylesheets
    const here = found(html), asWritten = found(written[f]);
    const shell = h => blocks(h, (tag, body, opening) => isCode(tag, opening) ? '' : null);
    if (here.length !== asWritten.length || shell(html) !== shell(written[f])) fail(f, 'the strip changed something outside the scripts and stylesheets. KEEP_COMMENTS=1 builds without it');

    // Every script, parsed two ways. `node --check` is the reference; the vm
    // pass reads it the way a browser does, as a classic script, where a
    // top-level return or await is an error node's module wrapper forgives.
    // One <script> per module means a syntax error is otherwise silent: the
    // module just never runs and its fallback shows.
    let n = 0;
    here.forEach((b, k) => {
      const at = html.slice(0, b.index).split('\n').length, code = b.body;
      if (b.tag === 'style') {
        // ...and every stylesheet as the page carries it, the ones the build writes included
        const why = sourcesBalance && braces(code, at);
        if (why) fail(f, `<style> opening on line ${at}: ${why}`);
        return;
      }
      if (/type="(?:application\/ld\+json|speculationrules)"/.test(b.opening)) {
        try { JSON.parse(code); } catch (e) { fail(f, `line ${at}: JSON block does not parse: ${e.message}`); }
        return;
      }
      const file = path.join(tmp, `${f.replace(/\W/g, '_')}-${++n}.js`);
      fs.writeFileSync(file, code);
      const r = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
      let err = r.status ? r.stderr.split('\n').slice(0, 5).join('\n    ').replace(file, 'script') : '';
      if (!err) try { new vm.Script(code); } catch (e) { err = String(e); }
      if (!err) return;
      // a script that parses as written and not as shipped was broken by the strip, not by its author
      let blame = '';
      if (STRIP && asWritten[k]) try { new vm.Script(asWritten[k].body); blame = '\n    It parses as written: the strip broke it. KEEP_COMMENTS=1 builds without the strip; node --expose-internals tools/strip-proof.js says where.'; } catch (e) {}
      fail(f, `<script> opening on line ${at} does not parse:\n    ${err}${blame}`);
    });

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
    console.log(`${f.padEnd(17)} ${kb(raw).padStart(7)} raw (budget ${p.budget.raw}KB)  ${kb(gz).padStart(6)} gzip (budget ${p.budget.gz}KB)  ${n} scripts` + (STRIP ? '' : '  [KEEP_COMMENTS: as written, not held to the budget]'));
    // the budgets are for what ships by default, the stripped page
    if (STRIP && raw > p.budget.raw * 1024) fail(f, `${kb(raw)} raw is over its ${p.budget.raw}KB budget`);
    if (STRIP && gz > p.budget.gz * 1024) fail(f, `${kb(gz)} gzip is over its ${p.budget.gz}KB budget`);
  }
  for (const [f, line, tag] of UNSTRIPPED) console.log(`note: ${f}: the <${tag}> opening on line ${line} could not be followed and ships as written`);
  fs.rmSync(tmp, { recursive: true, force: true });

  // What is served is what is built: the outputs are committed, so a source
  // edit without a rebuild ships nothing. fragment.html is not committed.
  if (!ONLY) for (const f of Object.keys(out)) {
    if (f === 'fragment.html') continue;
    const on = path.join(ROOT, f);
    if (!has(on)) fail(f, 'not on disk: run node build.js');
    else if (read(on) !== out[f]) fail(f, 'on disk differs from a fresh build: run node build.js');
  }
  {
    for (const song of SONG_FILES) {
      const f = path.join(ROOT, song), kbs = has(f) ? fs.statSync(f).size / 1024 : 0;
      if (!kbs) fail(song, 'the station asks for it and it is not there');
      else if (kbs > SONG_KB) fail(song, `${Math.round(kbs)}KB is over its ${SONG_KB}KB budget`);
    }
    for (const v of VIDEO_FILES) {
      const f = path.join(ROOT, v), kbs = has(f) ? fs.statSync(f).size / 1024 : 0;
      if (!kbs) fail(v, 'the transmission asks for it and it is not there');
      else if (kbs > VIDEO_KB) fail(v, `${Math.round(kbs)}KB is over its ${VIDEO_KB}KB budget`);
    }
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
  else console.log(`ok: scripts parse, stylesheets balance, no leftovers, no requests, ${STRIP ? 'inside budget' : 'budget not held'}, disk matches the build`);
  return !fails.length;
}
