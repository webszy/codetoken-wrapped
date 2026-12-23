import { z } from 'zod'
import { products } from './scope.ts'

export const letterByteLimit = 4096

// Conservative checks for common accidental disclosures. Prose still needs human review.
function sentence(value: string) {
  if (value !== value.trim() || [...value].length > 200 || !/\p{L}/u.test(value)) return false
  const text = value.normalize('NFKC')
  if (/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]/u.test(text)) return false
  if (/\p{Sentence_Terminal}.*[\p{L}\p{N}]/u.test(text)) return false
  if (/[<>\x60{}[\]\\/@=]|(?:https?|file|ssh):|\bwww\.|\w+\.\w+/iu.test(text)) return false
  if (/\b(?:bearer|password|api[ _-]?key|secret[ _-]?key|access[ _-]?token|private key|project name)\b|(?:sk[-_]|gh[pousr]_|github_pat_|ct[wl]1_|AKIA)[\w-]+|[a-z\d_-]{32,}/iu.test(text)) return false
  if (/(?:user|assistant|system|developer|prompt|project|memory|用户|助手|系统|提示词|项目|原始记忆|对话)\s*:|密码|密钥|项目名|仓库名|\b(?:const|let|var|function|class|import)\s+\w+\s*[=(]|\b\w+\([^)]*\)/iu.test(text)) return false
  return true
}

const language = z.string().max(35).regex(/^[a-z]{2,3}(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i)
  .refine((tag) => {
    try { return Intl.getCanonicalLocales(tag).length === 1 }
    catch { return false }
  })

export const letterBody = z.strictObject({
  agent: z.enum(products),
  language,
  retrospective: z.string().refine(sentence),
  outlook: z.string().refine(sentence),
}).refine(value => value.retrospective !== value.outlook)

export function parseLetter(value: unknown) {
  if (!value || typeof value !== 'object' || Object.hasOwn(value, '__proto__')) return null
  return letterBody.safeParse(value).data ?? null
}
