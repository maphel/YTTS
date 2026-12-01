// Playwright reporter for the live canary (#54). The list reporter does not say why a test was
// skipped, and a canary that skips is green without testing anything. This prints each reason,
// writes the outcome to the GitHub step summary and warns when every test was skipped.
import { appendFileSync } from 'node:fs';

// One line of text: titles and reasons end up in a Markdown table and a workflow command.
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

export const SKIPPED_AFTER_FAILURE = 'skipped after a failed attempt';
export const DID_NOT_RUN = 'did not run';

// rows: [{ title, status, reason }], one per test. runStatus is Playwright's status of the whole
// run. Pure, see the unit test.
export function summarize(rows, runStatus = 'passed') {
  const skipped = rows.filter((row) => row.status === 'skipped' || row.status === SKIPPED_AFTER_FAILURE);
  const reasonOf = (row) => oneLine(row.reason) || 'no reason given';
  const text = skipped.map((row) => `${row.status === 'skipped' ? 'Skipped' : 'Skipped after a failed attempt'}: ${oneLine(row.title)}: ${reasonOf(row)}`);
  // Only a complete run in which every test was plainly skipped. A test that failed before its
  // retry was skipped may be a real breakage and must not be summed up as "not tested".
  const allSkipped = runStatus === 'passed' && rows.length > 0 && rows.every((row) => row.status === 'skipped');
  const warning = allSkipped
    ? `All ${rows.length} live tests were skipped; the extension was not tested. ${[...new Set(skipped.map(reasonOf))].join(' | ')}`
    : '';
  const cell = (value) => oneLine(value).replaceAll('|', '\\|');
  const markdown = [
    '### Live canary',
    '',
    ...(allSkipped ? ['**Every test was skipped: this run did not test the extension.**', ''] : []),
    '| Test | Result | Skip reason |',
    '|---|---|---|',
    ...rows.map((row) => `| ${cell(row.title)} | ${cell(row.status)} | ${skipped.includes(row) ? cell(reasonOf(row)) : '–'} |`),
    '',
  ].join('\n');
  return { text, warning, markdown };
}

export default class SkipReporter {
  tests = [];
  rows = new Map();

  onBegin(_config, suite) {
    this.tests = suite.allTests();
  }

  onTestEnd(test, result) {
    // Playwright records test.skip(condition, description) as a "skip" annotation of the attempt.
    const reason = (result.annotations ?? test.annotations ?? [])
      .filter((a) => (a.type === 'skip' || a.type === 'fixme') && a.description).at(-1)?.description ?? '';
    // A retry replaces the earlier attempt, but a failure before a skipped retry stays visible.
    const failedBefore = this.rows.get(test.id)?.failed ?? false;
    const failed = failedBefore || result.status === 'failed' || result.status === 'timedOut';
    const status = result.status === 'skipped' && failedBefore ? SKIPPED_AFTER_FAILURE : result.status;
    this.rows.set(test.id, { title: test.title, status, reason, failed });
  }

  onEnd(result) {
    // Reporting must never change the canary's result: Playwright exits 1 if a reporter throws.
    try {
      const known = new Set(this.tests.map((test) => test.id));
      const rows = [
        ...this.tests.map((test) => this.rows.get(test.id) ?? { title: test.title, status: DID_NOT_RUN, reason: '' }),
        ...[...this.rows].filter(([id]) => !known.has(id)).map(([, row]) => row),
      ];
      const { text, warning, markdown } = summarize(rows, result?.status);
      for (const line of text) console.log(line);
      if (warning) {
        // ::warning:: is a GitHub workflow command; elsewhere it is an ordinary log line.
        console.log(process.env.GITHUB_ACTIONS ? `::warning title=Live canary::${warning}` : `Warning: ${warning}`);
      }
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
    } catch (error) {
      console.error(`Live canary skip reporter failed: ${error?.message ?? error}`);
    }
  }
}
