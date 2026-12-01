// Did YouTube serve a block page instead of the watch page? Then the extension cannot be judged
// and the canary skips. Kept apart from live.spec.mjs so the fixture suite can test it
// (tests/canary-blocked.spec.mjs) without the network.

// Returns the reason as text, or '' when nothing known is blocking the page.
export async function blockedReason(page) {
  if (await page.getByText(/confirm you.re not a bot/i).count()) {
    return 'YouTube asked for a bot check from this IP';
  }
  // Google's reCAPTCHA interstitial. It is served under the watch URL itself (measured
  // 2026-11-23, #51) or after a redirect to google.com/sorry/.
  if (new URL(page.url()).pathname.startsWith('/sorry/')
    || await page.getByText(/detected unusual traffic/i).count()) {
    return 'Google served its "unusual traffic" reCAPTCHA page to this IP';
  }
  return '';
}
