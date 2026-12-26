// Aggregate the exact keys being erased in the same transaction as the DELETE.
// Lifetime counts are independent of the short-lived daily uniqueness keys.
export function retireViews(db: D1Database, window: string, parameter: number | string) {
  return [
    db.prepare(`INSERT INTO distribution_daily(target,day,channel,views)
      SELECT target,day,channel,count(*) FROM report_views
      WHERE rowid IN (${window}) AND channel IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM reports WHERE share_id=target AND deleting=1)
      GROUP BY target,day,channel
      ON CONFLICT(target,day,channel) DO UPDATE SET views=views+excluded.views`).bind(parameter),
    db.prepare(`DELETE FROM report_views WHERE rowid IN (${window})`).bind(parameter),
  ]
}
