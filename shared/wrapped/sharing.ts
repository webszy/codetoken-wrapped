export const officialShareId = 'WalterAIBuilder'

export interface Engagement {
  views: number
  likes: number
  liked: boolean
}

export const sharePattern = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
const uuid = new RegExp('^' + sharePattern + '$')

export function isShareId(value: unknown): value is string {
  return typeof value === 'string' && uuid.test(value)
}

export function shareLink(shareId: string) {
  const path = '/report/' + shareId
  return { shareId, path, shareUrl: 'https://wrapped.codetoken.cloud' + path }
}
