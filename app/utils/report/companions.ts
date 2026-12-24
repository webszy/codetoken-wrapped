import codex from '~/assets/letter/marks/codex.svg?url'
import claude from '~/assets/letter/marks/claude.svg?url'
import antigravity from '~/assets/letter/marks/antigravity.svg?url'
import grok from '~/assets/letter/marks/grok.svg?url'
import type { Companion } from './letter-data'

// Correspondence belongs to the edition, separately from the collector payload.
export interface CompanionLetter {
  agent: Companion
  message: string
  date: string
  language?: string
}

export const companionsById: Record<Companion, { name: string, logo: string, color: string }> = {
  codex: { name: 'Codex', logo: codex, color: '#70d9c6' },
  claude: { name: 'Claude', logo: claude, color: '#ff9169' },
  antigravity: { name: 'Antigravity', logo: antigravity, color: '#8bbcff' },
  grok: { name: 'Grok', logo: grok, color: '#e1ccff' },
}
