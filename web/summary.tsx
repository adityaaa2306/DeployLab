import { OctagonX, ShieldCheck } from 'lucide-react'

interface Phase {
  label: string
  version: string
  results: { passed: boolean; name: string }[]
}

export function Summary({
  blocked,
  description,
  phases,
  inspect,
}: {
  blocked: boolean
  description: string
  phases: Phase[]
  inspect: (phase: number, step: number) => void
}) {
  const Status = blocked ? OctagonX : ShieldCheck
  return (
    <div className="panel summary">
      <div className={'verdict ' + (blocked ? 'red' : 'green')}>
        <div className="flex gap-3 items-center">
          <Status />
          {blocked ? 'Release blocked' : 'Release approved'}
        </div>
        <p>{description}</p>
      </div>
      {phases.map((p, index) => {
        const total = p.results.length,
          pass = p.results.filter((c) => c.passed).length
        return (
          <div className="phase" key={p.label}>
            <div className="flex items-center justify-between">
              <b className="capitalize">{p.label}</b>
              <code>{p.version}</code>
            </div>
            <div className="bars">
              {p.results.map((r, i) => (
                <button
                  className={r.passed ? '' : 'failed'}
                  key={i}
                  title={r.name + ' · ' + (r.passed ? 'Passed' : 'Failed')}
                  aria-label={p.label + ' ' + r.name}
                  onClick={() => inspect(index, i)}
                />
              ))}
            </div>
            <div className="flex justify-between items-center">
              <span>
                {pass}/{total} passed
              </span>
              <strong className={pass === total ? 'green' : 'red'}>
                {Math.round((100 * pass) / total)}%
              </strong>
            </div>
          </div>
        )
      })}
    </div>
  )
}
