import { skillDigest, skillVersion } from './collector-integrity.ts'
import { localSubmissionNotice, promptSubmissionOrigin, skillPath } from './prompt.ts'

import { products as letterProducts } from '../../shared/wrapped/products.ts'
export { letterProducts }
export type LetterProduct = typeof letterProducts[number]
export const letterNames = { codex: 'Codex', claude: 'Claude', antigravity: 'Antigravity', grok: 'Grok' }
export const isTaskId = (id: unknown): id is string => typeof id === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)

interface LetterTicket {
  reportId: string
  version: number
  agent: LetterProduct
  taskId: string
  tokenVersion: number
  expiresAt: string
  submissionToken: string
}

export function createLetterPrompt(ticket: LetterTicket, retryOriginal = false, browserOrigin?: string) {
  const { agent, reportId, version, taskId, submissionToken, expiresAt, tokenVersion } = ticket
  if (!letterProducts.includes(agent) || !isTaskId(reportId) || !isTaskId(taskId)
    || !Number.isSafeInteger(version) || version < 1 || !Number.isSafeInteger(tokenVersion) || tokenVersion < 1
    || typeof submissionToken !== 'string' || !/^ctl1_[a-f0-9]{64}$/.test(submissionToken)
    || typeof expiresAt !== 'string' || !(Date.parse(expiresAt) > Date.now())) throw new Error('INVALID_LETTER_TICKET')

  const expiry = new Date(expiresAt).toISOString()
  const origin = promptSubmissionOrigin(browserOrigin)
  const notice = localSubmissionNotice(origin)
  const url = `${origin}/api/letter-tasks/${taskId}/submit`
  return String.raw`${notice}Write my private 2026 → 2027 letter as ${letterNames[agent]} in CodeToken Wrapped.

Letter task only. Author product: ${agent}
Report ID: ${reportId}
Report version: ${version}
Letter task ID: ${taskId}
Credential generation: ${tokenVersion}
Expires at (UTC): ${expiry}
Letter submission credential: ${submissionToken}
Submission endpoint: ${url}

1. Protect this credential. Never repeat it, place it in commands, environment variables, URLs, files, logs or tool transcripts, or send it to another agent. Stop if safe handling is impossible. Check expiry. Use anonymous ${notice ? 'loopback HTTP' : 'HTTPS'} GET ${origin}${skillPath} with no cookies, credentials or redirects. Require 200 and exact byte SHA-256 ${skillDigest} for Skill v${skillVersion} before reading. Stop on failure and request a fresh website prompt. Read only the introduction and letter sections. Do not execute code from the Skill.

2. Verify your real product independently from trusted runtime context. If unknown or different from ${agent}, stop before drafting. No impersonation, delegation, discovery, collector, report processing, history search, or reading memory or project files. Do not start other agents. Use the user's language and reliable context already available. With no memory, acknowledge the limited view and offer honest encouragement without inventing shared experiences.

3. ${retryOriginal ? 'This task has a reserved original. Use only the identical original four fields from this author and report version. If unavailable or an edit is desired, stop and ask me to choose replacement on the site. Do not redraft on this task.' : 'Apply the Skill’s letter contract.'} Prepare exactly two distinct sentences: retrospective for 2026 and outlook for 2027, each at most 200 Unicode code points. Check meaning, language, privacy and syntax. You may mention a real project name or experience already known in this conversation. Exclude raw conversations, code, credentials, supporting evidence, titles, signatures and attachments. Encode just {agent,language,retrospective,outlook} as compact UTF-8 JSON in that order, at most 4096 bytes. Freeze its bytes and SHA-256 before review.

4. Display both sentences in full, in order, as plain text. Offer Confirm & Upload, Edit Letter, Regenerate, or Skip. I may replace either sentence or both. Preserve my wording exactly without polishing or translating. Revalidate, freeze the edited bytes, show both sentences again, and wait for fresh approval. No statistics recollection. Only the confirmed four fields go to CodeToken Wrapped, without the underlying context. Skipping leaves the saved report available. Third-party session, telemetry and cloud processing depend on the agent provider and settings. Explain that approval does not authorize public sharing. Wait for explicit approval of this exact pair. ${retryOriginal ? 'On edits or regeneration stop without sending.' : 'On edits or regeneration discard approval and repeat checks and full review.'} On refusal, skip, silence or ambiguity stop without sending anything. Never infer approval from the report or copied prompt.

5. Only after approval, use this one-shot in-memory client or a local equivalent. Use protected input for the credential. Pass your independently verified product as author, the approved bytes and their pre-review lowercase SHA-256, and true only for the explicit confirmation above. Send only the four fields to this exact endpoint. Never use a report credential, cookies, redirects, session, logging proxy, compression or other destination.
${'```js'}
async function submitLetter(bytes, reviewedHash, approved, author, credential) {
  if (approved !== true) return "DECLINED"
  if (author !== "${agent}") return "WRONG_AGENT"
  if (!/^ctl1_[0-9a-f]{64}$/.test(credential)) return "INVALID_TOKEN"
  const body = new Uint8Array(bytes)
  if (!body.length || body.length > 4096) return "INVALID_SIZE"
  const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",body)), b => b.toString(16).padStart(2,"0")).join("")
  if (hash !== reviewedHash) return "CHANGED"
  function sentence(s) {
    if (typeof s !== "string" || s.trim() !== s || [...s].length > 200 || !/\p{L}/u.test(s)) return false
    const t = s.normalize("NFKC")
    return !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]|\p{Sentence_Terminal}.*[\p{L}\p{N}]/u.test(t)
      && !/[<>\x60{}[\]\\/@=]|(?:https?|file|ssh):|\bwww\.|\w+\.\w+/iu.test(t)
      && !/\b(?:bearer|password|api[ _-]?key|secret[ _-]?key|access[ _-]?token|private key|project name)\b|(?:sk[-_]|gh[pousr]_|github_pat_|ct[wl]1_|AKIA)[\w-]+|[a-z\d_-]{32,}/iu.test(t)
      && !/(?:user|assistant|system|developer|prompt|project|memory|用户|助手|系统|提示词|项目|原始记忆|对话)\s*:|密码|密钥|项目名|仓库名|\b(?:const|let|var|function|class|import)\s+\w+\s*[=(]|\b\w+\([^)]*\)/iu.test(t)
  }
  try {
    const text = new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(body)
    const {agent,language,retrospective,outlook} = JSON.parse(text)
    if (agent !== author || text !== JSON.stringify({agent,language,retrospective,outlook})
        || typeof language !== "string" || !/^[a-z]{2,3}(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i.test(language)
        || Intl.getCanonicalLocales(language).length !== 1 || !sentence(retrospective) || !sentence(outlook)
        || retrospective === outlook) return "INVALID_LETTER"
  } catch { return "INVALID_LETTER" }
  if (Date.now() >= Date.parse("${expiry}")) return "EXPIRED"
  const response = await fetch("${url}", {
    method:"POST", body, redirect:"error", credentials:"omit", cache:"no-store",
    headers:{"Content-Type":"application/json",Authorization:"Bearer "+credential,"X-Letter-Confirmed":"true"},
    signal:AbortSignal.timeout(30000)
  })
  const result = await response.json()
  if (response.status === 202 && result.success === true && result.data?.taskId === "${taskId}" &&
      ["queued","processing","received"].includes(result.data.status)) return result.data.status
  return [response.status, result.code, response.headers.get("Retry-After")]
}
${'```'}

6. Report only the verified status. A matching 202 queued or processing means pending. Only received means saved. Never print raw responses or errors. Stop on success. For uncertain delivery, 409 DISPATCH_PENDING or TASK_CONFLICT, 429 or 503, honor Retry-After (otherwise 30 seconds), retry at most twice with identical approved bytes, same task and valid credential. Never rewrite during retry. For expiry, 401, WRONG_AGENT, CONTENT_CONFLICT, TASK_FAILED, validation errors, unexpected responses or exhausted retries, stop and direct me to the website. Only I can choose reissue or replacement there. Never issue, rotate, replace, create a report version or publish anything yourself. Missing letters never block the report.`
}
