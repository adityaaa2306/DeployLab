import { createHmac, randomBytes } from 'node:crypto'
import { service, type Release, type Setup, type Receipt } from './service.ts'
import { Memory, type Store } from './store.ts'
export interface Lab {
  mode: 'fixture' | 'kind' | 'compose'
  store: Store
  deploy(phase: Phase, version: Release): Promise<string>
  setup(state: Setup): Promise<void>
  hook(raw: string, tampered: boolean): Promise<Receipt & { status: number }>
  cut(disabled: boolean): Promise<void>
  restart(id: string, log: Log): Promise<boolean>
  close(): Promise<void>
}
export type Phase = 'baseline' | 'candidate' | 'rollback'
export type Log = (component: string, detail: string) => void
export function sign(key: string, body: string) {
  return createHmac('sha256', key).update(body).digest('hex')
}
export function fixture(): Lab {
  const store = new Memory()
  const key = randomBytes(32).toString('hex')
  let app: ReturnType<typeof service>
  let offline = false
  return {
    mode: 'fixture',
    store,
    async deploy(_, version) {
      await app?.close()
      app = service(
        version,
        {
          ...store,
          list: () => store.list(),
          close: () => store.close(),
          put: (m) => {
            if (offline) throw Error('Disconnected')
            return store.put(m)
          },
        },
        key,
      )
      const r = await app.inject({ method: 'GET', url: '/ready' })
      if (!r.json().ready || r.json().version !== version) throw Error('Readiness failed')
      return version
    },
    async setup(state) {
      const res = await app.inject({ method: 'POST', url: '/setup', payload: state })
      if (res.statusCode !== 200) throw Error('Setup failed')
    },
    async hook(raw, tampered) {
      const res = await app.inject({
        method: 'POST',
        url: '/hook',
        headers: {
          'content-type': 'text/plain',
          'x-signature': sign(key, tampered ? 'altered' : raw),
        },
        payload: raw,
      })
      return { ...res.json<Receipt>(), status: res.statusCode }
    },
    async cut(disabled) {
      offline = disabled
    },
    async restart(id, log) {
      const journal = JSON.stringify({ id, channel: '#engineering', issue: 'Fix login' })
      log('Worker', 'Checkpoint saved • worker A stopped')
      // Rehydrate into a fresh handler, with only the serialized journal as input.
      const resume = async (serialized: string) => {
        const task = JSON.parse(serialized)
        return store.put({
          key: 'acme/' + task.id,
          channel: task.channel,
          text: 'New GitHub issue: ' + task.issue,
        })
      }
      const recovered = await resume(journal)
      log('Worker', 'Worker B replayed the checkpoint')
      return recovered
    },
    async close() {
      await app?.close()
    },
  }
}
