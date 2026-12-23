import { parseArgs } from 'node:util'
import { isAbsolute } from 'node:path'
import { choices } from './dispatch.ts'
import type { Choice } from './dispatch.ts'
import { emitReport } from './output.ts'
import { collectReport } from './report.ts'
import { windowFor } from './local.ts'

async function main() {
  const { values, tokens } = parseArgs({
    tokens: true,
    options: {
      agent: { type: 'string' }, year: { type: 'string', default: '2026' },
      timezone: { type: 'string' }, home: { type: 'string' }, help: { type: 'boolean' },
    },
  })
  const names = tokens.flatMap(token => token.kind === 'option' ? [token.name] : [])
  if (new Set(names).size !== names.length) throw new Error('INVALID_OPTIONS')
  if (values.help) {
    console.log('node wrapped.mjs --agent <' + choices.join('|') + '> [--year 2026] [--timezone Asia/Shanghai] [--home ABSOLUTE_TEST_HOME]')
    return
  }
  const choice = values.agent as Choice
  if (!choices.includes(choice) || !/^20\d\d$/.test(values.year) || (values.home !== undefined && !isAbsolute(values.home))) {
    throw new Error('INVALID_OPTIONS')
  }
  const options = { year: Number(values.year), timeZone: values.timezone, home: values.home }
  windowFor(options)
  const report = await collectReport(choice, options)
  process.exitCode = emitReport(report, text => process.stdout.write(text), code => console.error(code))
}

try {
  await main()
}
catch (error) {
  const message = error instanceof Error ? error.message : ''
  const code = message.startsWith('INVALID_REPORT_') ? 'REPORT_VALIDATION_FAILED'
    : message === 'INVALID_COUNT' ? 'UNSAFE_COUNT' : 'INVALID_OPTIONS_OR_TIME'
  console.error(code)
  process.exitCode = 1
}
