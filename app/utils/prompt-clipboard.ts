// WebKit requires write() within the original user gesture. A rejected task
// must never replace the clipboard with an empty string or a public preview.
export async function writePrompt(load: () => Promise<string | undefined>) {
  const clipboard = navigator.clipboard
  const value = load()
  if (typeof ClipboardItem !== 'undefined' && clipboard?.write) {
    const data = value.then((text) => {
      if (!text) throw new Error('NO_PROMPT')
      return new Blob([text], { type: 'text/plain' })
    })
    const write = async () => clipboard.write([new ClipboardItem({ 'text/plain': data })])
    const [prepared, written] = await Promise.allSettled([data, write()])
    return prepared.status === 'fulfilled' && written.status === 'fulfilled'
  }
  const text = await value
  if (!text) return false
  await clipboard.writeText(text)
  return true
}
