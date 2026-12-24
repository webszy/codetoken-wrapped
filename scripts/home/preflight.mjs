import { validateReport } from '../../shared/wrapped/consistency.ts'
import { validateReportSchema } from '../../shared/wrapped/schema.ts'
import { sha256 } from './credential.ts'
import { parseLetter } from './letters/content.ts'
import { productSql } from './letters/scope.ts'

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const capabilities = `SELECT
    EXISTS(SELECT 1 FROM pragma_table_info('home_control')) control,
    EXISTS(SELECT 1 FROM pragma_table_info('reports') WHERE name='agent') scoped,
    EXISTS(SELECT 1 FROM pragma_table_info('reports') WHERE name='deleting') deletion,
    EXISTS(SELECT 1 FROM pragma_table_info('reports') WHERE name='latest_task_id') latest,
    EXISTS(SELECT 1 FROM pragma_table_info('report_submissions')) versions,
    EXISTS(SELECT 1 FROM pragma_table_info('report_letters')) letters,
    EXISTS(SELECT 1 FROM pragma_table_info('report_intents')) intents`

const pages = {
  reports: 'SELECT rowid cursor,id,share_id FROM reports WHERE rowid>? ORDER BY rowid LIMIT 100',
  versions: `SELECT s.version cursor,s.report_json,s.digest,s.task_id,t.year
    FROM report_submissions s LEFT JOIN report_tasks t ON t.id=s.task_id
    WHERE s.version>? AND s.report_json IS NOT NULL ORDER BY s.version LIMIT 8`,
  letters: `SELECT p.rowid cursor,p.agent,p.language,p.retrospective,p.outlook,l.digest
    FROM report_letters p LEFT JOIN letter_tasks l ON l.id=p.task_id WHERE p.rowid>? ORDER BY p.rowid LIMIT 32`,
}
const totals = {
  reports: 'SELECT count(*) n FROM reports',
  versions: 'SELECT count(*) n FROM report_submissions WHERE report_json IS NOT NULL',
  letters: 'SELECT count(*) n FROM report_letters',
}

// The latest attempt can be failed, expired or still in flight. Only intent
// order matters. During paged deletion its task may already have been removed.
const checks = {
  foreignKey: 'pragma_foreign_key_check',
  duplicateShare: '(SELECT share_id FROM reports GROUP BY share_id HAVING count(*)>1)',
  intent: 'report_tasks t LEFT JOIN report_intents i ON i.task_id=t.id WHERE i.sequence IS NULL',
  task: `report_tasks t LEFT JOIN report_submissions s ON s.task_id=t.id
    WHERE (t.status='ready')<>(s.report_json IS NOT NULL)
    OR (t.status IN ('queued','processing') AND s.task_id IS NULL)`,
  version: 'report_submissions WHERE version<=0 OR version>9007199254740991',
  scope: `report_submissions s JOIN report_tasks t ON t.id=s.task_id WHERE
    s.report_id IS NOT t.report_id OR s.report_version IS NULL OR s.report_version<=0 OR s.report_version>9007199254740991`,
  retired: `reports r WHERE EXISTS (SELECT 1 FROM retired_report_ids x
    WHERE x.report_id=r.id OR x.share_id=r.share_id)`,
  latestTask: `reports r LEFT JOIN report_tasks t ON t.id=r.latest_task_id
    LEFT JOIN report_intents i ON i.task_id=t.id
    WHERE r.deleting=0 AND (
      (r.latest_task_id IS NOT NULL AND (t.report_id IS NOT r.id OR t.clerk_user_id IS NOT r.clerk_user_id
        OR t.year IS NOT r.year OR (r.agent<>'legacy' AND t.agent IS NOT r.agent) OR i.sequence IS NULL))
      OR i.sequence IS NOT (SELECT max(j.sequence) FROM report_tasks a
        JOIN report_intents j ON j.task_id=a.id WHERE a.report_id=r.id))`,
  letterLink: `letter_tasks l LEFT JOIN report_submissions s ON s.version=l.version
    LEFT JOIN report_tasks t ON t.id=s.task_id
    LEFT JOIN report_letters p ON p.task_id=l.id AND p.report_id=l.report_id AND p.version=l.version AND p.agent=l.agent
    WHERE t.report_id IS NOT l.report_id OR t.status IS NOT 'ready' OR t.year IS NOT l.year
      OR (l.status='received')<>(p.id IS NOT NULL)
      OR NOT EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(s.report_json) THEN s.report_json END,
        '$.selection.includedAgentIds') source WHERE ${productSql}=l.agent)`,
}
function pointer(deletion) {
  return `reports r LEFT JOIN report_submissions s ON s.version=r.current_version
    LEFT JOIN report_tasks t ON t.id=s.task_id WHERE (r.status='ready')<>(r.current_version IS NOT NULL)
      OR (r.current_version IS NOT NULL AND (t.report_id IS NOT r.id OR t.status IS NOT 'ready' OR s.report_json IS NULL))
      OR (r.current_version IS NULL ${deletion ? 'AND r.deleting=0' : ''}
        AND EXISTS (SELECT 1 FROM report_tasks a WHERE a.report_id=r.id AND a.status='ready'))`
}

// No report identifiers leave D1 in the operational state check.
const controlState = `SELECT count(*) AS n, max(writes_blocked) AS blocked FROM home_control
  WHERE id=1 AND typeof(generation)='integer' AND generation BETWEEN 0 AND 9007199254740991
    AND typeof(due)='integer' AND due BETWEEN 0 AND 9007199254740991
    AND typeof(report_id)='text' AND writes_blocked IN (0,1)`
export async function readWriteFence(read) {
  const rows = await read(controlState)
  if (rows.length !== 1 || rows[0].n !== 1 || ![0, 1].includes(rows[0].blocked)) throw new Error('INVALID_HOME_CONTROL')
  return rows[0].blocked === 1
}

const countSql = clause => 'SELECT count(*) n FROM ' + clause
const allowed = new Set([capabilities, controlState, ...Object.values(pages), ...Object.values(totals),
  ...[...Object.values(checks), pointer(false), pointer(true)].map(countSql)])
export function isPreflightQuery(sql) {
  return allowed.has(sql)
}

export async function preflight(read) {
  const errors = {}
  const counts = { reports: 0, versions: 0, letters: 0, errors }
  const fail = (kind, n = 1) => { if (n) errors[kind] = (errors[kind] ?? 0) + n }
  const count = async (kind, query) => {
    const [{ n }] = await read(countSql(query))
    if (!Number.isSafeInteger(n) || n < 0) throw new Error()
    fail(kind, n)
  }
  const [schema] = await read(capabilities)
  const { control, scoped, deletion, latest, versions, letters, intents } = schema
  if (![control, scoped, deletion, latest, versions, letters, intents].every(flag => flag === 0 || flag === 1)
    || control > deletion || latest !== deletion || deletion > scoped || scoped > intents || intents > letters || letters > versions) throw new Error()
  if (control) await readWriteFence(read)
  await count('foreignKey', checks.foreignKey)
  await count('duplicateShare', checks.duplicateShare)
  if (intents) await count('intent', checks.intent)
  if (versions) {
    await count('task', checks.task)
    await count('version', checks.version)
    if (scoped) await count('version', checks.scope)
    await count('pointer', pointer(deletion))
  }
  if (deletion) {
    await count('retired', checks.retired)
    await count('latestTask', checks.latestTask)
  }
  if (letters) await count('letterLink', checks.letterLink)

  async function scan(kind, check) {
    if (kind !== 'reports' && !schema[kind]) return
    const query = pages[kind]
    let cursor = 0
    for (;;) {
      const rows = await read(query, [cursor])
      if (!rows.length) break
      for (const row of rows) {
        if (!Number.isSafeInteger(row.cursor) || row.cursor <= cursor) throw new Error()
        cursor = row.cursor
        counts[kind]++
        await check(row)
      }
    }
  }
  await scan('reports', (r) => {
    if (!uuid.test(r.id)) fail('reportId')
    if (!uuid.test(r.share_id)) fail('shareId')
  })
  await scan('versions', async (r) => {
    if (!uuid.test(r.task_id)) fail('taskId')
    if (await sha256(r.report_json) !== r.digest) fail('digest')
    let body
    try { body = JSON.parse(r.report_json) }
    catch { return fail('json') }
    // Same V1 readability rules as getReportBody. No new upload scope checks.
    if (!validateReportSchema(body).ok) return fail('schema')
    const checked = validateReport(body)
    if (!checked.ok || !checked.report.agents.length) fail('consistency')
    if (body.metadata.year !== r.year) fail('year')
  })
  await scan('letters', async ({ agent, language, retrospective, outlook, digest }) => {
    const letter = parseLetter({ agent, language, retrospective, outlook })
    if (!letter || await sha256(JSON.stringify(letter)) !== digest) fail('letterDigest')
  })
  for (const [key, sql] of Object.entries(totals)) {
    if (key !== 'reports' && !schema[key]) continue
    const [{ n }] = await read(sql)
    if (n !== counts[key]) fail('incomplete')
  }
  return counts
}
