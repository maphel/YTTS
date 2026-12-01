// Did YouTube serve a block page instead of the watch page? Then the extension cannot be judged
// and the canary skips. Kept apart from live.spec.mjs so the fixture suite can test it
// (tests/canary-blocked.spec.mjs) without the network.

// Returns the reason as text, or '' when nothing known is blocking the page.
export async function blockedReason(page) {
  // Measured 2026-11-23 (#51): the watch URL answers 302 to google.com/sorry/index (HTTP 429),
  // Google's "unusual traffic" reCAPTCHA page.
  if (new URL(page.url()).pathname.startsWith('/sorry/')) {
    return 'YouTube redirected to Google\'s "unusual traffic" reCAPTCHA page for this IP';
  }
  // Not measured: the same page without the redirect. Only where YouTube's app is absent, so a
  // video title or comment containing the phrase cannot skip a run.
  if (!(await page.locator('ytd-app').count())
    && await page.getByText(/detected unusual traffic/i).count()) {
    return 'Google served its "unusual traffic" reCAPTCHA page to this IP';
  }
  if (await page.getByText(/confirm you.re not a bot/i).count()) {
    return 'YouTube asked for a bot check from this IP';
  }
  return '';
}
