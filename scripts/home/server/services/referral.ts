import { isShareId, officialShareId } from '../../../../shared/wrapped/sharing.ts'
import { attributionSeconds } from '../../../../shared/wrapped/distribution.ts'
import { sha256 } from '../../credential.ts'
import { publicTarget } from './sharing.ts'

// The optional header is a hint, never evidence of a visit. A visitor can
// sign in after viewing. Check both existing, report-scoped identity domains.
export async function attributeTask(db: D1Database, target: string, task: string, userId: string, anonymous?: string) {
  if (target !== officialShareId && !isShareId(target)) return
  const account = await sha256(JSON.stringify([target, { userId }]))
  const guest = isShareId(anonymous) ? await sha256(JSON.stringify([target, { anonymous }])) : account
  const permission = target === officialShareId ? '' : `AND EXISTS (SELECT 1 ${publicTarget}
    AND r.clerk_user_id<>t.clerk_user_id AND coalesce((SELECT share_changed_at FROM report_engagement WHERE target=v.target),0)<=v.recorded_at)`
  await db.prepare(`INSERT INTO report_referrals(task_id,target)
    SELECT t.id,v.target FROM report_tasks t JOIN reports dest ON dest.id=t.report_id AND dest.deleting=0
    JOIN report_views v ON v.target=? AND v.visitor IN (?,?)
      AND v.day BETWEEN t.created_at/86400-1 AND t.created_at/86400
      AND t.created_at-v.recorded_at BETWEEN 0 AND ?-1
    WHERE t.id=? AND t.clerk_user_id=? ${permission}
    LIMIT 1 ON CONFLICT(task_id) DO NOTHING`)
    .bind(target, account, guest, attributionSeconds, task, userId,
      ...(target === officialShareId ? [] : [target])).run()
}
