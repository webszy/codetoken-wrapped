import { readFile, readdir } from 'node:fs/promises'

export const builtPublic = new URL('../.output/public/', import.meta.url)

export async function findPromptChunk(pins, root = builtPublic) {
  const client = new URL('_nuxt/', root)
  const files = await readdir(client, { recursive: true })
  for (const file of files.filter(name => name.endsWith('.js'))) {
    const path = '/_nuxt/' + file.replaceAll('\\', '/')
    const chunk = await readFile(new URL('.' + path, root), 'utf8')
    if (pins.every(value => chunk.includes(value))) return path
  }
  throw new Error('Built homepage is missing the Skill or collector version and SHA-256')
}
