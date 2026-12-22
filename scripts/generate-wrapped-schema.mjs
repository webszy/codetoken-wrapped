import { writeFile } from 'node:fs/promises'
import { wrappedReportJsonSchema } from '../shared/wrapped/schema.ts'

const destination = new URL('../shared/wrapped/report-v1.schema.json', import.meta.url)
await writeFile(destination, JSON.stringify(wrappedReportJsonSchema(), null, 2) + '\n')
