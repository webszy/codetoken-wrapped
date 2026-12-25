import assert from 'node:assert/strict'
import type { TestContext } from 'node:test'
import { drizzle } from 'drizzle-orm/d1'
import { fixture } from './test-fixture.ts'
import { synthetic, syntheticSources } from './synthetic.ts'
import { sample } from './synthetic-letters.ts'
import { upload } from './upload.ts'
import { createTask } from './server/services/report-tasks.ts'
import { reportOverviews } from './server/services/report-access.ts'
import { changeSharing, publicReport } from './server/services/sharing.ts'

export async function sharingFixture(t: TestContext) {
  const f = await fixture(t)
  const owner = 'synthetic-private-owner'
  const db = f.env.WRAPPED_DB
  const orm = drizzle(db)
  const summary = async (agent = 'codex') => (await reportOverviews(db, owner)).find(r => r.agent === agent)!
  const create = async (agent: 'codex' | 'claude' = 'codex') =>
    createTask(orm, owner, agent, new Date(), (await summary(agent))?.reportId)
  async function save(task: Awaited<ReturnType<typeof create>>, days: number, finish = true) {
    const agent = task.agent === 'claude' ? 'claude' : 'codex'
    const report = synthetic([...syntheticSources[agent]], 2, false, days)
    const letter = sample(agent)
    const input = new Request('https://example.org/', {
      method: 'POST', body: JSON.stringify({ report, letter }),
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + task.submissionToken, 'X-Letter-Confirmed': 'true' },
    })
    assert.equal((await upload(input, f.env, task.taskId)).status, 202)
    const message = f.messages.pop()!
    if (finish) assert.deepEqual(await f.deliver([message]), ['ack'])
    return report
  }
  const task = await create()
  const { reportId, shareId } = await summary()
  const guest = () => publicReport(db, shareId)
  const share = (isPublic: boolean) => changeSharing(db, owner, reportId, { isPublic })
  return { ...f, db, owner, create, task, summary, reportId, shareId, save, guest, share }
}
