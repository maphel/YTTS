// Playwright reporter for the live canary (#54). The list reporter does not say why a test was
// skipped, and a canary that skips is green without testing anything. This prints each reason,
// writes the outcome to the GitHub step summary and warns when every test was skipped.
import { appendFileSync } from 'node:fs';

// One line of text: skip reasons come from page state and end up in a Markdown table and a
// workflow command.
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();

// rows: [{ title, status, reason }] with the final attempt per test. Pure, see the unit test.
export function summarize(rows) {
  const skipped = rows.filter((row) => row.status === 'skipped');
  const reasonOf = (row) => oneLine(row.reason) || 'no reason given';
  const text = skipped.map((row) => `Skipped: ${oneLine(row.title)}: ${reasonOf(row)}`);
  const allSkipped = rows.length > 0 && skipped.length === rows.length;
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
    ...rows.map((row) => `| ${cell(row.title)} | ${cell(row.status)} | ${row.status === 'skipped' ? cell(reasonOf(row)) : '–'} |`),
    '',
  ].join('\n');
  return { text, warning, markdown };
}

export default class SkipReporter {
  rows = new Map();

  onTestEnd(test, result) {
    // Playwright records test.skip(condition, description) as a "skip" annotation. A retry
    // replaces the earlier attempt of the same test.
    const annotations = [...(test.annotations ?? []), ...(result.annotations ?? [])];
    const reason = annotations.filter((a) => a.type === 'skip' && a.description).at(-1)?.description ?? '';
    this.rows.set(test.id, { title: test.title, status: result.status, reason });
  }

  onEnd() {
    const { text, warning, markdown } = summarize([...this.rows.values()]);
    for (const line of text) console.log(line);
    if (warning) {
      // ::warning:: is a GitHub workflow command; elsewhere it is an ordinary log line.
      console.log(process.env.GITHUB_ACTIONS ? `::warning title=Live canary::${warning}` : `Warning: ${warning}`);
    }
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  }
}
