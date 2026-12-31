import { useState } from 'react'
import {
  ArrowRight,
  GitBranch,
  ExternalLink,
  CheckCircle2,
  CircleX,
  Braces,
  Database,
  Layers,
  Leaf,
  GitCommitHorizontal,
} from 'lucide-react'
import saved from '../docs/evidence/ecoroute.json'
import { junitReport } from '../src/reports'
import { Summary } from './summary'

const local = import.meta.glob<typeof saved>('../reports/ecoroute.json', {
  eager: true,
  import: 'default',
})
export const eco = local['../reports/ecoroute.json'] ?? saved
const phases = eco.runs.map((r) => ({ ...r, label: r.phase, version: r.commit.slice(0, 7) }))
const [base, candidate, recheck] = phases
const failures = phases.filter((p) => !p.passed)
const fixes = candidate.results.filter(
  (r, i) => r.passed && !base.results[i].passed && !recheck.results[i].passed,
)
const compare = eco.source + '/compare/' + base.commit + '...' + candidate.commit
const scope =
  'Local Python modules and SQLite. The input is the candidate README. No model inference or live grid measurements.'
export function ecoExports() {
  const tests = phases.flatMap((p) =>
    p.results.map((r) => ({
      phase: p.phase,
      name: r.name,
      error: r.passed ? '' : r.expected + ' · ' + r.observed,
    })),
  )
  const markdown = [
    '# EcoRouteAI · ' + (eco.blocked ? 'BLOCKED' : 'APPROVED'),
    '',
    compare,
    '',
    scope,
    '',
    ...phases.flatMap((p) => [
      '## ' + p.phase + ' · ' + p.commit,
      '',
      ...p.results.map(
        (r) =>
          '- ' +
          (r.passed ? 'PASS' : 'FAIL') +
          ' · ' +
          r.name +
          ' · ' +
          r.expected +
          ' · ' +
          r.observed,
      ),
      '',
    ]),
  ].join('\n')
  return {
    'ecoroute.json': JSON.stringify(eco, null, 2),
    'ecoroute.xml': junitReport(tests),
    'ecoroute.md': markdown,
  }
}

const tiers = ['light', 'medium', 'heavy'] as const
export function EcoRoute() {
  const [phase, setPhase] = useState(0)
  const [step, setStep] = useState(0)
  const [raw, show] = useState(false)
  const current = phases[phase],
    row = current.results[step],
    o = current.observation
  function inspect(p: number, s: number) {
    setPhase(p)
    setStep(s)
    show(false)
    if (innerWidth < 970)
      document.getElementById('eco-detail')?.scrollIntoView({ behavior: 'smooth' })
  }
  return (
    <>
      <div className="title">
        <div>
          <h1>EcoRouteAI</h1>
          <p>
            <GitBranch />
            {base.version}
            <ArrowRight />
            {candidate.version}
            <span>·</span>Python · SQLite
          </p>
        </div>
        <a className="repoLink" href={compare} target="_blank" rel="noreferrer">
          Compare commits <ExternalLink />
        </a>
      </div>
      <Summary
        blocked={eco.blocked}
        description={
          failures.length
            ? failures.map((p) => p.phase[0].toUpperCase() + p.phase.slice(1)).join(' and ') +
              ' failed'
            : 'All phases passed'
        }
        phases={phases}
        inspect={inspect}
      />
      <div className="workspace tunnel eco">
        <section className="panel">
          <div className="experiment">
            <h2>
              <Layers />
              Workload contracts
            </h2>
            <p>
              {fixes.length === 1 && fixes[0] === candidate.results[0]
                ? 'The candidate kept the model name visible. The older code replaced it with a scheduler ETA on both runs. '
                : fixes.length
                  ? 'The candidate passed ' +
                    fixes.length +
                    ' check' +
                    (fixes.length === 1 ? '' : 's') +
                    ' that failed on both runs of the older code. '
                  : ' '}
              The gate requires every phase to pass.
            </p>
          </div>
          <div className="matrixRow kicker">
            <span>Contract</span>
            {phases.map((p) => (
              <span key={p.phase}>{p.phase}</span>
            ))}
          </div>
          {base.results.map((r, j) => (
            <div key={r.name} className="matrixRow">
              <b>{r.name}</b>
              {phases.map((p, i) => {
                const pass = p.results[j].passed
                return (
                  <button
                    key={p.phase}
                    aria-label={p.phase + ' ' + r.name + ' ' + (pass ? 'passed' : 'failed')}
                    aria-pressed={phase === i && step === j}
                    onClick={() => inspect(i, j)}
                  >
                    {pass ? <CheckCircle2 className="green" /> : <CircleX className="red" />}
                    <span>{pass ? 'Pass' : 'Fail'}</span>
                  </button>
                )
              })}
            </div>
          ))}
          <div className="experiment explanation">
            <h3>
              <Database />
              Worker interruption
            </h3>
            <p>
              A Python process exited immediately after claiming a job. A fresh process used
              EcoRouteAI’s recovery code to release and reclaim it. All three phases shared a SQLite
              database.
            </p>
          </div>
        </section>
        <aside className="panel" id="eco-detail">
          <div className="flex items-center justify-between">
            <span className="kicker">{current.phase} evidence</span>
            <a
              className="repoLink"
              href={eco.source + '/commit/' + current.commit}
              target="_blank"
              rel="noreferrer"
            >
              <GitCommitHorizontal />
              {current.version}
              <ExternalLink />
            </a>
          </div>
          <h2>{row.name}</h2>
          <span className={'badge ' + (row.passed ? 'green' : 'red')}>
            {row.passed ? <CheckCircle2 /> : <CircleX />}
            {row.passed ? 'Passed' : 'Failed'}
          </span>
          <div className="eco-observed">
            <p>
              <b>Expected</b>
              {row.expected}
            </p>
            {step === 0 && (
              <p>
                <b>Before scheduler update</b>
                {o.before}
              </p>
            )}
            <p>
              <b>{step === 0 ? 'After scheduler update' : 'Observed'}</b>
              {row.observed}
            </p>
          </div>
          {step === 0 && (
            <p className="eco-note">
              {o.after === o.scheduler
                ? 'The scheduler ETA replaced the model name in SQLite.'
                : o.after === o.planning
                  ? 'The planning message survived the scheduler update.'
                  : 'The recorded message changed unexpectedly.'}{' '}
              Both progress events were supplied by the test.
            </p>
          )}
          <h3>
            <Leaf />
            Routing for {o.chunks} chunks
          </h3>
          <div className="tierLegend">
            {tiers.map((t) => (
              <span className={t} key={t}>
                {t}
              </span>
            ))}
          </div>
          {(
            [
              ['Standard', 'normal'],
              ['Tight budget', 'tight'],
              ['Clinical floor', 'clinical'],
            ] as const
          ).map(([name, key]) => {
            const d = o[key],
              counts = d.tiers as Partial<Record<(typeof tiers)[number], number>>
            return (
              <div key={key} className="tierRow">
                <div>
                  <b>{name}</b>
                  <span>{d.estimate.toFixed(2)} g</span>
                </div>
                <div className="tierBar">
                  {tiers.map((t) =>
                    counts[t] ? (
                      <div
                        key={t}
                        className={t}
                        style={{ flex: counts[t] }}
                        title={counts[t] + ' ' + t}
                      >
                        {counts[t]}
                      </div>
                    ) : null,
                  )}
                </div>
              </div>
            )
          })}
          <p>
            Estimated CO₂e for routing the same README. Budget pressure can shift tiers without
            enforcing a hard cap. No LLM ran.
          </p>
          <button className="raw" onClick={() => show(!raw)}>
            <Braces />
            {raw ? 'Hide' : 'View'} raw evidence
          </button>
          {raw && (
            <pre>
              {JSON.stringify(
                {
                  phase: current.phase,
                  commit: current.commit,
                  result: row,
                  observation: o,
                  stored: current.stored,
                },
                null,
                2,
              )}
            </pre>
          )}
        </aside>
      </div>
      <footer>
        DeployLab · Recorded repository run
        <a
          className="repoLink"
          href={eco.source + '/blob/' + candidate.commit + '/README.md'}
          target="_blank"
          rel="noreferrer"
        >
          View input document <ExternalLink />
        </a>
      </footer>
    </>
  )
}
