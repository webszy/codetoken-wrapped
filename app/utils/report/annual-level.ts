// Inclusive lower bounds, ordered from Lv.1 to Lv.6.
const levels = [
  {
    minimum: 0, title: 'Zen Coder',
    comment: 'You still touch grass. Respect. Suspicious, but respect.',
  },
  {
    minimum: 100_000_000, title: 'AI Explorer',
    comment: 'Just trying AI out, you said. We\'ve all heard that one.',
  },
  {
    minimum: 1_000_000_000, title: 'AI Geek',
    comment: 'You said "one more prompt." A billion tokens ago.',
  },
  {
    minimum: 5_000_000_000, title: 'Token Wizard',
    comment: 'Your AI assistant is starting to ask for vacation days.',
  },
  {
    minimum: 20_000_000_000, title: 'Token Devourer',
    comment: 'Somewhere, a GPU flinches every time you open your terminal.',
  },
  {
    minimum: 100_000_000_000, title: 'Token Black Hole',
    comment: 'You don\'t use the cloud. You keep the cloud in business.',
  },
] as const

export interface AnnualLevel {
  level: number
  title: string
  comment: string
}

export function resolveAnnualLevel(observedTokens: number | null | undefined): AnnualLevel | null {
  if (observedTokens == null || !Number.isSafeInteger(observedTokens) || observedTokens < 0) return null
  const index = levels.findLastIndex(({ minimum }) => observedTokens >= minimum)
  const { title, comment } = levels[index]!
  return { level: index + 1, title, comment }
}

export function annualLevelLabel({ level, title }: AnnualLevel) {
  return `Lv.${level} · ${title}`
}
