import type { AgentId } from './schema.ts'

export const products = ['codex', 'claude', 'antigravity', 'grok'] as const
export type Product = typeof products[number]
export const productSources = {
  codex: ['codex'], claude: ['claude-code'], antigravity: ['antigravity-cli', 'antigravity-ide'], grok: ['grok-cli'],
} as const satisfies Record<Product, readonly AgentId[]>

export function isProduct(value: unknown): value is Product {
  return products.some(product => product === value)
}
