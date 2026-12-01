// The live canary must skip, not fail, when YouTube serves a block page instead of the watch
// page (#51). The reCAPTCHA page is rebuilt from the canary's failure report; the bot-check
// message is written by hand.
import { test, expect } from '@playwright/test';
import { blockedReason } from './live/blocked.mjs';

const WATCH_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';
const SORRY_URL = `https://www.google.com/sorry/index?continue=${encodeURIComponent(WATCH_URL)}`;

// Text of the page from the report of run 45210718728 (2026-11-23), with a documentation IP.
const RECAPTCHA_PAGE = `<hr><iframe title="reCAPTCHA"></iframe><hr>
  <b>About this page</b><br><br>
  Our systems have detected unusual traffic from your computer network. This page checks to see
  if it's really you sending the requests, and not a robot. <a href="#">Why did this happen?</a>
  <br><br>IP address: 192.0.2.1<br>Time: 2026-11-23T15:57:32Z<br>URL: ${WATCH_URL}`;

const html = (body) => ({
  contentType: 'text/html; charset=utf-8',
  body: `<!doctype html><html lang="en"><body>${body}</body></html>`,
});

async function serveWatchPage(page, body) {
  await page.route('https://www.youtube.com/**', (route) => route.fulfill(html(body)));
  await page.goto(WATCH_URL);
}

// In the report the watch URL answered 302 to this URL. The test opens it directly: a routed
// redirect of a navigation is not followed by Playwright.
test('recognises Google\'s reCAPTCHA page where the failure report ended up', async ({ page }) => {
  await page.route('https://www.google.com/sorry/**', (route) => route.fulfill({ status: 429, ...html(RECAPTCHA_PAGE) }));
  await page.goto(SORRY_URL);
  expect(await blockedReason(page)).toMatch(/redirected.*reCAPTCHA/i);
});

test('recognises the redirect whatever the page says', async ({ page }) => {
  await page.route('https://www.google.com/sorry/**', (route) => route.fulfill({ status: 429, ...html('') }));
  await page.goto(SORRY_URL);
  expect(await blockedReason(page)).toMatch(/redirected.*reCAPTCHA/i);
});

test('recognises the reCAPTCHA page served without a redirect', async ({ page }) => {
  await serveWatchPage(page, RECAPTCHA_PAGE);
  expect(await blockedReason(page)).toMatch(/served.*reCAPTCHA/i);
});

test('recognises the "confirm you\'re not a bot" player message', async ({ page }) => {
  await serveWatchPage(page, '<ytd-app><div id="player">Sign in to confirm you’re not a bot</div></ytd-app>');
  expect(await blockedReason(page)).toMatch(/bot check/i);
});

test('does not report an ordinary watch page as blocked', async ({ page }) => {
  // The reCAPTCHA phrase in a recommended video's title and in page data must not skip a run.
  await serveWatchPage(page, `<ytd-app>
    <ytd-watch-flexy video-id="jNQXAC9IVRw"><video></video></ytd-watch-flexy>
    <div id="related"><a href="/watch?v=x">Fix: Our systems have detected unusual traffic</a></div>
    <script type="application/json">{"title":"Our systems have detected unusual traffic"}</script>
  </ytd-app>`);
  expect(await blockedReason(page)).toBe('');
});
