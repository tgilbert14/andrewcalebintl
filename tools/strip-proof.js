#!/usr/bin/env node
/*
 * Proves that the build's strip (comments and leading indentation out of
 * every inline script and stylesheet, THE STRIP in build.js) leaves both
 * sides of the tape the same program.
 *
 *   node --expose-internals tools/strip-proof.js      (or: npm run prove)
 *
 * Builds the site twice into a temporary folder, once as written
 * (KEEP_COMMENTS=1) and once stripped, and compares the pages block by block:
 *   markup    everything outside <script> and <style>, and every JSON block,
 *             is byte for byte the same
 *   scripts   each pair is the same tokens in the same order and parses to
 *             the same syntax tree, positions aside: so every string, every
 *             template literal (the Side B shaders) and every regular
 *             expression is identical, and no statement has moved
 *   styles    each pair gives the browser the same rule list, read back
 *             through the CSSOM: same selectors, same declarations, same order
 * It prints what it compared and the sizes before and after, and exits 0 only
 * when all three hold. Run it after any change to the strip, and before a
 * release.
 *
 * Development only; nothing here ships. The script half needs a JavaScript
 * parser and uses the copy of acorn that Node carries inside itself, which is
 * what the flag is for: --expose-internals makes that copy loadable. The
 * style half needs Playwright with its Chromium, as tools/og.js does. Without
 * either one, that half is reported as NOT PROVEN and the exit code is 1.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { spawnSync } = require('child_process');

const REPO = path.join(__dirname, '..');
let fails = 0;
const fail = msg => { fails++; console.log('  FAIL  ' + msg); };
const kb = n => (n / 1024).toFixed(1);

function build(env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aci-proof-'));
  const r = spawnSync(process.execPath, [path.join(REPO, 'build.js')], { env: Object.assign({}, process.env, { OUT: dir, ONLY: '' }, env), encoding: 'utf8' });
  if (r.status) { console.error('build failed:\n' + r.stderr); process.exit(1); }
  for (const l of r.stdout.split('\n')) if (/^note:/.test(l)) console.log('  ' + l);
  return dir;
}

/* A page as a browser cuts it up: the programs (scripts that are JavaScript,
   stylesheets) and the rest. Written here a second time, not borrowed from
   build.js: a proof that leaned on the code it is checking would prove less. */
function cut(html) {
  const open = /<!--|<(script|style)\b[^>]*>/gi, scripts = [], styles = [];
  let rest = '', at = 0;
  for (let m; (m = open.exec(html));) {
    if (!m[1]) { const e = html.indexOf('-->', m.index + 2); open.lastIndex = e < 0 ? html.length : e + 3; continue; }
    const tag = m[1].toLowerCase(), from = open.lastIndex;
    const close = new RegExp('</' + tag + '\\b', 'gi');
    close.lastIndex = from;
    const e = close.exec(html);
    if (!e) break;
    open.lastIndex = e.index;
    const type = (/\stype=["']?([^"'\s>]*)/i.exec(m[0]) || [])[1] || '';
    if (tag === 'script' && type && !/^(?:text\/javascript|module)$/i.test(type)) continue;
    rest += html.slice(at, from) + '\u0000'; at = e.index;
    (tag === 'style' ? styles : scripts).push({ text: html.slice(from, e.index), line: html.slice(0, m.index).split('\n').length, module: /^module$/i.test(type) });
  }
  return { rest: rest + html.slice(at), scripts, styles };
}

/* ---------- scripts ---------- */
const POSITION = new Set(['start', 'end', 'loc', 'range']);
const show = v => { const t = typeof v === 'string' ? JSON.stringify(v) : String(v); return t.length > 70 ? t.slice(0, 70) + '...' : t; };
/* null when two trees are the same, or where they first part */
function differ(a, b, at) {
  if (a === b) return null;
  if (a instanceof RegExp && b instanceof RegExp) return String(a) === String(b) ? null : at + ': ' + a + ' became ' + b;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return at + ': ' + show(a) + ' became ' + show(b);
  const ka = Object.keys(a).filter(k => !POSITION.has(k)), kb = Object.keys(b).filter(k => !POSITION.has(k));
  if (ka.length !== kb.length) return at + ': ' + (a.type || 'list') + ' of ' + ka.length + ' became ' + kb.length;
  for (const k of ka) {
    if (!(k in b)) return at + ': lost ' + k;
    const d = differ(a[k], b[k], at + (Array.isArray(a) ? '[' + k + ']' : '.' + k));
    if (d) return d;
  }
  return null;
}
function census(tree) {
  const c = { nodes: 0, strings: 0, templates: 0, regexps: 0, chars: 0 };
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n.type === 'string') {
      c.nodes++;
      if (n.type === 'Literal' && typeof n.value === 'string') { c.strings++; c.chars += n.value.length; }
      if (n.type === 'Literal' && n.regex) c.regexps++;
      if (n.type === 'TemplateElement') { c.templates++; c.chars += n.value.raw.length; }
    }
    for (const k of Object.keys(n)) if (!POSITION.has(k)) walk(n[k]);
  })(tree);
  return c;
}
function scripts(acorn, f, was, now) {
  const sum = { nodes: 0, strings: 0, templates: 0, regexps: 0, chars: 0, tokens: 0, gone: 0, kept: [] };
  if (was.length !== now.length) { fail(`${f}: ${was.length} scripts as written, ${now.length} stripped`); return sum; }
  was.forEach((w, k) => {
    const where = `${f}: <script> ${k + 1} (line ${w.line} as written)`;
    const read = (code, comments) => {
      const opt = { ecmaVersion: 'latest', sourceType: w.module ? 'module' : 'script', onComment: (block, text) => comments.push((block ? '/*' + text + '*/' : '//' + text)) };
      const tokens = [];
      for (const t of acorn.tokenizer(code, { ecmaVersion: 'latest', sourceType: opt.sourceType })) tokens.push(t.type.label + '\u0001' + (t.type.label === 'regexp' ? t.value.pattern + '/' + t.value.flags : String(t.value)));
      return { tokens, tree: acorn.parse(code, opt) };
    };
    let a, b; const ca = [], cb = [];
    try { a = read(w.text, ca); } catch (e) { fail(`${where} does not parse as written: ${e.message}`); return; }
    try { b = read(now[k].text, cb); } catch (e) { fail(`${where} does not parse once stripped: ${e.message}`); return; }
    if (a.tokens.length !== b.tokens.length) fail(`${where}: ${a.tokens.length} tokens became ${b.tokens.length}`);
    else for (let i = 0; i < a.tokens.length; i++) if (a.tokens[i] !== b.tokens[i]) { fail(`${where}: token ${i} ${show(a.tokens[i].replace('\u0001', ' '))} became ${show(b.tokens[i].replace('\u0001', ' '))}`); break; }
    const d = differ(a.tree, b.tree, 'Program');
    if (d) fail(`${where}: the tree changed at ${d}`);
    const c = census(b.tree);
    for (const key of Object.keys(c)) sum[key] += c[key];
    sum.tokens += b.tokens.length; sum.gone += ca.length - cb.length;
    for (const t of cb) sum.kept.push(t.replace(/\s+/g, ' ').slice(0, 90));
  });
  return sum;
}

/* ---------- styles ---------- */
/* The rule list as the browser holds it, one line a rule, nesting flattened
   in order. Scripts are off, so nothing has edited a stylesheet since it was
   parsed and the <noscript> sheet counts as one. */
const DUMP = () => {
  var out = [];
  var walk = function (rules, depth) {
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i], kids = r.cssRules && r.cssRules.length ? r.cssRules : null;
      if (!kids) { out.push(depth + ' ' + r.cssText); continue; }
      var own = r.style ? ' { ' + r.style.cssText + ' }' : '';
      out.push(depth + ' ' + (r.selectorText !== undefined ? r.selectorText : r.cssText.slice(0, r.cssText.indexOf('{')).trim()) + own);
      walk(kids, depth + 1);
    }
  };
  for (var s = 0; s < document.styleSheets.length; s++) { out.push('SHEET ' + s); walk(document.styleSheets[s].cssRules, 0); }
  return out;
};
/* Chromium hands back a value that holds var() exactly as it was typed,
   line breaks, indentation and comments included, so two such texts can
   differ where the rules do not. To CSS a comment is nothing and any run of
   white space is one space: this is a rule's text read that way. A comment
   becomes a space, never nothing, so one that was holding two tokens apart
   and has gone still shows up as a difference. */
const flat = t => {
  let out = '';
  for (const [x] of t.matchAll(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\/\*[\s\S]*?\*\/|\s+|[^"'\/\s;}]+|./g)) {
    if (/^\s|^\/\*/.test(x)) { if (!out.endsWith(' ')) out += ' '; continue; }
    if ((x === ';' || x === '}') && out.endsWith(' ')) out = out.slice(0, -1);
    out += x;
  }
  return out;
};
async function styles(browser, f, dirs) {
  const lists = [];
  for (const dir of dirs) {
    const ctx = await browser.newContext({ javaScriptEnabled: false });
    const p = await ctx.newPage();
    await p.goto('file://' + path.join(dir, f));
    lists.push(await p.evaluate(DUMP));
    await ctx.close();
  }
  const [a, b] = lists, sum = { sheets: b.filter(l => /^SHEET /.test(l)).length, rules: b.length, spaced: 0 };
  sum.rules -= sum.sheets;
  if (a.length !== b.length) { fail(`${f}: ${a.length} rules as written, ${b.length} stripped`); return sum; }
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    if (flat(a[i]) === flat(b[i])) { sum.spaced++; continue; }
    let at = 0; while (a[i][at] === b[i][at]) at++;
    fail(`${f}: rule ${i} changed: ...${show(a[i].slice(Math.max(0, at - 30), at + 40))} became ...${show(b[i].slice(Math.max(0, at - 30), at + 40))}`);
    if (fails > 20) break;
  }
  return sum;
}

(async () => {
  let acorn = null, chromium = null;
  try { acorn = require('internal/deps/acorn/acorn/dist/acorn'); } catch (e) {}
  try { chromium = require('playwright').chromium; } catch (e) {}

  const written = build({ KEEP_COMMENTS: '1' }), stripped = build({ KEEP_COMMENTS: '' });
  const files = ['index.html', 'drive/index.html', '404.html', 'fragment.html'].filter(f => fs.existsSync(path.join(written, f)));
  const browser = chromium ? await chromium.launch() : null;
  try {
    for (const f of files) {
      const was = fs.readFileSync(path.join(written, f), 'utf8'), now = fs.readFileSync(path.join(stripped, f), 'utf8');
      const a = cut(was), b = cut(now), gz = s => zlib.gzipSync(s, { level: 9 }).length;
      console.log(`\n${f}`);
      console.log(`  size      ${kb(Buffer.byteLength(was))} KB raw, ${kb(gz(was))} KB gzip as written; ${kb(Buffer.byteLength(now))} KB raw, ${kb(gz(now))} KB gzip stripped`);
      if (a.rest !== b.rest) fail(`${f}: something outside the scripts and stylesheets changed`);
      else console.log(`  markup    identical outside ${a.scripts.length} scripts and ${a.styles.length} stylesheets (${kb(Buffer.byteLength(a.rest))} KB)`);
      if (acorn) {
        const before = fails, s = scripts(acorn, f, a.scripts, b.scripts);
        if (fails === before) console.log(`  scripts   ${b.scripts.length} of ${b.scripts.length}: same ${s.tokens} tokens, same tree of ${s.nodes} nodes; ${s.strings} strings, ${s.templates} template parts and ${s.regexps} regular expressions identical (${kb(s.chars)} KB of text); ${s.gone} comments gone, ${s.kept.length} kept`);
        for (const t of s.kept) console.log(`            kept: ${t}`);
      }
      if (browser) {
        const before = fails, s = await styles(browser, f, [written, stripped]);
        if (fails === before) console.log(`  styles    ${s.sheets} stylesheets, ${s.rules} rules: same selectors and declarations in the same order` + (s.spaced ? ` (in ${s.spaced} of them a value with var() is kept as typed, and differs only in white space or a comment between two tokens)` : ''));
      }
    }
  } finally {
    if (browser) await browser.close();
    fs.rmSync(written, { recursive: true, force: true });
    fs.rmSync(stripped, { recursive: true, force: true });
  }
  console.log('');
  if (!acorn) { fails++; console.log('scripts NOT PROVEN: this Node did not give up its acorn. Run it as: node --expose-internals tools/strip-proof.js'); }
  if (!chromium) { fails++; console.log('styles NOT PROVEN: needs Playwright: npm i -g playwright && npx playwright install chromium'); }
  console.log(fails ? 'NOT PROVEN' : 'proven: stripped and as written are the same pages');
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error('FAILED: ' + e.message); process.exit(1); });
