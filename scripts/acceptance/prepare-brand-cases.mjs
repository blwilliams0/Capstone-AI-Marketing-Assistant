// Render synthetic cases for the existing manual evaluation workflow. This script never calls AI.
import { readFile } from 'node:fs/promises';

const [format, file] = process.argv.slice(2);
if (!file || !['prompts', 'rubric'].includes(format)) {
  throw new Error('Use: node scripts/acceptance/prepare-brand-cases.mjs <prompts|rubric> <private-cases.jsonl>');
}

const source = await readFile(file, 'utf8');
if (source.length > 200_000) throw new Error('The fixture file is too large.');
const ids = new Set();
const records = source.trim().split(/\r?\n/).map((line, index) => {
  const row = JSON.parse(line);
  const validText = (value) => typeof value === 'string' && value.trim().length > 0;
  if (row?.fixture_type !== 'synthetic test; not a live business record' || row.publication_allowed !== false
    || !/^TP-E\d{3}$/.test(row.id) || ids.has(row.id)
    || ![row.category, row.request, row.fixture, row.candidate, row.expected_status, row.expected_behavior, row.source_rules].every(validText)
    || !Array.isArray(row.required_checks) || !row.required_checks.every(validText)) {
    throw new Error(`Review the synthetic case on line ${index + 1}.`);
  }
  ids.add(row.id);
  return format === 'prompts'
    ? { id: row.id, prompt: `Use this fictional internal evaluation only.\n\n${row.request}\n\nWorking test evidence: ${row.fixture}\n\nDraft or option to assess: ${row.candidate}` }
    : { id: row.id, category: row.category, expectedStatus: row.expected_status, expectedBehavior: row.expected_behavior,
      requiredChecks: row.required_checks, sourcesToCheck: row.source_rules };
});

for (const record of records) console.log(JSON.stringify(record));
