import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agentRainMultipliers, agentRainProfiles, creatorRainTerms, rainContent, type RainAgent } from '../constants/rain-content.ts'
import { buildRainPools, createRainSampler } from './rain-sampler.ts'

const agents = Object.keys(agentRainProfiles) as (keyof typeof agentRainProfiles)[]
const creatorTerms = ['codetoken.cloud', 'webify.tools', 'deepusername.ai', '@WalterAIBuilder']
const defaultWords = Object.values(rainContent).flatMap(group =>
  'groups' in group ? group.groups.flatMap(part => part.items) : group.items,
)

test('profiles preserve default pools, use whole terms and never multiply matching rules together', () => {
  const base = buildRainPools('all')
  assert.deepEqual(base.map(p => p.weight), [45, 15, 10, 7.5, 2.5, 8, 5, 2.4, 1.6, 3])
  assert.deepEqual(base.flatMap(p => p.entries.map(item => item.text)), defaultWords)
  assert.ok(base.every(p => p.entries.every(item => item.weight === 1)))
  for (const agent of agents) {
    const pools = buildRainPools(agent)
    const items = pools.flatMap(p => p.entries)
    const terms = new Map(items.map(item => [item.text, item.weight]))
    assert.deepEqual(pools.map(p => p.weight), base.map(p => p.weight))
    for (const [i, group] of base.entries()) {
      for (const { text } of group.entries) assert.ok(terms.has(text))
      if (['basic', 'chineseModels'].includes(group.entries[0]!.category)) assert.deepEqual(pools[i], group)
    }
    const profile = agentRainProfiles[agent]
    const expected = new Map(defaultWords.map(text => [text.toLowerCase(), 1]))
    for (const rule of Object.keys(profile) as (keyof typeof profile)[]) {
      for (const text of profile[rule]) {
        const key = text.toLowerCase()
        expected.set(key, Math.max(expected.get(key) ?? 1, agentRainMultipliers[rule]))
      }
    }
    assert.deepEqual(new Map(items.map(item => [item.text.toLowerCase(), item.weight])), expected, agent)
    if (agent === 'claude') {
      assert.equal(items.filter(i => i.text.toLowerCase() === 'claude').length, 1)
      assert.equal(terms.get('Claude'), 5)
      assert.equal(terms.get('Claude Sonnet'), 4)
      assert.equal(terms.get('Dario Amodei'), 3)
      assert.equal(terms.get('Context'), 2)
      assert.equal(terms.get('context.length'), 1)
    }
  }
  assert.deepEqual(buildRainPools('all'), base)
})

test('creator odds use the global distinct word count, independent of category and agent', () => {
  assert.deepEqual(creatorRainTerms.opening, ['codetoken.cloud', '@WalterAIBuilder'])
  assert.deepEqual(new Set(creatorRainTerms.items), new Set(creatorTerms))
  for (const agent of ['all' as const, ...agents]) {
    const ordinary = new Set(buildRainPools(agent).flatMap(p => p.entries.map(item => item.text)))
    for (const limit of [8, Infinity]) {
      const count = [...ordinary].filter(word => word.length <= limit).length
      const probability = 1.3 / (count + 4 * 1.3)
      for (const [index, word] of creatorRainTerms.items.entries()) {
        assert.ok(!ordinary.has(word))
        for (const edge of [0.0001, 0.9999]) {
          const sampler = createRainSampler(() => (index + edge) * probability)
          const widths = new Map([...sampler.words].map(text => [text, text.length]))
          assert.equal(sampler.sample(agent, limit, widths, () => false, 16)?.text, word)
        }
      }
      const sampler = createRainSampler(() => 4 * probability + 0.000001)
      const widths = new Map([...sampler.words].map(text => [text, text.length]))
      assert.notEqual(sampler.sample(agent, limit, widths, () => false, 16)?.category, 'creator')
    }
  }
})

test('opening words enter recent history without consuming a random draw', () => {
  const sampler = createRainSampler(() => 0)
  const widths = new Map([...sampler.words].map(text => [text, text.length]))
  for (const word of creatorRainTerms.opening) sampler.remember(word)
  for (let i = 0; i < 7; i++) {
    const item = sampler.sample('all', Infinity, widths, () => false)!
    assert.ok(!creatorRainTerms.opening.includes(item.text))
  }
  assert.equal(sampler.sample('all', Infinity, widths, () => false)?.text, 'codetoken.cloud')
})

test('switching back to All immediately excludes every profile-only term from new draws', () => {
  const sampler = createRainSampler(() => 0)
  const widths = new Map([...sampler.words].map(text => [text, text.length]))
  const defaults = new Set([...defaultWords, ...creatorTerms].map(text => text.toLowerCase()))
  const hideDefaults = (text: string) => defaults.has(text.toLowerCase())
  for (const agent of agents) {
    // Check All before drawing any extras, so recent-word exclusions cannot mask a leak.
    assert.ok(sampler.sample(agent, Infinity, widths, () => false))
    assert.equal(sampler.sample('all', Infinity, widths, hideDefaults), undefined)
    const extras = new Set(Object.values(agentRainProfiles[agent]).flat().filter(text => !hideDefaults(text)))
    for (const text of extras) {
      const draw = sampler.sample(agent, Infinity, widths, word => word !== text)
      assert.equal(draw?.text, text)
    }
    assert.equal(sampler.sample('all', Infinity, widths, hideDefaults), undefined)
  }
})

test('switching preserves visibility, width and recent-word exclusions', () => {
  const sampler = createRainSampler()
  const widths = new Map([...sampler.words].map(text => [text, text.length]))
  const recent: string[] = []
  for (let i = 0; i < 500; i++) {
    const agent = agents[i % (agents.length + 1)] ?? 'all'
    const item = sampler.sample(agent, 3, widths, text => text === 'GPT')!
    assert.ok(item.text.length <= 3 && item.text !== 'GPT' && !recent.includes(item.text))
    recent.push(item.text)
    if (recent.length > 8) recent.shift()
  }
  assert.equal(sampler.sample('all', 1, widths, () => false), undefined)
})

test('100,000 samples per profile preserve category odds and boost each core term', (t) => {
  let seed = 2026
  const sampler = createRainSampler(() => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2 ** 32
  })
  const widths = new Map([...sampler.words].map(text => [text, text.length]))
  const core = agents.flatMap(agent => agentRainProfiles[agent].core)
  const notVisible = () => false
  function simulate(agent: RainAgent) {
    const categories: Record<string, number> = {}
    const counts = new Map<string, number>()
    for (let i = 0; i < 100_000; i++) {
      const { category, text } = sampler.sample(agent, Infinity, widths, notVisible)!
      categories[category] = (categories[category] ?? 0) + 1
      counts.set(text, (counts.get(text) ?? 0) + 1)
    }
    const ordinaryDraws = 100_000 - categories.creator!
    const ordinaryCount = new Set(buildRainPools(agent).flatMap(p => p.entries.map(item => item.text))).size
    const ratio = categories.creator! / creatorTerms.length / (ordinaryDraws / ordinaryCount)
    assert.ok(Math.abs(ratio - 1.3) < 0.1, agent + ' creator ratio ' + ratio)
    for (const [key, group] of Object.entries(rainContent)) {
      assert.ok(Math.abs(categories[key]! * 100 / ordinaryDraws - group.weight) < 0.7, agent + ' ' + key)
    }
    const hits = Object.fromEntries(core.map(text => [text, counts.get(text) ?? 0]))
    t.diagnostic(JSON.stringify({ agent, categories, hits, ratio }))
    return hits
  }
  const baseline = simulate('all')
  for (const agent of agents) {
    const hits = simulate(agent)
    for (const text of agentRainProfiles[agent].core) assert.ok(hits[text]! > baseline[text]!, text)
  }
  const restored = simulate('all')
  assert.equal(restored.Google, 0)
  for (const text of core) assert.ok(Math.abs(restored[text]! - baseline[text]!) < 100, text)
})
