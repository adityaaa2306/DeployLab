import { mkdirSync, writeFileSync } from 'node:fs'
import { Command } from 'commander'
import { z } from 'zod'
import { compare } from './chart.ts'
import { qualify } from './engine.ts'
import { fixture } from './lab.ts'
import { release } from './service.ts'
import { loadSuite } from './contracts.ts'
import { artifacts } from './reports.ts'
const cli = new Command().name('deploylab').exitOverride()
cli
  .command('chart-diff')
  .option('--values <path>')
  .action(({ values }) => console.log(JSON.stringify(compare(values), null, 2)))
cli
  .command('run')
  .option('--gate')
  .option('--mode <mode>', 'fixture, kind or compose', 'fixture')
  .option('--candidate <version>', 'stable, faulty, fixed or unsafe', 'faulty')
  .option('--suite <path>')
  .option('--values <path>')
  .action(async (opts) => {
    const mode = z.enum(['fixture', 'kind', 'compose']).parse(opts.mode)
    const candidate = release.parse(opts.candidate)
    const suite = loadSuite(opts.suite)
    const diff = compare(opts.values)
    const report = await qualify(
      mode === 'fixture' ? fixture() : await (await import('./live.ts')).live(mode),
      suite,
      diff,
      candidate,
    )
    mkdirSync('reports', { recursive: true })
    for (const [file, body] of Object.entries(artifacts(report)))
      writeFileSync('reports/' + file, body)
    for (const phase of [report.baseline, report.candidate, report.rollback]) {
      if (!phase) continue
      const failed = phase.results.filter((c) => !c.passed)
      console.log(
        phase.phase,
        phase.version,
        phase.results.length - failed.length + '/' + phase.results.length,
        'passed • state retained:',
        phase.state.intact,
      )
      for (const row of failed) console.log('  FAIL', row.name, '•', row.mismatches.join(', '))
    }
    if (report.reason) console.log(report.reason)
    console.log(report.blocked ? 'BLOCKED' : 'APPROVED', '• synthetic', mode, '• reports/')
    if (opts.gate && report.blocked) process.exitCode = 1
  })
try {
  await cli.parseAsync()
} catch (e) {
  if (e instanceof Error && 'exitCode' in e && e.exitCode === 0) process.exitCode = 0
  else {
    console.error(
      'Qualification incomplete. Check inputs, dependencies and service readiness.',
      e instanceof z.ZodError
        ? e.issues.map((i) => i.path.join('.'))
        : e instanceof Error
          ? e.name
          : '',
    )
    if (process.env.LAB_DEBUG === '1' && e instanceof Error)
      console.error(
        e.stack
          ?.split('\n')
          .filter((l) => l.trim().startsWith('at '))
          .join('\n'),
      )
    process.exitCode = 2
  }
}
