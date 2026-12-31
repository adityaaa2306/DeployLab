import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { z } from 'zod'
import { accepted } from '../src/engine.ts'
const versions = {
  'v0.3.0': '9017967d85688a1afa5a739844edb8aeadaf0b3a',
  'v0.4.0': 'b3dee07de4940b468850fbaed4358ba78d817430',
} as const
const source = 'https://github.com/adityaaa2306/ShareLocal.git'
const file = resolve('reports/index.html')
const expected = createHash('sha256').update(readFileSync(file)).digest('hex')
const response = z.object({ Status: z.number(), Bytes: z.number(), SHA256: z.string() })
mkdirSync('.cache', { recursive: true })
const dir = mkdtempSync('.cache/sharelocal-')
try {
  const repo = dir + '/repo'
  execFileSync('git', [
    'clone',
    '-q',
    '--no-checkout',
    '--depth',
    '1',
    '--no-single-branch',
    source,
    repo,
  ])
  function run(phase: string, version: keyof typeof versions) {
    const cwd = dir + '/' + phase
    mkdirSync(cwd)
    const commit = versions[version]
    const archive = execFileSync('git', ['-C', repo, 'archive', commit], {
      maxBuffer: 32 * 1024 * 1024,
    })
    execFileSync('tar', ['-xf', '-'], { cwd, input: archive })
    copyFileSync('integrations/sharelocal/probe.go', cwd + '/probe.go')
    const data = execFileSync('go', ['run', './probe.go', file], {
      cwd,
      timeout: 120000,
      encoding: 'utf8',
    })
    const [before, outage, after] = z.tuple([response, response, response]).parse(JSON.parse(data))
    const results = [
      {
        name: 'Original HTML delivered',
        passed: before.Status === 200 && before.SHA256 === expected,
      },
      { name: 'Origin stopped', passed: outage.Status === 502 },
      {
        name: 'Same link after origin restart',
        passed: after.Status === 200 && after.SHA256 === expected,
      },
    ].map((r) => ({ ...r, severity: 'critical' as const }))
    const passed = accepted(results, { maxFailures: 0, minPassRate: 1 })
    console.log(
      phase,
      version,
      before.Status,
      outage.Status,
      after.Status,
      passed ? 'PASS' : 'FAIL',
    )
    return { phase, version, commit, before, outage, after, results, passed }
  }
  const runs = [
    run('baseline', 'v0.3.0'),
    run('candidate', 'v0.4.0'),
    run('baseline-recheck', 'v0.3.0'),
  ]
  const blocked = runs.some((r) => !r.passed)
  writeFileSync(
    'reports/sharelocal.json',
    JSON.stringify({ source, expected, runs, blocked }, null, 2) + '\n',
  )
  if (blocked) process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
