// Static Workers Assets paths. Never derive a file name from request parameters.
export const stationery = 'report/certificate/stationery.png'
export const cjkFont = 'report/og-noto-serif-sc.ttf'
export const needsCjk = (name?: string) => !!name && /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(name)
export const certificateFonts = ['display.ttf', 'regular.ttf', 'medium.ttf', 'bold.ttf', 'italic.ttf']

interface LevelSeal {
  asset: string
  size: number // includes transparent margin and contact shadow
}

export const levelSeals: Record<number, LevelSeal> = {
  1: { asset: 'report/certificate/level-01.png', size: 320 }, // Chestnut terminal
  2: { asset: 'report/certificate/level-02.png', size: 320 }, // Forest braces
  3: { asset: 'report/certificate/level-03.png', size: 320 }, // Burgundy code
  4: { asset: 'report/certificate/level-04.png', size: 320 }, // Blue CPU
  5: { asset: 'report/certificate/level-05.png', size: 320 }, // Violet network
  6: { asset: 'report/certificate/level-06.png', size: 320 }, // Black and gold crown
}
