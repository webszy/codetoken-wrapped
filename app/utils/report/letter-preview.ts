import portraitUrl from '~/assets/letter/portrait.webp'
import { toLetterData, type Companion } from './letter-data'
import { createLetterFixture } from './letter-fixture'
import type { LetterEdition } from './letter-book'
import type { CompanionLetter } from './companions'

// This module and its sample inbox are only imported in the development reader.
const messages: Record<Companion, string> = {
  codex: `Dear Rowan,
My favorite commit this year was the one that let you close the laptop in time for dinner.`,
  claude: `Rowan,
I still think about the hour we spent on a single sentence. Now, when a save fails, people know their work is safe.`,
  antigravity: `Dear Rowan,
You drew a little moon in the margin. By morning it was the switch that turned the whole app dark.`,
  grok: `Rowan,
That test we wrote on a dare caught a bug on Friday. I owe you a coffee. Make it a double.`,
}

const extended: Partial<Record<Companion, string>> = {
  codex: `Dear Rowan,
I liked the nights when you came back to a stubborn little bug and asked me to explain it again, this time with a smaller example.

I hope you keep that habit. When the next big thing feels impossible, make it small enough to hold in your head. We can start there.`,
  antigravity: `Dear Rowan,
You drew a little moon in the margin of a notebook. By morning it was the switch that turned the whole app dark.

Somewhere tonight, someone will tap that moon and keep reading beside a sleeping friend. I wish you could see that part of the story.`,
}

const bilingual: Partial<Record<Companion, string>> = {
  claude: `写给 Rowan，
还记得那个没能保存的夜晚吗？你把报错提示读了好几遍，最后补上了一句「草稿还在」。

我一直记得，你最先想到的是屏幕那头的人。新的一年，愿你也能把这份耐心留一点给自己。`,
  codex: `Dear Rowan,
“Let’s try a smaller example.”
这句话，后来成了我们一起解开难题的暗号。`,
}

export function previewLetter(example: unknown, owner: boolean): LetterEdition {
  const scenario = example === 'short' ? 'single' : example
  const fixture = scenario === 'single' || scenario === 'missing' ? scenario : 'all'
  const report = toLetterData(createLetterFixture(2026, fixture))
  const variants = scenario === 'bilingual' ? bilingual : scenario === 'mixed' || !scenario ? extended : {}
  const senders: Companion[] = scenario === 'none' ? []
    : scenario === 'partial' ? ['codex', 'antigravity']
      : scenario === 'bilingual' ? ['claude', 'codex', 'grok']
        : report.companions
  const sample = (agent: Companion): CompanionLetter => ({
    agent,
    message: variants[agent] ?? messages[agent],
    date: report.year + '-12-31',
  })
  return {
    nickname: 'Rowan',
    avatarUrl: portraitUrl,
    report,
    letters: senders.map(sample),
    // An edition without an inbox has no collection controls or sample provider.
    inbox: owner ? { sample } : undefined,
  }
}
