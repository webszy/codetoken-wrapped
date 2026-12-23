import { collectorDigest, collectorVersion, skillDigest, skillVersion } from './collector-integrity.ts'
import type { RainAgent } from './rain-content.ts'

export const reportYear = 2026
export const skillPath = '/skill.md'
const targets = {
  all: { name: 'AI Coding', parameter: 'all', scope: 'Discover all supported local agents.' },
  codex: { name: 'Codex', parameter: 'codex', scope: 'Read only Codex history.' },
  claude: { name: 'Claude', parameter: 'claude-code', scope: 'Read only Claude Code history.' },
  grok: { name: 'Grok', parameter: 'grok-cli', scope: 'Read only xAI Grok Build CLI history.' },
  antigravity: { name: 'Antigravity', parameter: 'antigravity', scope: 'Read only Antigravity CLI and IDE history.' },
} as const satisfies Record<RainAgent, { name: string, parameter: string, scope: string }>

export function promptLabel(agent: RainAgent) {
  return `Generate my ${reportYear} ${targets[agent].name} Wrapped.`
}

// Keep previews and local development on the origin serving the skill.
export function createWrappedPrompt(origin: string, agent: RainAgent) {
  const target = targets[agent]
  const url = new URL(skillPath, new URL(origin).origin)
  if (!/^https?:\/\/[a-z0-9.:[\]-]+\/skill\.md$/i.test(url.href)) throw new Error('INVALID_SKILL_ORIGIN')
  return `Generate my ${reportYear} ${target.name} Wrapped with CodeToken Wrapped.

Selected source: ${agent === 'all' ? 'All' : target.name}. ${target.scope} Keep that selection even if no records are found.

Use a local terminal with Node 22.19+ (22.x) or 24.11+. Work in a new private temporary directory outside projects. Download Skill v${skillVersion} from ${url.href} exactly once, without redirects or credentials. This command verifies the complete Markdown SHA-256 before saving skill.md and prints only the guide.

node --input-type=module -e 'import{writeFileSync}from"node:fs";import{createHash}from"node:crypto";const r=await fetch("${url.href}",{redirect:"error",credentials:"omit",signal:AbortSignal.timeout(30000)});const b=Buffer.from(await r.arrayBuffer());if(r.status!==200||createHash("sha256").update(b).digest("hex")!=="${skillDigest}")throw Error("SKILL_INTEGRITY_FAILED");writeFileSync("skill.md",b,{flag:"wx",mode:384});console.log(b.toString().split("## Embedded collector")[0])'

Follow the verified guide. Use its exact extractor to programmatically copy the complete embedded Collector v${collectorVersion} and verify its SHA-256 against ${collectorDigest}. Never rewrite, simplify, repair or replace it.

Run node --disable-warning=ExperimentalWarning wrapped.mjs --agent ${target.parameter} --year ${reportYear} > report.json in the same directory using my device's time zone. Keep the V1 JSON local. On REPORT_TOO_LARGE (over 110000 UTF-8 bytes), preserve the complete file, explain and stop. Show only a brief verified summary and coverage gaps in my language. If the environment, download, integrity check or validation fails, stop and explain. If there is no usable history, say so. Never estimate usage.

Do not upload anything, send logs or results to external services, install packages, use administrator privileges, change history or expose prompts, paths, credentials or raw IDs.`
}

export const wrappedOrigin = 'https://wrapped.codetoken.cloud'

export interface PromptTicket {
  taskId: string
  agent: RainAgent
  year: number
  expiresAt: string
  submissionToken: string
}

export function createTaskPrompt(agent: RainAgent, ticket: PromptTicket) {
  if (ticket.agent !== agent || ticket.year !== reportYear
    || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(ticket.taskId)
    || !/^ctw1_[a-f0-9]{64}$/.test(ticket.submissionToken)
    || !Number.isFinite(Date.parse(ticket.expiresAt)) || Date.parse(ticket.expiresAt) <= Date.now()) {
    throw new Error('INVALID_PROMPT_TICKET')
  }
  return `${createWrappedPrompt(wrappedOrigin, agent)}

Private task details for reference only. Stop after the local summary. Do not contact the submission endpoint or use, save, print or share the credential.
Task ID: ${ticket.taskId}
Submission endpoint: ${wrappedOrigin}/api/report-tasks/${ticket.taskId}/submit
Expires at (UTC): ${new Date(ticket.expiresAt).toISOString()}
Submission credential: ${ticket.submissionToken}`
}
