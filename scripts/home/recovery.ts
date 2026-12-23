// A late delivery is still valid until its owner explicitly abandons it.
// The deadline also works on demand, independently of Cron and DLQ availability.
export const recoverySeconds = 15 * 60
export const deadQueue = 'codetoken-wrapped-dead'
