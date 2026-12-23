# Immersion — the 3D layer (`src/fx/`, `src/drive/fx/`)

The tape is now a place. A shared, dependency-free WebGL2 core drives every 3D
surface; the original CSS/SVG/2D site stays underneath as the complete
fallback. This file is the contract modules build against.

## Laws

1. **Zero external requests, zero libraries, zero binary assets.** Everything is
   procedural: shaders, generated geometry, WebAudio.
2. **Fallback is the original site.** `ACI.GL.supported()` false (no WebGL2,
   software renderer, `?gl=0`), a compile throw, or a lost context means the
   CSS/SVG version shows, untouched. A module only hides what it replaces AFTER
   its first good frame, via its own class on `<html>` (`gl-world`, `gl-globe`…)
   and removes that class when the context is lost.
3. **FX off / reduced motion** (`ACI.rm()`, `ACI.on('fx', fn)`, also CSS
   `html.rm` + `@media (prefers-reduced-motion: reduce)`): render ONE static
   frame and stop, repainting only on resize or scroll position change. No
   camera moves, no flashes, no autonomous motion. Toggling back must resume.
4. **Flash safety (WCAG 2.3.1):** no full-field luminance flash more than 3/s;
   beat reactions are glows, never strobes.
5. **Only render what's visible.** IntersectionObserver plus `document.hidden`.
   Use the shared ticker `ACI.addTask(fn)`: `fn(tMs)` per frame, return `false`
   to leave the loop. Never leave an idle rAF running. No allocation-heavy
   frame loops, no layout reads inside a frame.
6. **One claim on the GPU.** A module running a heavy canvas calls
   `ACI.claim('name', true)` while visible and `false` after; the world throttles.
7. **Text stays readable, controls stay real.** Real buttons/links, visible
   focus, labelled, keyboard reachable, touch targets of 44px on phones, canvases
   `aria-hidden` or `role="img"` + label. No keyboard capture unless the module
   is active; never steal page scroll (globe drag = `touch-action: pan-y`).
8. **House style.** ES5-flavoured `var`/`function` IIFEs, comments that explain
   *why*, names prefixed per module (`.dk-`, `.ar-`, `.gb-`, `.fd-`, `.bt-`).
   Palette and fonts from the CSS variables in `src/01-style-a.html`. Copy voice:
   dry, confident, 1986 operator. Fictional track/artist names only; no invented
   facts, clients, numbers or testimonials about the real company.

## Files and build

`node build.js`: `src/fx/NAME.css` joins the page stylesheet, `src/fx/NAME.html`
replaces `<!--FX:NAME-->` in `src/03-body.html`, `src/fx/NAME.js` is emitted in its
own `<script>` after the house script. `src/drive/fx/*` does the same for Side B
(loaded with `00-gl.js` *before* `03-app.html`). `{{SITE}}` expands to the served
URL. Placeholders of the form double-underscore CAPS double-underscore are reserved.

## `window.ACI` (Side A)

| member | what |
|---|---|
| `on(ev, fn)` | `fx` (motion toggled), `radio` (on/off), `track` (record changed), `log` (fleet log line), `boot` (curtain gone) |
| `emit(ev, data)` | same bus |
| `rm()` | motion currently reduced? |
| `addTask(fn)` | shared rAF loop |
| `audio()` | `{on, level, bass, mid, high, beat, spectrum[512], wave[1024]}`, 0..1 smoothed; idles gently with the radio off |
| `radio` | `on() set(bool) tracks[{title,bpm}] index() tune(i) intercept()`; `set(true)` must run inside a real gesture |
| `wake()` | inside a gesture: `{ctx, bus, noise}` for a module's own sounds, independent of the radio; the context may suspend when the radio is turned off or the tab hides, so call it again on each start |
| `claim(who, held)` / `claimed` | GPU arbitration |
| `burst(ch, name)` | channel-change static |
| `log(msg)` | write to the fleet log (`'VERB, PLACE'`) |
| `hubs` | the seven hubs `{key,title,status,lat,lon}` once the map has built |
| `store` | sessionStorage facade; `daySeed()` UTC day int |
| `GL` | the engine, see `src/fx/00-gl.js` |

## `ACI.GL`

`supported() create(canvas,{alpha,antialias,onLost,onRestored}) prog(gl,vs,fs)
quad(gl) QUAD_VS mesh(gl,prog,attrs,idx) box() post(gl,opts) governor(opts) m4 NOISE
mulberry coarse force`. Scenes render through `post` (MSAA, HDR when available,
bloom pyramid, aberration/grain/vignette grade). Build shaders with `GL.warm(gl, GL.POST.concat([[vs, fs, attribs?], ...]), done)`
so the page never freezes on a compile, and hand back to the fallback when
`governor.beaten()` says the device can't keep up. Canvas sizing always goes through
`governor`, which trades resolution for frame rate.

## Debug switches

`?gl=1` force 3D on (software renderers, screenshots) · `?gl=0` force the fallback ·
`?glq=0.5` pin render scale ·
`?gl=1&bt=2.1` freeze the cold open at that second.
