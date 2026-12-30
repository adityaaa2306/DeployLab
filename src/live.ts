import { spawn, execFileSync, type ChildProcess } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { Client, Connection } from '@temporalio/client'
import { postgres } from './store.ts'
import { sign, type Lab } from './lab.ts'
import type { Receipt } from './service.ts'

async function until<T>(task: () => Promise<T>) {
  for (let attempt = 0; attempt < 90; attempt++) {
    try {
      return await task()
    } catch {
      await sleep(1000)
    }
  }
  throw Error('Service readiness deadline exceeded')
}
const address = (port: number) => 'http://127.0.0.1:' + port
function run(...[cmd, ...args]: string[]) {
  execFileSync(cmd, args, { stdio: 'inherit', timeout: 240000 })
}
async function control(path: string, body: object) {
  const response = await fetch(address(28474) + '/proxies' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(3000),
  })
  if (!response.ok) throw Error('Proxy control failed')
}
export async function live(mode: 'compose' | 'kind'): Promise<Lab> {
  const key = process.env.SIGNING_KEY
  const name = process.env.LAB_NAME
  if (!key || !name || !/^deploylab-\d+$/.test(name)) throw Error('Start via scripts/live.sh')
  const kind = mode === 'kind'
  if (
    kind &&
    execFileSync('kubectl', ['config', 'current-context'], { encoding: 'utf8' }).trim() !==
      'kind-' + name
  )
    throw Error('Refusing foreign cluster')
  const forwards: ChildProcess[] = []
  function forward(svc: string, port: number, target: number) {
    const child = spawn('kubectl', ['port-forward', 'svc/' + svc, port + ':' + target], {
      stdio: 'ignore',
    })
    forwards.push(child)
    return child
  }
  let api: ChildProcess | undefined
  if (kind) {
    forward('db', 25432, 5432)
    forward('proxy', 28474, 8474)
    forward('temporal', 27233, 7233)
  }
  const store = await postgres('127.0.0.1', 25432)
  let connection: Connection | undefined
  const close = async () => {
    forwards.forEach((p) => p.kill())
    await connection?.close()
    await store.close()
  }
  try {
    await until(() => control('', { name: 'ledger', listen: '0.0.0.0:15432', upstream: 'db:5432' }))
    connection = await until(() =>
      Connection.connect({ address: '127.0.0.1:27233', connectTimeout: '2s' }),
    )
    const client = new Client({ connection })
    const endpoint = address(28080)
    return {
      mode,
      store,
      close,
      async deploy(phase, version) {
        if (kind) {
          api?.kill()
          if (phase === 'rollback') run('helm', 'rollback', 'lab', '1', '--wait')
          else
            run(
              'helm',
              phase === 'baseline' ? 'install' : 'upgrade',
              'lab',
              'cluster',
              '--set',
              'release=' + version,
              '--wait',
            )
          api = forward('adapter', 28080, 8080)
        } else {
          process.env.RELEASE = version
          run('docker', 'compose', 'up', '-d', '--force-recreate', 'adapter', 'worker')
        }
        return until(async () => {
          const info = await (
            await fetch(endpoint + '/ready', { signal: AbortSignal.timeout(2500) })
          ).json()
          if (!info.ready || info.version !== version) throw Error('Unexpected revision')
          return info.version as string
        })
      },
      async setup(state) {
        const response = await fetch(endpoint + '/setup', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(state),
          signal: AbortSignal.timeout(5000),
        })
        if (!response.ok) throw Error('Setup failed')
      },
      async hook(raw, tampered) {
        const response = await fetch(endpoint + '/hook', {
          method: 'POST',
          headers: {
            'x-signature': sign(key, tampered ? 'altered' : raw),
            'content-type': 'text/plain',
          },
          body: raw,
          signal: AbortSignal.timeout(10000),
        })
        return { ...((await response.json()) as Receipt), status: response.status }
      },
      async cut(disabled) {
        await control('/ledger', { enabled: !disabled })
      },
      async restart(id, log) {
        const handle = await client.workflow.start('dispatch', {
          args: [id],
          workflowId: id,
          taskQueue: 'deploylab',
          workflowExecutionTimeout: '120s',
        })
        const checkpoint = await handle.query<boolean>('checkpoint')
        log('Temporal', 'Checkpoint queried • workflow waiting')
        const previous = execFileSync(
          kind ? 'kubectl' : 'docker',
          kind
            ? ['get', 'pods', '-l', 'app=worker', '-o', 'jsonpath={.items[*].metadata.name}']
            : ['compose', 'ps', '-q', 'worker'],
          { encoding: 'utf8' },
        ).trim()
        if (!previous) throw Error('No active worker')
        if (kind) run('kubectl', 'delete', 'pod', '-l', 'app=worker', '--grace-period=1')
        else run('docker', 'compose', 'up', '-d', '--force-recreate', 'worker')
        await handle.signal('resume')
        const owner = await handle.result()
        log('Temporal', 'Signal processed • activity completed on replacement worker')
        return (
          checkpoint && typeof owner === 'string' && owner.length > 0 && !previous.includes(owner)
        )
      },
    }
  } catch (error) {
    await close()
    throw error
  }
}
