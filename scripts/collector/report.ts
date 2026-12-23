import { validateReport } from '../../shared/wrapped/consistency.ts'
import { aggregate } from './aggregate.ts'
import { clean } from './clean.ts'
import { dispatch } from './dispatch.ts'
import type { Choice } from './dispatch.ts'
import type { Options } from './local.ts'

export const collectorVersion = '1.1.0'

/** The only serializable business output. Never spread a local record here. */
export async function collectReport(choice: Choice, options: Options = {}) {
  const run = clean(await dispatch(choice, options))
  const checked = validateReport({
    schemaVersion: '1.0.0',
    metadata: {
      ...run.window, collectedAt: run.collectedAt, generatedAt: options.collectedAt ?? new Date().toISOString(),
      scope: 'current_device_available_history', collectorVersion,
    },
    ...aggregate(run),
  })
  if (!checked.ok) throw new Error('INVALID_REPORT_' + checked.issues[0]?.code)
  return checked.report
}
