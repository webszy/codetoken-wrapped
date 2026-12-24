import { computed, shallowRef, type Ref } from 'vue'
import { isProduct, products, type Product } from '../../shared/wrapped/products.ts'
import { writePrompt } from '../utils/prompt-clipboard.ts'
import { reportYear } from '../constants/prompt.ts'

const key = (agent: Product) => `wrapped:collection:${reportYear}:${agent}`

// A copy is a hint about which instructions to offer, never proof of a file or consent.
export function useCollectionPrompt(agent: Ref<Product | undefined>, owner: Ref<string | null | undefined>) {
  const copies = shallowRef<Partial<Record<Product, number>>>({})
  const mode = computed(() => {
    if (!owner.value) return 'collect'
    return agent.value && copies.value[agent.value] ? 'upload' : 'full'
  })
  const label = computed(() => mode.value === 'upload' ? 'Copy Upload Prompt' : 'Copy Prompt')

  function restoreCollections() {
    let last: Product | undefined
    const records: Partial<Record<Product, number>> = {}
    for (const product of products) {
      try {
        const record = JSON.parse(sessionStorage.getItem(key(product)) ?? 'null')
        if (record?.agent !== product || record.year !== reportYear
          || !Number.isSafeInteger(record.copiedAt) || record.copiedAt <= 0 || record.copiedAt > Date.now()) continue
        records[product] = record.copiedAt
        if (!last || record.copiedAt > records[last]!) last = product
      }
      catch { /* A malformed entry or disabled storage must not block copying. */ }
    }
    copies.value = records
    if (last) agent.value = last
  }

  async function copyPrompt(
    localPrompt: string,
    issue: (workflow: 'upload' | 'full') => Promise<string | undefined>,
    beforeWrite: (prompt: string) => Promise<boolean>,
    signal: AbortSignal,
    forceFull = false,
  ) {
    const product = agent.value
    const account = owner.value
    if (!isProduct(product) || signal.aborted) return false
    const workflow = mode.value
    const current = () => !signal.aborted && product === agent.value && account === owner.value
    const written = await writePrompt(async () => {
      const prompt = workflow === 'collect' ? localPrompt : await issue(forceFull ? 'full' : workflow)
      if (prompt && current() && await beforeWrite(prompt) && current()) return prompt
    })
    if (!written || !current()) return false
    if (workflow === 'collect') rememberCopy(product)
    return true
  }

  function rememberCopy(product: Product) {
    const copiedAt = Date.now()
    copies.value = { ...copies.value, [product]: copiedAt }
    try {
      sessionStorage.setItem(key(product), JSON.stringify({ agent: product, year: reportYear, copiedAt }))
    }
    catch { /* In-memory hints still work across popup sign-in. */ }
  }

  return { mode, label, restoreCollections, copyPrompt }
}
