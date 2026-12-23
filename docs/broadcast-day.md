# The Broadcast Day — CH 06/CH 07/Skywave systems

Side A is a service as well as a diorama: the site explains itself (ACI
TEXT), takes structured traffic (the desk), and runs a daily ARG loop across
radio, teletext, and contact. Everything below is procedural,
zero-request, and lives in `src/03-body.html` (markup), `src/02-style-b.html`
(styles), and `src/05-app.html` (modules at the end of the IIFE).

## The shared seed

`mulberry32(daySeed())` in `05-app.html` — one deterministic PRNG keyed to the
UTC date, so every visitor on the same broadcast day sees the same paperwork:

- **Codeword** — `codewordFor(offsetDays)` picks from `ITC_WORDS` (all five
  letters, never a J: P888 promises FIVE GROUPS and the square files J under I).
- **REF number** — `refNum()` gives the day's `86-XXXX` file reference; it
  appears on the desk and in every composed subject line.
- **P500 HUBS TODAY** — hub conditions roll daily (`daySeed(0) ^ 0x7EB5` so the
  conditions don't correlate with the codeword pick); local times are real
  (`Intl.DateTimeFormat` with per-hub IANA zones).
- **Broadcast day** — days since 2026-01-01, printed on P500.

## CH 07 — ACI TEXT

Stacked real `<article class="tt-page">`s inside `#ttScreen`. With no JS the
section reads top-to-bottom as a plain document (`html:not(.js)` hides only
the keypad). The JS module adds `.live` to collapse it into a one-page
decoder:

- Page numbers dial via on-screen keypad, keyboard digits, FASTEXT colour
  keys, or index links (real `#tt-NNN` anchors, so they still work no-JS by
  jumping down the stack).
- Keyboard digits dial only while the section is on screen
  (IntersectionObserver) and focus is inside the set: `#ttScreen` is
  focusable and takes focus on a click or a Tab. A single-key shortcut that
  fires from anywhere on the page is a trap for speech and switch users.
  They never dial from a form field, with the Remote open, or on a
  `defaultPrevented` event. The line that tells a visitor so (`#ttKbdTip`)
  is hidden on touch-only devices.
- A page change opens the new page on its top line: where the screen's top
  has scrolled above the bar, the window is cut back to it (not during a
  glide, which has its own destination).
- The row-reveal paints rows in scanline order: each child gets `--r` at init;
  CSS staggers `animation-delay: calc(var(--r) * 42ms)`. Dual RM kill.
- Unknown page: the P-number turns red, the status line says
  `Page NNN not in service`, and it reverts after 950 ms.
- The mosaic wordmark is decoded from bitmask strings into SVG rects at init —
  the same trick a SAA5050 pulled with 2×3 sixels, done in ~20 lines.
- P888 (CIPHER DESK) is deliberately not in the index; the numbers station's
  ticker and the fleet log point to it.

## CH 06 — The Traffic Desk

The desk is a real `<form>` (one message field; the subject class, name and
codeword fold away in `#deskMore`) that live-composes an honest `mailto:`
into `#btnRec`. Law: the UI promises *filing*, never *receipt* ("handed to
your email app. Not sent yet: you press send there.").

- **What is composed.** Subject: the topic (`Prospecting enquiry`, `Venture
  enquiry`, `Press enquiry` or `Enquiry`), then `from NAME` if a name was
  given, `[ACI-86-XXXX]`, and `[AUTH]` for a verified codeword. Body: the
  visitor's message, a `---` rule, then `Ref:`, `About:`, `From:` and
  `Codeword:` lines (the last two only when given) and `Sent from the contact
  desk at Andrew Caleb International`. Line breaks are CRLF, as `mailto:`
  wants them.
- **Three ways out, co-equal.** Press Rec opens the mail app. Open in Gmail
  and Open in Outlook (`#viaGmail`, `#viaOutlook`) open a webmail compose in
  a new tab for a device with no mail app. Copy Message (`#copyTx`) puts
  `To:`, `Subject:` and the body on the clipboard.
- A blank tape is refused: every route asks for a message first. A message
  too long for a `mailto:` (a link over 1900 characters) goes to the
  clipboard instead, and the mail app opens addressed and titled with a
  note to paste it.
- The textarea is the tape: 1400 chars ≈ 90 seconds; `TAPE REM M:SS` counts
  down and the supply reel's pancake radius drains into the take-up reel
  (SVG `r` attributes, updated on input only).
- Reels spin and the VU needle kicks with keystroke cadence through the shared
  `addTask` ticker (velocity decay; the task returns false when settled so the
  rAF loop can sleep). All of it is `aria-hidden` decoration; RM keeps it
  static while the form stays fully functional.
- REC adds a DTMF dial-out — three genuine 852+1477 Hz "9"s for 99.9 — before
  the answering-machine tone. Gated on `AE.on` like all SFX.
- The codeword field checks against today's and yesterday's word (UTC-midnight
  grace); a match flips the status line (`Codeword accepted. You were really
  listening.`) and stamps `[AUTH]` on the subject.
- Save our contact card (`#ejectCard`) downloads a client-side vCard (Blob +
  `a[download]`, `andrew-caleb-aci.vcf`, zero requests).
- The draft survives a reload through the `store` facade (`aci_desk`: the
  message, the name and the subject class).
- `ACI.ask({cls, line})` brings a visitor to the desk from elsewhere on the
  page (the fleet's and the globe's Send Us to PLACE keys, a broadcast's
  viewer in CH 04, Showtime's last card): it sets the subject class, writes
  a first line where the tape is blank or holds a line the page wrote
  itself, and puts the cursor in the message.

## Skywave Intercept — the numbers station

`itcArm()` is called by `radioOn` (cleared by `radioOff`): every 4–7 radio
minutes, gated on `AE.on && !document.hidden`, the record ducks under it
(`desk.fade(DUCK)`, to 0.14: the record's own schedule is never touched), a
filtered-noise carrier swells, a minor interval signal plays twice, and five
two-figure groups beep out (dual sines pitched by digit, scheduled on the WebAudio
clock). The ticker narrates in step; the `intercepting` flag keeps
`npUpdate()` out until MSG ENDS (same ownership pattern as `spooling` on the
tape counter). Afterwards the fleet log gets `INTERCEPT LOGGED, SEE TEXT P888`;
the FIXED log pool also carries `INTERCEPT FILED, SEE TEXT P888` in its
regular rotation (and the reduced-motion static log includes it), so the
breadcrumb reaches radio-off visitors too: the loop's true silent path.
Debug: `ACI.dbg.intercept()` on a rig (Debug switches in
`docs/immersion.md`), or `ACI.radio.intercept()`.

Decode: groups are row-col on P888's Polybius square → the day's codeword →
the desk's codeword field → `[AUTH]` in the owner's inbox. That subject flag
is the point: it marks correspondents who actually explored the tape.

## The Remote

`#remote` is a `popover` (top layer — clears the fx stack with no z-index),
opened by the declarative `popovertarget` chip in the HUD, animated in via
`@starting-style` + `transition-behavior: allow-discrete`. Channel keys are
real `data-ch` anchors, so they ride the existing nav delegation (burst +
scroll + focus) and work no-JS; FX/FM call the canonical functions directly
(`toggleFx` / `setAudio`) so the audio resume runs inside the real
activation — a synthetic `.click()` was observed leaving the context
suspended on first press; only Rew delegates via `rewBtn.click()`. Digits
1 to 9 punch the nine channels while it's open (document-level capture handler, since
popovers don't autofocus and the teletext dialer registered earlier). Share
hands the current channel's address to the system share sheet, or the
clipboard where there is none. Play the Whole Tape is the handset's copy of
the Play key (`docs/immersion.md`, Showtime), and `P` presses it while the
Remote is open. Feature-detect hides the chip where popover
is unsupported. On phones it docks as a bottom sheet; in a window under
520 px tall it lies down in two columns.

## Tape Remaining (HUD gauge)

Pure CSS scroll-driven animation inside
`@supports (animation-timeline: scroll())`: the reels turn with the scroll,
the supply pancake shrinks while the take-up grows (`tgspin`, `tgshrink`,
`tggrow` on `scroll(root)`). Zero JS, zero rAF cost. A browser without scroll
timelines never sees it (`display: none` outside the `@supports`), and it
goes with the CH readout it sits beside: hidden from 1180 px wide down.
Dual RM kill. It is a separate read-only surface from the tape counter.

## Eject Sequence (Side A ↔ Side B)

The side change is the flip (`src/flip/`, The flip in `docs/immersion.md`):
one continuous shot over the page load, run by the Web Animations API on
both documents. There is no View Transition.
`<script type="speculationrules">` prerenders the other side on hover intent
(`eagerness: moderate`), which is safe because Side B self-heals zero-size
loads (`src/drive/03-app.html`, the `vh < 2` power-on recovery) and neither side
starts a 3D picture until it is actually opened.

## The html.js law

JS-only chrome gates on `html.js` (class added by the boot inline script),
because the head `<noscript>` block **cannot** hide anything that declares its
own `display` in the body stylesheet: the body sheet wins the cascade. A
curtain left to the noscript block would never lift for a no-JS visitor
(`.boot` is `display:flex`). Hidden on `html:not(.js)`: `.boot`, the desk,
the teletext keypad (`.tt-panel`), the remote's JS keys (`.rc-js`), the
deck's panel (`.dk-panel`), the HUD's FX and radio keys, the address's Copy
key (`#copyEmail`), the footer's Rew key (`#rewBtn`), and any copy marked
`.jsonly`. The other way round, the desk's plain Press Rec for a visitor
without JS (`.nojs-actions`) is hidden on `html.js`. Rule: never add a
JS-only element to the noscript list; gate it on `html.js`.
