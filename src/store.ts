import pg from 'pg'
export interface Message {
  key: string
  channel: string
  text: string
}
export interface Store {
  put(message: Message): Promise<boolean>
  list(): Promise<Message[]>
  close(): Promise<void>
}
export class Memory implements Store {
  private rows = new Map<string, Message>()
  async put(m: Message) {
    if (this.rows.has(m.key)) return false
    this.rows.set(m.key, m)
    return true
  }
  async list() {
    return [...this.rows.values()].sort((a, b) => a.key.localeCompare(b.key))
  }
  async close() {}
}
export async function postgres(host: string, port: number, init = false): Promise<Store> {
  const pool = new pg.Pool({
    host,
    port,
    user: 'postgres',
    password: process.env.PGPASSWORD,
    database: 'postgres',
    connectionTimeoutMillis: 3000,
    query_timeout: 5000,
  })
  pool.on('error', () => {
    /* Idle connections are expected to drop during a proxy cut. */
  })
  if (init)
    await pool.query(
      'CREATE TABLE IF NOT EXISTS messages (key text primary key,channel text not null,text text not null)',
    )
  return {
    async put(m) {
      const result = await pool.query(
        'INSERT INTO messages VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [m.key, m.channel, m.text],
      )
      return result.rowCount === 1
    },
    async list() {
      return (await pool.query<Message>('SELECT key, channel, text FROM messages ORDER BY key'))
        .rows
    },
    async close() {
      await pool.end()
    },
  }
}
