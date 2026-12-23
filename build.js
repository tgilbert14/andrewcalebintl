#!/usr/bin/env node
/*
 * Build: concatenates src parts, embeds fonts + map data, emits:
 *   index.html    (standalone page, served by GitHub Pages)
 *   fragment.html (headless fragment for claude.ai artifact redeploys; gitignored)
 */
const fs = require('fs');
const path = require('path');
const src = p => path.join(__dirname, 'src', p);

// Where this repo is actually served. Every absolute URL the site emits
// (canonical, og:*, the vCard) derives from this one line. If a custom domain
// is ever attached to THIS repo's Pages, change it here and rebuild.
const SITE = 'https://tgilbert14.github.io/andrewcalebintl/';
// The tape flip (src/flip) goes in <head> whole: the arriving page has to paint
// the cassette on its first frame, before any of <body> has been parsed.
const flip = f => fs.readFileSync(path.join(__dirname, 'src', 'flip', f), 'utf8');
const FLIP = `<style>\n${flip('flip.css')}</style>\n<script>\n${flip('flip.js')}</script>`;
const siteUrl = s => s.split('{{SITE}}').join(SITE);

// src/fx: self-contained 3D modules. NAME.css joins one stylesheet, NAME.html
// lands at <!--FX:NAME--> in the body, NAME.js gets its own <script> so one
// module failing can never take another (or the house script) down with it.
const readFx = (dir, ext) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter(f => f.endsWith(ext)).sort()
  .filter(f => !process.env.ONLY || f.startsWith('00-gl') || process.env.ONLY.split(',').includes(path.basename(f, ext)))
  .map(f => ({ name: path.basename(f, ext), text: fs.readFileSync(path.join(dir, f), 'utf8') }));
const asScripts = list => list.map(f => `<script>\n${f.text}</script>`).join('\n');
const asStyles = list => list.length ? `<style>\n${list.map(f => f.text).join('\n')}</style>` : '';
// Dev only: OUT=/some/dir ONLY=globe,deck node build.js builds a page with just
// those fx modules somewhere else, leaving the served files alone.
const ROOT = process.env.OUT ? path.resolve(process.env.OUT) : __dirname;
fs.mkdirSync(ROOT, { recursive: true });
const FX = path.join(__dirname, 'src', 'fx');
const GLCORE = readFx(FX, '.js').filter(f => f.name === '00-gl');

let html = ['01-style-a.html', '02-style-b.html', '03-body.html', '05-app.html']
  .map(f => fs.readFileSync(src(f), 'utf8'))
  .map((t, i) => i === 1 ? t + '\n' + asStyles(readFx(FX, '.css')) : t)
  .join('\n');
for (const f of readFx(FX, '.html')) html = html.replace(`<!--FX:${f.name}-->`, () => f.text);
html += '\n' + asScripts(readFx(FX, '.js'));
html = siteUrl(html);

// Map data injected as its own script before the app script
const mapData = fs.readFileSync(src('04-mapdata.js'), 'utf8');
html = html.replace('/*__MAPDATA__*/', () => mapData);

// Operator feeds: profile.b64 is the broadcast portrait (feed A, shades on),
// profile_alt.b64 is the frame that bleeds through on tracking slips and on
// tap-to-tune (feed B, shades off). Both webp base64. Without profile.b64 the
// classified silhouette ships and the reveal code stays dormant.
const FEEDS = [
  ['profile.b64', 'portrait feed-a', 'Andrew Caleb, the operator'],
  ['profile_alt.b64', 'portrait feed-b', 'Andrew Caleb, feed B'],
];
html = html.replace('<!--OPERATOR-->', FEEDS
  .filter(([f]) => fs.existsSync(src(f)))
  .map(([f, cls, alt]) =>
    '<img class="' + cls + '" alt="' + alt + '" src="data:image/webp;base64,'
    + fs.readFileSync(src(f), 'utf8').trim() + '">')
  .join(''));

// Fonts
for (const [ph, file] of [
  ['__AUDIOWIDE__', 'fonts/audiowide.b64'],
  ['__VT323__', 'fonts/vt323.b64'],
  ['__YELLOWTAIL__', 'fonts/yellowtail.b64'],
]) {
  html = html.replace(ph, fs.readFileSync(src(file), 'utf8').trim());
}

if (/__[A-Z]+__/.test(html)) {
  console.error('ERROR: unreplaced placeholder remains');
  process.exit(1);
}

fs.writeFileSync(path.join(ROOT, 'fragment.html'), html);

/* ---------- SIDE B: /drive/ (Night Drive) ---------- */
/* Same law as the main tape: concatenate parts, inline fonts, zero external
   requests. Served by Pages at /drive/. */
const driveSrc = p => path.join(__dirname, 'src', 'drive', p);
if (fs.existsSync(driveSrc('01-style.html'))) {
  // Side B gets the same GL core plus its own fx modules (src/drive/fx),
  // loaded BEFORE the app: 03-app.html decides at ignition whether the 3D
  // world or the 2D canvas renders.
  const DFX = path.join(__dirname, 'src', 'drive', 'fx');
  const driveParts = ['01-style.html', '02-body.html', '03-app.html']
    .map(f => fs.readFileSync(driveSrc(f), 'utf8'));
  let drive = siteUrl([driveParts[0], asStyles(readFx(DFX, '.css')), driveParts[1],
    asScripts(GLCORE.concat(readFx(DFX, '.js'))), driveParts[2]].join('\n'));
  for (const [ph, file] of [
    ['__AUDIOWIDE__', 'fonts/audiowide.b64'],
    ['__VT323__', 'fonts/vt323.b64'],
    ['__YELLOWTAIL__', 'fonts/yellowtail.b64'],
  ]) {
    drive = drive.split(ph).join(fs.readFileSync(src(file), 'utf8').trim());
  }
  if (/__[A-Z]+__/.test(drive)) {
    console.error('ERROR: unreplaced placeholder remains in drive page');
    process.exit(1);
  }
  const DDESC = 'Night Drive: The Long Way West. One call, one deadline, and a signal moving toward first light. An interactive story by Andrew Caleb International.';
  const DFAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='10' fill='%23120230'/%3E%3Cdefs%3E%3ClinearGradient id='s' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%23ffd91f'/%3E%3Cstop offset='.55' stop-color='%23ff6a00'/%3E%3Cstop offset='1' stop-color='%23ff2d78'/%3E%3C/linearGradient%3E%3C/defs%3E%3Ccircle cx='32' cy='34' r='20' fill='url(%23s)'/%3E%3Crect x='8' y='38' width='48' height='3' fill='%23120230'/%3E%3Crect x='8' y='45' width='48' height='4' fill='%23120230'/%3E%3Crect x='8' y='53' width='48' height='5' fill='%23120230'/%3E%3C/svg%3E";
  const driveBody = drive.replace(/^<title>.*?<\/title>\s*/, '');
  const driveWrapped = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Night Drive — ACI Side B</title>
<meta name="description" content="${DDESC}">
<meta name="theme-color" content="#120230">
<link rel="icon" href="${DFAVICON}">
<meta property="og:type" content="website">
<meta property="og:title" content="Night Drive — ACI Side B">
<meta property="og:description" content="${DDESC}">
<link rel="canonical" href="${SITE}drive/">
<meta property="og:url" content="${SITE}drive/">
<meta property="og:image" content="${SITE}og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<script>try{if(sessionStorage.getItem('aci_fx')==='0')document.documentElement.classList.add('rm')}catch(e){}</script>
${FLIP}
<script type="speculationrules">{"prerender":[{"urls":["../"],"eagerness":"moderate"}]}</script>
</head>
<body>
${driveBody}
</body>
</html>
`;
  const driveDir = path.join(ROOT, 'drive');
  if (!fs.existsSync(driveDir)) fs.mkdirSync(driveDir);
  fs.writeFileSync(path.join(driveDir, 'index.html'), driveWrapped);
  console.log('built drive/index.html (' + (driveWrapped.length / 1024).toFixed(0) + 'KB)');
}

// index.html gets a real <head>: hoist the fragment's <title> up (it stays in
// fragment.html so artifact embeds keep their tab name), plus icon/theme/social
// meta and a no-JS escape hatch for the boot overlay.
const DESC = 'Andrew Caleb International. Go Anywhere, Meet Anyone. Global prospecting, fleet tracking, and ventures worldwide.';
const FAVICON = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='10' fill='%23120230'/%3E%3Cpolygon points='22,16 50,32 22,48' fill='%23ff00ff'/%3E%3Cpolygon points='18,16 46,32 18,48' fill='%2300f2ff' opacity='.55'/%3E%3C/svg%3E";
const bodyHtml = html.replace(/^<title>.*?<\/title>\s*/, '');
const wrapped = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Andrew Caleb International</title>
<meta name="description" content="${DESC}">
<meta name="theme-color" content="#120230">
<link rel="icon" href="${FAVICON}">
<meta property="og:type" content="website">
<meta property="og:title" content="Andrew Caleb International">
<meta property="og:description" content="${DESC}">
<link rel="canonical" href="${SITE}">
<meta property="og:url" content="${SITE}">
<meta property="og:image" content="${SITE}og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<script>try{if(sessionStorage.getItem('aci_fx')==='0')document.documentElement.classList.add('rm')}catch(e){}</script>
<noscript><style>.boot{display:none}.fleet-wrap,.fleet-log,.fleet-actions{display:none}</style></noscript>
${FLIP}
<script type="speculationrules">{"prerender":[{"urls":["drive/"],"eagerness":"moderate"}]}</script>
</head>
<body>
${bodyHtml}
</body>
</html>
`;
fs.writeFileSync(path.join(ROOT, 'index.html'), wrapped);
console.log('built index.html (' + (wrapped.length / 1024).toFixed(0) + 'KB) + fragment.html');
