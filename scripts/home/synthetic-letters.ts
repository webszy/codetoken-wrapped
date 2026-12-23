import type { Product } from './letters/scope.ts'

// Invented generic test copy. No histories or generated user content.
export function sample(agent: Product) {
  return agent === 'codex' || agent === 'antigravity'
    ? { agent, language: 'zh-CN', retrospective: '回望2026年，很高兴能陪你探索编程的乐趣。',
        outlook: '愿你在2027年依然有勇气把小小的灵感变成作品。' }
    : { agent, language: 'en', retrospective: 'Looking back on 2026, I’m glad we could explore coding together.',
        outlook: 'May 2027 give you the time and freedom to build what you love.' }
}
