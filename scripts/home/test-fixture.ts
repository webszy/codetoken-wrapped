import { readFileSync } from 'node:fs'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import type { Product } from '../../shared/wrapped/products.ts'
import type { TestContext } from 'node:test'
import { consume } from './consumer.ts'
import { issue } from './credential.ts'
import { upload } from './upload.ts'

export async function fixture(t: TestContext, migration = 10, initial: Product | 'all' = 'codex') {
  const sql = new DatabaseSync(':memory:')
  t.after(() => sql.close())
  for (const name of ['0000_report_tasks', '0001_report_upload', '0002_report_letters', '0003_reliability', '0004_single_agent_reports', '0005_report_deletion', '0006_deletion_schedule', '0007_home_control', '0008_letter_visibility', '0009_engagement', '0010_business_analytics']) {
    if (Number(name.slice(0, 4)) > migration) break
    sql.exec(readFileSync('scripts/home/drizzle/' + name + '.sql', 'utf8'))
  }
  const database = {
    prepare: (query: string) => ({
      bind(...args: SQLInputValue[]) {
        const stmt = sql.prepare(query)
        const run = () => ({ results: stmt.all(...args) })
        // Drizzle D1 maps owner-service projections by column position.
        const raw = async () => {
          stmt.setReturnArrays(true)
          return stmt.all(...args)
        }
        return { first: () => stmt.get(...args), run, all: run, raw }
      },
    }),
    batch(queries: { run: () => unknown }[]) {
      sql.exec('BEGIN')
      try {
        const results = queries.map(q => q.run())
        sql.exec('COMMIT')
        return results
      }
      catch (error) {
        sql.exec('ROLLBACK')
        throw error
      }
    },
  }
  const messages: string[] = []
  const limiter = { limit: () => ({ success: true }) }
  const queue = {
    send: async (body: string) => { messages.push(body) },
    metrics: () => ({ backlogCount: 0 }),
  }
  const env = { WRAPPED_DB: database, REPORT_QUEUE: queue, UPLOAD_IP: limiter,
    UPLOAD_TASK: limiter, UPLOAD_ADMISSION: limiter } as unknown as Parameters<typeof upload>[1]
  const productColumn = migration >= 4 ? 'agent,' : ''
  const productValue = migration >= 4 ? '?, ' : ''
  sql.prepare(`INSERT INTO reports(${productColumn}id,clerk_user_id,year,share_id,created_at,updated_at)
    VALUES (${productValue}'annual','owner',2026,'share',0,0)`).run(...(migration >= 4 ? [initial === 'all' ? 'legacy' : initial] : []))
  async function task(agent: Product | 'all') {
    const id = crypto.randomUUID()
    const { token, tokenHash } = await issue({ id, agent, year: 2026, clerkUserId: 'owner' }, new Date())
    sql.prepare(`INSERT INTO report_tasks(id,report_id,clerk_user_id,year,agent,token_hash,expires_at,created_at,updated_at)
      VALUES (?,'annual','owner',2026,?,?,unixepoch()+1800,0,0)`).run(id, agent, tokenHash)
    const status = () => sql.prepare('SELECT status FROM report_tasks WHERE id=?').get(id)?.status
    function post(body: string | Uint8Array, auth = token, type = 'application/json') {
      return upload(new Request('https://example.org/api/report-tasks/' + id + '/submit', {
        method: 'POST', body, headers: { 'Content-Type': type, 'Authorization': 'Bearer ' + auth },
      }), env, id)
    }
    return { id, post, status, token }
  }
  async function deliver(bodies = messages, attempts = 1, queue = 'codetoken-wrapped-submissions') {
    const events: string[] = []
    const batch = { queue, messages: bodies.map(body => ({
      attempts, body, ack: () => events.push('ack'), retry: (opts: { delaySeconds: number }) => events.push('retry' + opts.delaySeconds),
    })) }
    await consume(batch as unknown as Parameters<typeof consume>[0], env)
    return events
  }
  return { sql, env, queue, limiter, messages, task, deliver, ...await task(initial) }
}
