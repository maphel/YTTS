// The live canary must skip, not fail, when YouTube serves a block page instead of the watch
// page (#51). The block pages are rebuilt here from the canary's own failure reports.
import { test, expect } from '@playwright/test';
import { blockedReason } from './live/blocked.mjs';

const WATCH_URL = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

async function serve(page, body) {
  await page.route('https://www.youtube.com/**', (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html lang="en"><body>${body}</body></html>`,
  }));
  await page.goto(WATCH_URL);
}

test('recognises the "unusual traffic" reCAPTCHA page served for the watch URL', async ({ page }) => {
  // Text of the page from the report of run 45210718728 (2026-11-23).
  await serve(page, `<hr><iframe title="reCAPTCHA"></iframe><hr>
    <b>About this page</b><br><br>
    Our systems have detected unusual traffic from your computer network. This page checks to see
    if it's really you sending the requests, and not a robot. <a href="#">Why did this happen?</a>
    <br><br>IP address: 192.0.2.1<br>Time: 2026-11-23T15:57:32Z<br>URL: ${WATCH_URL}`);
  expect(await blockedReason(page)).toMatch(/unusual traffic/i);
});

test('recognises a redirect to google.com/sorry/ whatever the page says', async ({ page }) => {
  await page.route('https://www.google.com/sorry/**', (route) => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><html lang="en"><body></body></html>',
  }));
  await page.goto(`https://www.google.com/sorry/index?continue=${encodeURIComponent(WATCH_URL)}`);
  expect(await blockedReason(page)).toMatch(/unusual traffic/i);
});

test('recognises the "confirm you\'re not a bot" player message', async ({ page }) => {
  await serve(page, '<ytd-app><div id="player">Sign in to confirm you’re not a bot</div></ytd-app>');
  expect(await blockedReason(page)).toMatch(/bot check/i);
});

test('does not report an ordinary watch page as blocked', async ({ page }) => {
  await serve(page, '<ytd-app><ytd-watch-flexy video-id="jNQXAC9IVRw"><video></video></ytd-watch-flexy></ytd-app>');
  expect(await blockedReason(page)).toBe('');
});
