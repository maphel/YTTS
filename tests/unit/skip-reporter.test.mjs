// The live canary's reporter (#54): skip reasons must reach the log and the step summary.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import SkipReporter, { summarize, SKIPPED_AFTER_FAILURE, DID_NOT_RUN } from '../live/skip-reporter.mjs';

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

test('summarize does not call an incomplete run "all skipped"', () => {
  const rows = [{ title: 'a', status: 'skipped', reason: REASON }];
  assert.equal(summarize(rows, 'interrupted').warning, '');
  assert.equal(summarize(rows, 'timedout').warning, '');
  assert.equal(summarize([...rows, { title: 'b', status: DID_NOT_RUN, reason: '' }]).warning, '');
});

test('summarize keeps a failure before a skipped retry out of "all skipped"', () => {
  const { text, warning, markdown } = summarize([
    { title: 'a', status: SKIPPED_AFTER_FAILURE, reason: REASON },
    { title: 'b', status: 'skipped', reason: REASON },
  ]);
  assert.deepEqual(text, [`Skipped after a failed attempt: a: ${REASON}`, `Skipped: b: ${REASON}`]);
  assert.equal(warning, '');
  assert.match(markdown, /\| a \| skipped after a failed attempt \| YouTube redirected to a consent page\. \|/);
});

// Runs the reporter the way Playwright drives it and returns what it printed and wrote.
function runReporter(t, drive, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'ytts-reporter-'));
  const summaryFile = join(dir, 'summary.md');
  const saved = { summary: process.env.GITHUB_STEP_SUMMARY, actions: process.env.GITHUB_ACTIONS, log: console.log, error: console.error };
  const lines = [];
  const errors = [];
  const restore = () => {
    console.log = saved.log;
    console.error = saved.error;
    for (const [key, value] of [['GITHUB_STEP_SUMMARY', saved.summary], ['GITHUB_ACTIONS', saved.actions]]) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  };
  t.after(() => { restore(); rmSync(dir, { recursive: true, force: true }); });
  process.env.GITHUB_STEP_SUMMARY = env.summaryFile ?? summaryFile;
  if (env.actions === false) delete process.env.GITHUB_ACTIONS; else process.env.GITHUB_ACTIONS = 'true';
  console.log = (line) => lines.push(line);
  console.error = (line) => errors.push(line);
  drive(new SkipReporter());
  restore();
  let summary = '';
  try { summary = readFileSync(summaryFile, 'utf8'); } catch { /* not written */ }
  return { lines, errors, summary };
}

const skipAnnotation = (description) => [{ type: 'skip', description }];
const A = { id: '1', title: 'loads a transcript' };
const B = { id: '2', title: 'follows navigation' };
const suite = (...tests) => ({ allTests: () => tests });

test('the reporter prints reasons, warns and writes the step summary when all tests were skipped', (t) => {
  const { lines, summary } = runReporter(t, (reporter) => {
    reporter.onBegin({}, suite(A, B));
    // Real Playwright puts a runtime test.skip() on the test and on the attempt's result.
    reporter.onTestEnd({ ...A, annotations: skipAnnotation(REASON) }, { status: 'skipped', annotations: skipAnnotation(REASON) });
    reporter.onTestEnd({ ...B, annotations: skipAnnotation('Bot check.') }, { status: 'skipped', annotations: skipAnnotation('Bot check.') });
    reporter.onEnd({ status: 'passed' });
  });
  assert.deepEqual(lines, [
    `Skipped: loads a transcript: ${REASON}`,
    'Skipped: follows navigation: Bot check.',
    `::warning title=Live canary::All 2 live tests were skipped; the extension was not tested. ${REASON} | Bot check.`,
  ]);
  assert.match(summary, /### Live canary/);
  assert.match(summary, /\| loads a transcript \| skipped \| YouTube redirected to a consent page\. \|/);
});

test('the reporter uses a plain warning line outside GitHub Actions', (t) => {
  const { lines } = runReporter(t, (reporter) => {
    reporter.onBegin({}, suite(A));
    reporter.onTestEnd(A, { status: 'skipped', annotations: skipAnnotation(REASON) });
    reporter.onEnd({ status: 'passed' });
  }, { actions: false });
  assert.equal(lines.at(-1), `Warning: All 1 live tests were skipped; the extension was not tested. ${REASON}`);
});

test('the reporter does not hide a failed attempt behind a skipped retry', (t) => {
  const { lines, summary } = runReporter(t, (reporter) => {
    reporter.onBegin({}, suite(A, B));
    reporter.onTestEnd(A, { status: 'failed', annotations: [] });
    reporter.onTestEnd(A, { status: 'skipped', annotations: skipAnnotation(REASON) });
    reporter.onTestEnd(B, { status: 'skipped', annotations: skipAnnotation(REASON) });
    reporter.onEnd({ status: 'passed' });
  });
  assert.deepEqual(lines, [
    `Skipped after a failed attempt: loads a transcript: ${REASON}`,
    `Skipped: follows navigation: ${REASON}`,
  ]);
  assert.match(summary, /\| loads a transcript \| skipped after a failed attempt \|/);
  assert.doesNotMatch(summary, /did not test the extension/);
});

test('the reporter lists a test that never ran and does not warn', (t) => {
  const { lines, summary } = runReporter(t, (reporter) => {
    reporter.onBegin({}, suite(A, B));
    reporter.onTestEnd(A, { status: 'skipped', annotations: skipAnnotation(REASON) });
    reporter.onEnd({ status: 'timedout' });
  });
  assert.deepEqual(lines, [`Skipped: loads a transcript: ${REASON}`]);
  assert.match(summary, /\| follows navigation \| did not run \| – \|/);
});

test('the reporter does not throw when the step summary cannot be written', (t) => {
  const { errors } = runReporter(t, (reporter) => {
    reporter.onBegin({}, suite(A));
    reporter.onTestEnd(A, { status: 'passed', annotations: [] });
    assert.doesNotThrow(() => reporter.onEnd({ status: 'passed' }));
  }, { summaryFile: join(tmpdir(), 'ytts-missing-dir', 'nested', 'summary.md') });
  assert.equal(errors.length, 1);
  assert.match(errors[0], /skip reporter failed/);
});
