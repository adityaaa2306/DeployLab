import { useState } from 'react'
import {
  ArrowRight,
  GitBranch,
  ExternalLink,
  CheckCircle2,
  CircleX,
  Braces,
  Server,
  ServerOff,
  RotateCcw,
  Route,
  FileCheck2,
  GitCommitHorizontal,
} from 'lucide-react'
import saved from '../docs/evidence/sharelocal.json'
import { junitReport } from '../src/reports'
import { Summary } from './summary'

// A fresh checkout can display the recorded experiment without installing Go.
// A newly generated report takes precedence on subsequent dashboard builds.
const local = import.meta.glob<typeof saved>('../reports/sharelocal.json', {
  eager: true,
  import: 'default',
})
export const tunnel = local['../reports/sharelocal.json'] ?? saved
const repo = tunnel.source.replace(/\.git$/, '')
const phases = tunnel.runs.map((r) => ({
  ...r,
  label: r.phase === 'baseline-recheck' ? 'Recheck' : r.phase,
}))
const steps = [
  { key: 'before', title: 'Origin online', status: 200, icon: Server },
  { key: 'outage', title: 'Origin stopped', status: 502, icon: ServerOff },
  { key: 'after', title: 'Origin restarted', status: 200, icon: RotateCcw },
] as const
const checks = phases.flatMap((p) =>
  p.results.map((r, i) => ({
    phase: p.phase,
    name: r.name,
    error: r.passed
      ? ''
      : 'Expected HTTP ' +
        steps[i].status +
        ' and the configured payload checks. Received HTTP ' +
        p[steps[i].key].Status,
  })),
)
export function tunnelExports() {
  const markdown = [
    '# DeployLab · ShareLocal · ' + (tunnel.blocked ? 'BLOCKED' : 'APPROVED'),
    '',
    repo,
    '',
    'Local TLS tunnel. Each phase opens a new session. The baseline recheck uses the earlier release again.',
    '',
    'Expected HTML SHA-256 `' + tunnel.expected + '`',
    '',
    ...phases.flatMap((p) => [
      '## ' + p.phase + ' · ' + p.version,
      '',
      repo + '/commit/' + p.commit,
      '',
      ...steps.map(({ key }, i) => {
        const res = p[key]
        return (
          '- ' +
          (p.results[i].passed ? 'PASS' : 'FAIL') +
          ' · ' +
          p.results[i].name +
          ' · HTTP ' +
          res.Status +
          ' · ' +
          res.Bytes +
          ' bytes · `' +
          res.SHA256 +
          '`'
        )
      }),
      '',
    ]),
  ].join('\n')
  return {
    'sharelocal.json': JSON.stringify(tunnel, null, 2),
    'sharelocal.xml': junitReport(checks),
    'sharelocal.md': markdown,
  }
}

export function ShareLocal() {
  const [phase, setPhase] = useState(1)
  const [step, setStep] = useState(2)
  const [raw, showRaw] = useState(false)
  const current = phases[phase],
    point = steps[step],
    result = current.results[step],
    observation = current[point.key]
  const matches = observation.SHA256 === tunnel.expected
  const offline = point.key === 'outage'
  const displayedPhase = current.phase === 'baseline-recheck' ? 'Baseline recheck' : current.phase
  function inspect(nextPhase: number, nextStep: number) {
    setStep(nextStep)
    setPhase(nextPhase)
    if (window.innerWidth < 970)
      document.getElementById('tunnel-detail')?.scrollIntoView({ behavior: 'smooth' })
  }
  return (
    <>
      <div className="title">
        <div>
          <h1>ShareLocal</h1>
          <p>
            <GitBranch />
            {phases[0].version}
            <ArrowRight />
            {phases[1].version}
            <span>·</span>Local TLS tunnel
          </p>
        </div>
        <a className="repoLink" href={repo} target="_blank" rel="noreferrer">
          adityaaa2306/ShareLocal <ExternalLink />
        </a>
      </div>
      <Summary
        blocked={tunnel.blocked}
        description={
          checks.filter((c) => !c.error).length +
          ' of ' +
          checks.length +
          ' checks passed across all phases'
        }
        phases={phases}
        inspect={inspect}
      />
      <div className="workspace tunnel">
        <section className="panel">
          <div className="experiment">
            <h2>
              <Route />
              Tunnel recovery
            </h2>
            <p>
              Each release served the DeployLab report through ShareLocal’s Go client and relay. We
              stopped the origin server, restarted it on the same port, and retried the same link.
            </p>
          </div>
          <div className="matrix">
            <div className="matrixRow kicker">
              <span>Phase</span>
              {steps.map((s) => (
                <span key={s.key}>{s.title}</span>
              ))}
            </div>
            {phases.map((p, i) => (
              <div className="matrixRow" key={p.phase}>
                <div>
                  <b className="capitalize">{p.label}</b>
                  <code>{p.version}</code>
                </div>
                {steps.map((s, j) => {
                  const ok = p.results[j].passed,
                    Icon = ok ? CheckCircle2 : CircleX
                  return (
                    <button
                      key={s.key}
                      aria-label={p.label + ' ' + s.title + ' HTTP ' + p[s.key].Status}
                      aria-pressed={i === phase && j === step}
                      onClick={() => inspect(i, j)}
                    >
                      <Icon className={ok ? 'green' : 'red'} />
                      <span>HTTP </span>
                      {p[s.key].Status}
                    </button>
                  )
                })}
              </div>
            ))}
          </div>
          <div className="experiment explanation">
            <h3>
              <ServerOff />
              Why 502 is expected
            </h3>
            <p>
              When the origin is offline, the relay should return a gateway error. Recovery requires
              HTTP 200 and an exact match with the original HTML.
            </p>
            <h3>
              <RotateCcw />
              Baseline recheck
            </h3>
            <p>
              The last phase reran {phases[2].version} in a fresh session. This checks
              repeatability. An in-place rollback was outside this experiment.
            </p>
          </div>
        </section>
        <aside id="tunnel-detail" className="panel">
          <div className="flex items-center justify-between">
            <span className="kicker">{displayedPhase} evidence</span>
            <code>{current.version}</code>
          </div>
          <h2>{point.title}</h2>
          <div className="flex items-center gap-3">
            <span className={'badge ' + (result.passed ? 'green' : 'red')}>
              {result.passed ? <CheckCircle2 /> : <CircleX />}
              {result.passed ? 'Passed' : 'Failed'}
            </span>
            {result.name}
          </div>
          <div className="journey">
            {steps.map((s, i) => (
              <button
                key={s.key}
                aria-label={'Inspect ' + s.title}
                aria-pressed={i === step}
                onClick={() => setStep(i)}
              >
                <s.icon />
                <b>{current[s.key].Status}</b>
              </button>
            ))}
          </div>
          <dl className="response">
            <div>
              <dt>Expected status</dt>
              <dd>HTTP {point.status}</dd>
            </div>
            <div>
              <dt>Observed status</dt>
              <dd className={observation.Status === point.status ? 'green' : 'red'}>
                HTTP {observation.Status}
              </dd>
            </div>
            <div>
              <dt>Response size</dt>
              <dd>{observation.Bytes.toLocaleString('en-US')} bytes</dd>
            </div>
            <div>
              <dt>Source commit</dt>
              <dd>
                <a
                  className="repoLink"
                  href={repo + '/commit/' + current.commit}
                  target="_blank"
                  rel="noreferrer"
                >
                  <GitCommitHorizontal />
                  {current.commit.slice(0, 8)}
                  <ExternalLink />
                </a>
              </dd>
            </div>
          </dl>
          <div className="checksum">
            <h3>
              <FileCheck2 />
              {offline
                ? 'Error response'
                : matches
                  ? 'File integrity verified'
                  : 'File integrity mismatch'}
            </h3>
            <p>
              {offline
                ? 'The outage check evaluates the HTTP status only.'
                : matches
                  ? 'The response SHA-256 matches the original HTML.'
                  : 'The received bytes differ from the original HTML.'}
            </p>
            <code>{observation.SHA256}</code>
          </div>
          <button className="raw" onClick={() => showRaw(!raw)}>
            <Braces />
            {raw ? 'Hide' : 'View'} raw evidence
          </button>
          {raw && (
            <pre>
              {JSON.stringify(
                {
                  phase: current.phase,
                  commit: current.commit,
                  expectedStatus: point.status,
                  expectedHTML: offline ? undefined : tunnel.expected,
                  observation,
                  result,
                },
                null,
                2,
              )}
            </pre>
          )}
        </aside>
      </div>
      <footer>
        DeployLab · Recorded repository run<span>Loopback network · No public tunnel</span>
      </footer>
    </>
  )
}
