import {
  agentRainMultipliers, agentRainProfiles, creatorRainTerms, newRainTermPools, rainAgents, rainContent,
  type RainAgent,
} from '~/constants/rain-content'

type Rule = keyof typeof newRainTermPools
type RainItem = { text: string, weight: number, category: string }

// Keep both the category odds and the language/company splits independent of item weights.
const basePools = Object.entries(rainContent).flatMap(([category, group]) => {
  const parts = 'groups' in group ? group.groups : [{ weight: 100, items: group.items }]
  return parts.map(part => ({
    category,
    id: 'id' in part ? part.id : category,
    weight: group.weight * part.weight / 100,
    items: part.items,
  }))
})
const baseTerms = new Set(basePools.flatMap(pool => pool.items.map(text => text.toLowerCase())))

export function buildRainPools(agent: RainAgent) {
  const rules = new Map<string, { text: string, weight: number, pool: string }>()
  if (agent !== 'all') {
    const profile = agentRainProfiles[agent]
    for (const rule of Object.keys(profile) as Rule[]) {
      const weight = agentRainMultipliers[rule]
      for (const text of profile[rule]) {
        // Exact whole terms, retaining the catalog spelling (e.g. Claude and claude).
        const key = text.toLowerCase()
        if (weight > (rules.get(key)?.weight ?? 0)) {
          rules.set(key, { text, weight, pool: newRainTermPools[rule] })
        }
      }
    }
  }

  return basePools.map(({ id, category, weight, items }) => {
    const entries = items.map((text) => {
      const rule = category === 'basic' ? undefined : rules.get(text.toLowerCase())
      return { text, category, weight: rule?.weight ?? agentRainMultipliers.default }
    })
    for (const [key, rule] of rules) {
      if (rule.pool === id && !baseTerms.has(key)) {
        entries.push({ text: rule.text, category, weight: rule.weight })
      }
    }
    return { weight, entries, candidates: [] as RainItem[], candidateWeight: 0 }
  })
}

export function createRainSampler(random = Math.random) {
  const byAgent = new Map<RainAgent, ReturnType<typeof buildRainPools>>()
  const words = new Set(creatorRainTerms.items)
  const creatorItems = creatorRainTerms.items.map(text => ({ text, category: 'creator', weight: creatorRainTerms.weight }))
  const creators: RainItem[] = []
  const ordinary = new Set<string>()
  const recentLimit = 8
  const recentWords: string[] = []
  for (const agent of rainAgents) {
    const pools = buildRainPools(agent)
    byAgent.set(agent, pools)
    for (const pool of pools) {
      for (const entry of pool.entries) words.add(entry.text)
    }
  }

  function remember(text: string) {
    recentWords.push(text)
    if (recentWords.length > recentLimit) recentWords.shift()
  }

  function sample(agent: RainAgent, maxWidth: number, widths: ReadonlyMap<string, number>, isVisible: (text: string) => boolean, creatorWidth = maxWidth) {
    const pools = byAgent.get(agent) ?? byAgent.get('all')!
    ordinary.clear()
    let total = 0
    for (const pool of pools) {
      pool.candidates.length = 0
      pool.candidateWeight = 0
      for (const item of pool.entries) {
        if (widths.get(item.text)! > maxWidth) continue
        ordinary.add(item.text)
        if (!recentWords.includes(item.text) && !isVisible(item.text)) {
          pool.candidates.push(item)
          pool.candidateWeight += item.weight
        }
      }
      if (pool.candidates.length) total += pool.weight
    }

    // Reserve a global probability for each creator before rolling the ordinary categories.
    creators.length = 0
    let creatorCount = 0
    for (const item of creatorItems) {
      if (widths.get(item.text)! > creatorWidth) continue
      creatorCount++
      if (!recentWords.includes(item.text) && !isVisible(item.text)) creators.push(item)
    }
    if (creators.length) {
      // Target p = w / (N + K*w). Each hit blocks the next L draws, so an
      // available term needs probability p / (1 - L*p) to sustain p over time.
      const { weight } = creatorRainTerms
      const target = weight / (ordinary.size + creatorCount * weight)
      const available = 1 - recentWords.length * target
      const chance = total && available > 0 ? Math.min(1, creators.length * target / available) : 1
      const draw = random()
      if (draw < chance) {
        const item = creators[Math.floor(draw / chance * creators.length)]!
        remember(item.text)
        return item
      }
    }

    let roll = random() * total
    for (const pool of pools) {
      if (!pool.candidates.length) continue
      roll -= pool.weight
      if (roll >= 0) continue
      let itemRoll = random() * pool.candidateWeight
      for (const item of pool.candidates) {
        itemRoll -= item.weight
        if (itemRoll >= 0) continue
        remember(item.text)
        return item
      }
    }
  }

  return { words, sample, remember }
}
