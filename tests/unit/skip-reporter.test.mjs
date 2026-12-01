// The live canary's reporter (#54): skip reasons must reach the log and the step summary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SkipReporter, { summarize } from '../live/skip-reporter.mjs';

const REASON = 'YouTube redirected to a consent page.';

test('summarize lists each skipped test with its reason', () => {
  const { text, warning, markdown } = summarize([
    { title: 'loads a transcript', status: 'passed', reason: '' },
    { title: 'follows navigation', status: 'skipped', reason: REASON },
  ]);
  assert.deepEqual(text, [`Skipped: follows navigation: ${REASON}`]);
  assert.equal(warning, '');
  assert.match(markdown, /\| loads a transcript \| passed \| – \|/);
  assert.match(markdown, /\| follows navigation \| skipped \| YouTube redirected to a consent page\. \|/);
  assert.doesNotMatch(markdown, /did not test/);
});

test('summarize warns when every test was skipped and names each distinct reason once', () => {
  const { warning, markdown } = summarize([
    { title: 'a', status: 'skipped', reason: REASON },
    { title: 'b', status: 'skipped', reason: REASON },
    { title: 'c', status: 'skipped', reason: 'Bot check.' },
  ]);
  assert.equal(warning, `All 3 live tests were skipped; the extension was not tested. ${REASON} | Bot check.`);
  assert.match(markdown, /did not test the extension/);
});

test('summarize does not warn for an empty run or a failed test', () => {
  assert.equal(summarize([]).warning, '');
  assert.equal(summarize([
    { title: 'a', status: 'skipped', reason: REASON },
    { title: 'b', status: 'failed', reason: '' },
  ]).warning, '');
});

test('summarize keeps a reason with line breaks and pipes on one table row and one log line', () => {
  const { text, warning, markdown } = summarize([{ title: 'a | b', status: 'skipped', reason: 'first\nsecond | third' }]);
  assert.deepEqual(text, ['Skipped: a | b: first second | third']);
  assert.doesNotMatch(warning, /\n/);
  assert.match(markdown, /\| a \\\| b \| skipped \| first second \\\| third \|/);
});

test('summarize says so when a skip has no reason', () => {
  assert.deepEqual(summarize([{ title: 'a', status: 'skipped', reason: '' }]).text, ['Skipped: a: no reason given']);
});

test('the reporter keeps the last attempt of a retried test and writes the step summary', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ytts-reporter-'));
  const summaryFile = join(dir, 'summary.md');
  const saved = { summary: process.env.GITHUB_STEP_SUMMARY, actions: process.env.GITHUB_ACTIONS, log: console.log };
  const lines = [];
  process.env.GITHUB_STEP_SUMMARY = summaryFile;
  process.env.GITHUB_ACTIONS = 'true';
  console.log = (line) => lines.push(line);
  t.after(() => {
    console.log = saved.log;
    for (const [key, value] of [['GITHUB_STEP_SUMMARY', saved.summary], ['GITHUB_ACTIONS', saved.actions]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    rmSync(dir, { recursive: true, force: true });
  });

  const reporter = new SkipReporter();
  const flaky = { id: '1', title: 'loads a transcript', annotations: [] };
  reporter.onTestEnd(flaky, { status: 'failed', annotations: [] });
  reporter.onTestEnd(flaky, { status: 'skipped', annotations: [{ type: 'skip', description: REASON }] });
  reporter.onTestEnd({ id: '2', title: 'follows navigation', annotations: [{ type: 'skip', description: 'Bot check.' }] }, { status: 'skipped' });
  reporter.onEnd();

  assert.deepEqual(lines, [
    `Skipped: loads a transcript: ${REASON}`,
    'Skipped: follows navigation: Bot check.',
    `::warning title=Live canary::All 2 live tests were skipped; the extension was not tested. ${REASON} | Bot check.`,
  ]);
  const summary = readFileSync(summaryFile, 'utf8');
  assert.match(summary, /### Live canary/);
  assert.match(summary, /\| loads a transcript \| skipped \| YouTube redirected to a consent page\. \|/);
});
