import { useState, useRef, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowRight,
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  Check,
  CircleCheck,
  CircleX,
  GitFork,
  Activity,
  FileCode2,
  RotateCcw,
  Layers,
  Workflow,
  Box,
  GitBranch,
  Search,
  Terminal,
  Lightbulb,
  Webhook,
  KeyRound,
  Wrench,
  Shield,
  Copy,
  FlaskConical,
  Braces,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './style.css'
import raw from '../reports/report.json'
import type { Report, Result } from '../src/engine'
import { EcoRoute, eco, ecoExports } from './ecoroute'
import { Summary } from './summary'
import { ShareLocal, tunnel, tunnelExports } from './sharelocal'
import { artifacts } from '../src/reports'

const report = raw as unknown as Report
const { baseline, candidate, rollback, blocked, verified, diff } = report
const phases = [baseline, candidate, ...(rollback ? [rollback] : [])]
const failures = candidate.results.filter((c) => !c.passed)
const groups: Record<string, typeof Activity> = {
  Authentication: KeyRound,
  Triggers: Webhook,
  Deployment: Box,
  Workflow: Workflow,
  Tools: Wrench,
  Governance: Shield,
}
function Logo() {
  return (
    <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden>
      <path fill="#9582ff" d="M2 9 16 1l14 8-14 8z" />
      <path fill="#7862ec" d="m2 16 4-2.3 10 5.7 10-5.7 4 2.3-14 8z" />
      <path fill="#b5aaff" d="m2 23 4-2.3 10 5.7 10-5.7 4 2.3-14 8z" />
    </svg>
  )
}
type Run = 'simulation' | 'sharelocal' | 'ecoroute'
function Export({ run }: { run: Run }) {
  const [open, toggle] = useState(false)
  const node = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const hide = (e: PointerEvent) => {
      if (!node.current?.contains(e.target as Node)) toggle(false)
    }
    document.addEventListener('pointerdown', hide)
    return () => document.removeEventListener('pointerdown', hide)
  }, [])
  function download(file: string, body: string) {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob([body], { type: file.endsWith('.html') ? 'text/html' : 'text/plain' }),
    )
    a.download = file
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 3000)
    toggle(false)
  }
  return (
    <div
      className="relative"
      ref={node}
      onKeyDown={(e) => {
        if (e.key === 'Escape') toggle(false)
      }}
    >
      <button className="export" aria-expanded={open} onClick={() => toggle(!open)}>
        <ArrowDownToLine />
        Export report
        <ChevronDown />
      </button>
      {open && (
        <div className="menu">
          {Object.entries(
            run === 'ecoroute'
              ? ecoExports()
              : run === 'sharelocal'
                ? tunnelExports()
                : artifacts(report),
          ).map(([k, v]) => (
            <button key={k} onClick={() => download(k, v)}>
              {k}
            </button>
          ))}
          <button
            onClick={() => {
              const html = document.documentElement.cloneNode(true) as HTMLElement
              html.querySelector('#root')!.innerHTML = ''
              html.dataset.run = run
              download(
                run === 'simulation' ? 'index.html' : run + '.html',
                '<!doctype html>' + html.outerHTML,
              )
            }}
          >
            Interactive HTML · all runs
          </button>
        </div>
      )}
    </div>
  )
}
function Badge({ ok }: { ok: boolean }) {
  return (
    <span className={'badge ' + (ok ? 'green' : 'red')}>
      {ok ? <CircleCheck /> : <CircleX />}
      {ok ? 'Passed' : 'Failed'}
    </span>
  )
}
function Inspector({ row, phase }: { row: Result; phase: string }) {
  const [step, select] = useState(row.events.length - 1)
  const [copied, copy] = useState(false)
  const [data, show] = useState(false)
  const d = row.diagnosis
  const event = row.events[step]
  return (
    <aside className="panel" id="evidence">
      <div className="flex items-center justify-between">
        <span className="kicker">{phase} evidence</span>
        <button
          className="copy"
          title="Copy evidence"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(JSON.stringify(row, null, 2))
              copy(true)
              setTimeout(() => copy(false), 1800)
            } catch {
              show(true)
            }
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? 'Copied' : ''}
        </button>
      </div>
      <h2>{row.name}</h2>
      <div className="flex gap-3 items-center flex-wrap">
        <Badge ok={row.passed} />
        <span className="capitalize">{row.severity} severity</span>
        <span className="dot">·</span>
        {row.group}
      </div>
      {d && (
        <div className="cause">
          <div className="flex gap-2 items-center">
            <Activity />
            Root cause
          </div>
          <strong>{d.cause}</strong>
          <p>{d.detail}</p>
        </div>
      )}
      <h3>
        <Terminal />
        Execution timeline
      </h3>
      <div className="trace">
        {row.events.map((ev, i) => (
          <button
            key={i}
            aria-pressed={i === step}
            onClick={() => select(i)}
            className={
              (ev.component === 'Fault'
                ? 'fault '
                : ev.component === 'Assertion' && !row.passed
                  ? 'bad '
                  : '') + (i === step ? 'chosen' : '')
            }
          >
            <i />
            {ev.component}
            <span>{ev.detail}</span>
          </button>
        ))}
      </div>
      <div className="step">
        <b>Step {event.step}</b> · {event.detail}
      </div>
      <div className="observed">
        {Object.entries(row.expect).map(([key, value]) => (
          <div key={key}>
            <code>{key}</code>
            <span>{String(value)} expected</span>
            <b className={row.mismatches.includes(key) ? 'red' : 'green'}>
              {String(Reflect.get(row.observed, key) ?? '—')} observed
            </b>
          </div>
        ))}
      </div>
      {d && (
        <div className="fix">
          <h3>
            <Lightbulb />
            Remediation
          </h3>
          {d.fix}
        </div>
      )}
      <button className="raw" onClick={() => show(!data)}>
        <Braces />
        {data ? 'Hide' : 'View'} raw evidence
      </button>
      {data && <pre>{JSON.stringify(row, null, 2)}</pre>}
    </aside>
  )
}
function Configuration() {
  const [query, set] = useState('')
  const entries = [...diff.changes]
    .sort((a, b) => Number(b.overridden) - Number(a.overridden))
    .filter((x) => x.path.toLowerCase().includes(query.toLowerCase()))
  function value(v: (typeof entries)[number]['before']) {
    return v ? String(v.value ?? v.type) : '—'
  }
  return (
    <section className="panel config">
      <div className="tools">
        <h2>Composio public charts</h2>
        <label>
          <Search />
          <input
            aria-label="Filter paths"
            placeholder="Filter paths"
            value={query}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      </div>
      <p>Tracked changes in defaults and value types. Customer values are omitted.</p>
      {diff.candidate.issues.map((i) => (
        <p key={i} className="red">
          {i}
        </p>
      ))}
      <div className="diff">
        <b>Configuration key</b>
        <b>v{diff.baseline.version}</b>
        <b>v{diff.candidate.version}</b>
      </div>
      {entries.map((e) => (
        <div key={e.path} className="diff">
          <code>
            {e.path} {e.overridden ? ' • override' : ''}
          </code>
          <code>{value(e.before)}</code>
          <code className={e.after ? 'green' : 'red'}>{value(e.after)}</code>
        </div>
      ))}
      {!entries.length && <p>No matching changes</p>}
    </section>
  )
}
function Recovery() {
  return (
    <section className="panel config">
      <h2>{verified ? 'Rollback verified' : 'Recovery unverified'}</h2>
      <p>
        {report.reason ??
          'Prior messages are compared by key, channel and text across release boundaries. Rollback does not undo messages already sent.'}
      </p>
      {phases.map((p) => (
        <div key={p.phase} className="recovery">
          <b className="capitalize">
            {p.phase} · v{p.version}
          </b>
          <span>
            {p.state.intact ? p.state.previous + ' prior messages retained' : 'State mismatch'}
          </span>
          <span>{p.state.total} total messages</span>
          <Badge ok={p.accepted} />
        </div>
      ))}
    </section>
  )
}
function Simulation() {
  const [tab, go] = useState(0)
  const [status, filter] = useState('All')
  const [query, search] = useState('')
  const [phase, switchPhase] = useState(candidate)
  const [id, choose] = useState(failures[0]?.id ?? candidate.results[0].id)
  const selected = phase.results.find((c) => c.id === id)!
  const rows = candidate.results.filter(
    (c) =>
      (status === 'All' || c.passed === (status === 'Passed')) &&
      (c.name + ' ' + c.group).toLowerCase().includes(query.toLowerCase()),
  )
  function inspect(p: Report['baseline'], r: Result) {
    switchPhase(p)
    choose(r.id)
    go(0)
    if (window.innerWidth < 970)
      setTimeout(
        () => document.getElementById('evidence')?.scrollIntoView({ behavior: 'smooth' }),
        40,
      )
  }
  return (
    <>
      <div className="title">
        <div>
          <h1>GitHub to Slack</h1>
          <p>
            <GitBranch />v{baseline.version}
            <ArrowRight />v{candidate.version}
            <span>·</span>Synthetic workload
          </p>
        </div>
        <div className="health">
          <Activity />
          {phases.every((p) => p.healthy) ? 'Infrastructure healthy' : 'Readiness failed'}
        </div>
      </div>
      <Summary
        blocked={blocked}
        phases={phases.map((p) => ({ ...p, label: p.phase, version: 'v' + p.version }))}
        description={
          failures.length + ' of ' + candidate.results.length + ' candidate contracts failed'
        }
        inspect={(p, r) => inspect(phases[p], phases[p].results[r])}
      />
      <nav>
        {['Workload contracts', 'Configuration diff', 'Rollback'].map((label, i) => {
          const Icon = [Layers, FileCode2, RotateCcw][i]
          return (
            <button key={label} aria-current={i === tab} onClick={() => go(i)}>
              <Icon />
              <span className="full">{label}</span>
              <span className="short">{['Contracts', 'Config diff', 'Rollback'][i]}</span>
              {i === 2 ? (
                verified ? (
                  <CircleCheck className="green" />
                ) : (
                  <CircleX className="red" />
                )
              ) : (
                <span>{i ? diff.changes.length : candidate.results.length}</span>
              )}
            </button>
          )
        })}
      </nav>
      {tab === 1 ? (
        <Configuration />
      ) : tab === 2 ? (
        <Recovery />
      ) : (
        <div className="workspace">
          <section className="panel tablebox">
            <div className="tools">
              <label>
                <Search />
                <input
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  placeholder="Search contracts…"
                  aria-label="Search contracts"
                />
              </label>
              <div className="filters">
                {['All', 'Failed', 'Passed'].map((s) => (
                  <button key={s} aria-pressed={status === s} onClick={() => filter(s)}>
                    {s}{' '}
                    <span>
                      {s === 'All'
                        ? candidate.results.length
                        : s === 'Failed'
                          ? failures.length
                          : candidate.results.length - failures.length}
                    </span>
                  </button>
                ))}
              </div>
            </div>
            <div className="row headings">
              <span>Contract</span>
              <span>Severity</span>
              <span>Baseline</span>
              <span>Candidate</span>
            </div>
            {rows.map((c) => {
              const Icon = groups[c.group]
              const base = baseline.results.find((r) => r.id === c.id)!
              return (
                <button
                  key={c.id}
                  className="row item"
                  aria-pressed={c.id === id}
                  onClick={() => inspect(candidate, c)}
                >
                  <div className="contract">
                    <Icon />
                    <div>
                      {c.name}
                      <small>{c.group}</small>
                    </div>
                  </div>
                  <span className={'severity ' + c.severity}>
                    <i />
                    {c.severity}
                  </span>
                  <Badge ok={base.passed} />
                  <Badge ok={c.passed} />
                  <ChevronRight />
                </button>
              )
            })}
            {!rows.length && (
              <div className="p-8 text-center">No contracts match these filters.</div>
            )}
          </section>
          <Inspector key={phase.phase + id} row={selected} phase={phase.phase} />
        </div>
      )}
      <footer>
        DeployLab · Synthetic {report.mode} execution{' '}
        <span>
          Public Composio charts · {diff.baseline.version} / {diff.candidate.version}
        </span>
      </footer>
    </>
  )
}
function selectedRun(): Run {
  const key = location.hash.slice(1) || document.documentElement.dataset.run
  return key === 'sharelocal' || key === 'ecoroute' ? key : 'simulation'
}
function App() {
  const [run, select] = useState(selectedRun)
  useEffect(() => {
    const change = () => select(selectedRun())
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    document.title =
      'DeployLab · ' +
      { simulation: 'GitHub to Slack', ecoroute: 'EcoRouteAI', sharelocal: 'ShareLocal' }[run]
  }, [run])
  return (
    <>
      <header>
        <div className="shell flex items-center justify-between">
          <div className="brand">
            <Logo />
            DeployLab<span>/</span>
            <small>Release qualification</small>
          </div>
          <div className="flex gap-4 items-center">
            <div className="mode">
              {run !== 'simulation' ? (
                <>
                  <GitFork />
                  Repository run
                </>
              ) : (
                <>
                  <FlaskConical />
                  {report.mode === 'fixture' ? 'Offline fixture' : report.mode}
                </>
              )}
            </div>
            <Export run={run} key={run} />
          </div>
        </div>
      </header>
      <main className="shell">
        <div className="runs" role="group" aria-label="Qualification runs">
          {[
            {
              name: 'GitHub to Slack',
              mode: 'Simulation',
              icon: FlaskConical,
              hash: 'simulation',
              blocked,
            },
            {
              name: 'ShareLocal',
              mode: 'Repository',
              icon: GitFork,
              hash: 'sharelocal',
              blocked: tunnel.blocked,
            },
            {
              name: 'EcoRouteAI',
              mode: 'Repository',
              icon: GitFork,
              hash: 'ecoroute',
              blocked: eco.blocked,
            },
          ].map((r) => (
            <a key={r.hash} href={'#' + r.hash} aria-current={run === r.hash ? 'page' : undefined}>
              <r.icon />
              <div>
                <b>{r.name}</b>
                <span>{r.mode}</span>
              </div>
              <strong className={r.blocked ? 'red' : 'green'}>
                {r.blocked ? <CircleX /> : <CircleCheck />}
                {r.blocked ? 'Blocked' : 'Approved'}
              </strong>
            </a>
          ))}
        </div>
        {run === 'ecoroute' ? <EcoRoute /> : run === 'sharelocal' ? <ShareLocal /> : <Simulation />}
      </main>
    </>
  )
}
createRoot(document.getElementById('root')!).render(<App />)
