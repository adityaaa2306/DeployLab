import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
const report = JSON.parse(readFileSync('reports/report.json', 'utf8'))
assert.ok(report.baseline.accepted && report.candidate.healthy && report.blocked && report.verified)
assert.deepEqual(
  report.candidate.results.filter((r) => !r.passed).map((r) => r.fault),
  ['retry', 'revoke', 'overrides'],
)
