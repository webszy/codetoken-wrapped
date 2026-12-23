import { reportByteLimit, utf8Bytes } from '../../shared/wrapped/size.ts'
import type { WrappedReportV1 } from '../../shared/wrapped/schema.ts'

export function emitReport(report: WrappedReportV1, stdout: (text: string) => void, stderr: (text: string) => void) {
  const json = JSON.stringify(report)
  const bytes = utf8Bytes(json)
  stdout(json)
  if (bytes <= reportByteLimit) return 0
  stderr('REPORT_TOO_LARGE ' + bytes + ' > ' + reportByteLimit)
  return 2
}
