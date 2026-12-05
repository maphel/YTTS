# Lessons Learned

## 2026-12-05 — YouTube's newer transcript panel flashed on every load and stayed open on failure (#65)

**Symptom:** On each transcript load the native panel was visible for about 0.2 s and moved the
recommendations by about 180 px. When YouTube delivered no transcript, the panel showed its spinner
for 15 s and stayed open afterwards. Found by measuring frames on youtube.com, not by a test.
**Root cause:** "The panel YTTS opened" was guessed in three places (CSS hiding, closing, focus
hand-back), each from the segments inside the panel. YouTube's newer panel has no `target-id`, so
without segments nothing recognised it. The fixture's panel always had a `target-id`.
**Fix:** `trackOpenedPanel()` finds the panel once, when it becomes expanded, and marks it with
`data-ytts-scrape`; hiding, focus hand-back and closing use the mark. The fixture has a panel
variant without `target-id`.
**Prevention:** One fact, one place: when a second piece of code needs to know the same thing,
share the answer instead of re-deriving it. Do not identify YouTube's elements by content that
arrives later. Measure what is visible frame by frame; "hidden once loaded" is not "never visible".

## 2026-12-03 — Loading a transcript took keyboard focus away (#59)

**Symptom:** After **Allow transcripts** by keyboard, focus was on `<body>`. The first fix (focus
the expand button when the consent button is removed) passed in the fixture and did nothing on
youtube.com.
**Root cause:** Two causes. The card removed its focused button, and YouTube focuses the transcript
panel's title when the panel opens. The panel YTTS opens is invisible and closed again, so focus
ended on `<body>` on every transcript load, from wherever it was, a search box included. The
fixture's panel never took focus.
**Fix:** While the panel YTTS opened is open, focus entering it is handed straight back
(`keepFocusOutOfNativePanel`); the card passes focus on when it removes its consent button. The
fixture's panel now focuses its title like YouTube's.
**Prevention:** A fix for behaviour on youtube.com is not done when the fixture is green: run it
against the real page before the PR. Opening YouTube's own UI has side effects beyond the DOM that
is scraped (focus here); when the fixture opens something, give it those side effects.

## 2026-12-03 — Space on the card's buttons played the video instead (#56)

**Symptom:** On youtube.com Space did not expand the card, allow transcripts, copy or seek; the
video played or paused. Enter worked. Found in a scripted manual pass, not by the test suite.
**Root cause:** YouTube handles Space in a bubble-phase listener on `document` and cancels `keydown`
and `keyup`, also while a button has focus, so the browser never clicks it. The fixture had no such
listener, so the keyboard test pressed Space successfully.
**Fix:** For a control reached by keyboard, the card stops Space from propagating (`keydown` and
`keyup`); the browser's click stays trusted. A control focused by a mouse click leaves Space to
YouTube, so "click a line, press Space to pause" still works. The fixture now cancels Space on
`document` like YouTube.
**Prevention:** When the fixture and youtube.com disagree, give the fixture YouTube's behaviour
first, then fix. Page-level key handlers are part of what the fixture has to imitate. When taking a
key away from the page, test the mouse flow too: the first fix broke "click, then Space" and only
the review noticed. `:focus-visible` cannot separate the two: Chromium sets it on any key press.

## 2026-12-01 — Live canary reported Google's reCAPTCHA page as a breakage (#51)

**Symptom:** Nightly canary failed on 2026-11-16 and 2026-11-23 with `#ytts-panel` not found, then
passed again without any change.
**Root cause:** On 2026-11-23 (confirmed from the report's traces) the watch URL answered 302 to
`google.com/sorry/index` (HTTP 429), Google's "unusual traffic" reCAPTCHA page for the runner's IP.
The canary only recognised YouTube's "confirm you're not a bot" message, so it waited for a card on
a page that was not YouTube. 2026-11-16 showed the same symptom; its report had expired, so the
same cause is assumed, not verified.
**Fix:** `tests/live/blocked.mjs` recognises the `/sorry/` redirect (and the same page without a
redirect, where YouTube's app is absent) and the canary skips; `tests/canary-blocked.spec.mjs`
rebuilds the redirect and the page from the failure report.
**Prevention:** Before reading a canary failure as a YouTube change, open the report's screenshot
and the trace's network log within the 14 days the artifact is kept. A failure where the card never
appears is first a question of what page was served. The page text can mislead: the block page
prints the watch URL although the browser is on `google.com`.

## 2026-11-13 — Chapter headings missing with the view-model transcript panel (#45)

**Symptom:** Live canary: 0 chapter headings in the card for a video with 21 chapters; segments fine.
**Root cause:** The view-model panel renders chapters as `timeline-chapter-view-model > h3`, not as
`ytd-transcript-section-header-renderer`. The fixture used the legacy chapter header for both segment
variants, so only the live canary could notice.
**Fix:** `CHAPTER_SEL` matches both; the fixture renders each variant's own chapter markup.
**Prevention:** When YouTube ships a second DOM variant, give the fixture that variant's markup for
every element YTTS reads, not only the one that first broke.

## 2026-11-09 — Card invisible in narrow windows (#23)

**Symptom:** Below about 1000 px viewport width the card disappeared; found while rendering the
640 × 400 store screenshot.
**Root cause:** YouTube's single-column layout sets `#secondary` to `display: none` and moves
`#related` into `#primary #below`; the card stayed in the hidden `#secondary-inner`. Only the wide
classic and side-rail layouts had been checked.
**Fix:** When `#secondary` is not rendered, the card goes before the visible `#primary #related`
(like the side-rail layout) and back to the sidebar when the window widens; fixture test with
`setColumns(1|2)`.
**Prevention:** Check every placement change at a narrow width too (CONTRIBUTING.md manual pass).

## 2026-11-09 — Automated Chromium: `get_transcript` videos refused, `get_panel` videos work

**Symptom:** The screenshot script's long talk never loaded; YouTube's own panel stayed empty too.
**Root cause:** Per video, YouTube loads the transcript via `/youtubei/v1/get_panel` (view-model
panel) or the legacy `/youtubei/v1/get_transcript`. In automated Chromium many `get_transcript`
videos got HTTP 400 while `get_panel` videos loaded (4 of 4 vs. 2 of 2 measured).
In a normal Chrome both kinds load (maintainer check, 2026-11-09): the refusal is specific to
automated browsers, not a problem for users.
**Fix:** The screenshot script uses a `get_panel` video (`rfscVS0vtbw`). The live canary keeps its
`get_transcript` chapters video (`zjkBMFhNj_g`): the measured `get_panel` videos had no chapter
headers, and a refused request already counts as inconclusive there.
**Prevention:** When a live run fails, check which endpoint the video uses before suspecting YTTS.

## 2026-11-08 — YouTube sometimes does not load its own transcript panel

**Symptom:** Live canary: card stuck on "Loading", then "could not be loaded"; YouTube's native panel
also showed only a spinner, with and without the extension, in bundled Chromium and in Chrome.
**Root cause:** YouTube-side: after many automated runs from one IP (and in automated browsers) the
transcript request is throttled or refused. Not an extension bug.
**Fix:** When YTTS fails, the live canary checks independently of YTTS's selectors whether YouTube
delivered: button by accessible name (it is hidden in the collapsed description), data by network.
The view-model panel loads via `/youtubei/v1/get_panel`, the legacy one via `get_transcript` (400 when
refused). Skip only if neither returned transcript data; a mutation test (renamed segment selector)
confirmed the canary then fails instead of skipping.
**Prevention:** Never treat a live failure as a regression without that independent control, and
never build the control on the selectors under test.

## 2026-11-08 — Stale transcript button after SPA navigation (#11)

**Symptom:** Navigating to a video without a transcript could reopen the previous video's transcript.
**Root cause:** Measured on youtube.com: the URL changes first; `ytd-watch-flexy[video-id]` and the
description (with its transcript button) follow ~0.8 s later, longer than the old 600 ms grace.
**Fix:** Wait (best effort, 3 s) for `video-id` to match the URL before using the button.
**Prevention:** Regression e2e test with a delayed `video-id` fixture; it fails without the fix.

## 2026-11-08 — Off-screen native panel never loads transcript segments

**Symptom:** "Transkript konnte nicht geladen werden." — native panel opened, 0 segments after 10 s.
**Root cause:** Panel was hidden via `position:fixed; left:-10000px`. YouTube lazy-loads the
segment list when it becomes visible (IntersectionObserver), so off-screen = never loads.
**Fix:** Hide with `opacity:0; pointer-events:none; z-index:-1` at `left:0; top:0` → 1162 segments in ~0.6 s.
**Prevention:** AGENTS.md hard rule 5.

## 2026-11-08 — Direct transcript APIs blocked for third parties

**Symptom:** `captionTracks[].baseUrl` (`/api/timedtext`, `fmt=json3`) → 200 with empty body;
`POST /youtubei/v1/get_transcript` → 400 "Precondition check failed" (even with page params + client headers).
**Root cause:** YouTube requires a PoToken (timedtext) / internal attestation (get_transcript).
**Fix:** Scrape YouTube's own transcript panel from the DOM instead.
**Prevention:** AGENTS.md hard rule 4. Re-test these APIs before trying to "simplify" back to them.

## 2026-11-08 — Trusted Types on youtube.com

**Symptom:** Injecting a script via `<script>` text failed: "This document requires 'TrustedScript' assignment".
**Root cause:** youtube.com enforces Trusted Types.
**Fix:** Build all UI with DOM APIs; inject test scripts with `page.addInitScript`.
**Prevention:** AGENTS.md hard rule 3.
