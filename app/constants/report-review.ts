import { letterReview } from './letter-review.ts'
import { productSources } from '../../shared/wrapped/products.ts'

// One offline gate for the public Skill and the authenticated full prompt.
// The caller provides the verified V1 validator. No network or credential access.
export const reportReview = `function reportReview({agent, year, endpoint, expiresAt}) {
  const sources = ${JSON.stringify(productSources)}
  if (!Object.hasOwn(sources, agent) || year !== 2026) throw Error("INVALID_SCOPE")
  const ids = sources[agent]
  function inScope(r) {
    const exact = values => Array.isArray(values) && values.length === ids.length && ids.every(id => values.includes(id))
    return r.schemaVersion === "1.0.0" && r.metadata.year === year && r.agents.length > 0 &&
      r.selection.mode === "selected" && exact(r.selection.selectedAgentIds) && exact(r.coverage.agents.map(a => a.agentId)) &&
      [...r.selection.discoveredAgentIds,...r.selection.includedAgentIds,...r.agents.map(a=>a.agentId),
       ...r.models.map(a=>a.agentId),...r.unattributed.models.map(a=>a.agentId)].every(id=>ids.includes(id))
  }
  function parse(body) {
    const text = new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(body)
    if (!text.startsWith("{") || !text.endsWith("}")) throw Error("INVALID_REPORT")
    return JSON.parse(text)
  }
  async function reviewReport(bytes, mode, validate) {
    const body = new Uint8Array(bytes)
    if (!body.length || body.length > 110000 || !["Script Mode","Agent Mode"].includes(mode)) throw Error("INVALID_REVIEW")
    const r = parse(body)
    if (typeof validate !== "function" || await validate(r, new Uint8Array(body)) !== true || !inScope(r)) throw Error("INVALID_REPORT")
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",body)), b=>b.toString(16).padStart(2,"0")).join("")
    const shown = n => n === null ? "Unknown" : n
    return {hash, agent, year:r.metadata.year, timeZone:r.metadata.timeZone, mode,
      tokens:Object.fromEntries(Object.entries(r.summary.tokens).map(([k,n])=>[k,shown(n)])),
      requests:shown(r.summary.modelRequests), sessions:shown(r.summary.sessions), activeDays:r.activity.activeDays,
      longestStreak:r.activity.longestStreak, coverage:r.coverage.status, tokenCoverage:r.coverage.tokenCoverage,
      sources:r.coverage.agents.map(a=>({source:a.agentId,status:a.status,omitted:shown(a.omittedRecords)})),
      warnings:r.warnings, bytes:body.length, endpoint}
  }
  async function approvedBytes(bytes, verifiedHash, yes, validate) {
    if (yes !== true) return "DECLINED"
    if (!bytes?.length || bytes.length > 110000) return "INVALID_SIZE"
    const body = new Uint8Array(bytes)
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", body)), b => b.toString(16).padStart(2,"0")).join("")
    if (hash !== verifiedHash) return "CHANGED"
    const r = parse(body)
    if (typeof validate !== "function" || await validate(r, new Uint8Array(body)) !== true) return "INVALID_REPORT"
    if (!inScope(r)) return "INVALID_SCOPE"
    if (!Number.isFinite(Date.parse(expiresAt)) || Date.now() >= Date.parse(expiresAt)) return "EXPIRED"
    return body
  }
  async function reviewFile(read, mode, validate) {
    return reviewReport(await read(), mode, validate)
  }
  async function approvedFile(read, hash, yes, validate) {
    if (yes !== true) return "DECLINED"
    return approvedBytes(await read(), hash, yes, validate)
  }
  ${letterReview}
  async function reviewLetter(bytes, author) {
    if (author !== agent) throw Error("WRONG_AGENT")
    const body = new Uint8Array(bytes)
    if (!body.length || body.length > 4096 || checkLetter(body, author) !== true) throw Error("INVALID_LETTER")
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",body)), b=>b.toString(16).padStart(2,"0")).join("")
    return {hash, letter:parse(body)}
  }
  async function approvedSubmission(bytes, verifiedHash, choice, validate, draft) {
    const both = choice === "both"
    if (!both && (choice !== true || draft !== undefined)) return "DECLINED"
    const report = await approvedBytes(bytes, verifiedHash, true, validate)
    if (typeof report === "string") return report
    if (!both) return {body:report, withLetter:false}
    if (!draft || draft.author !== agent) return "WRONG_AGENT"
    const copy = new Uint8Array(draft.bytes)
    const checked = await reviewLetter(copy, draft.author)
    if (checked.hash !== draft.hash) return "CHANGED"
    if (Date.now() >= Date.parse(expiresAt)) return "EXPIRED"
    const decode = body => new TextDecoder("utf-8",{fatal:true}).decode(body)
    const body = new TextEncoder().encode('{"report":'+decode(report)+',"letter":'+decode(copy)+'}')
    return {body, withLetter:true}
  }
  return {reviewReport, approvedBytes, reviewFile, approvedFile, reviewLetter, approvedSubmission}
}`
