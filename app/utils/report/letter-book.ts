import type { Ref } from 'vue'
import type { ReportKey } from '~/composables/useEnvelopeTask'
import paperUrl from '~/assets/letter/observatory.webp'
import { annualPrint } from './annual-print'
import { letterhead } from './companion-print'
import { companionsById, type CompanionLetter } from './companions'
import { endingPrint } from './ending-print'
import { formatLetterTokens } from './format-number'
import { habitsPrint } from './habits-print'
import { type createInk, measureLines, type InkAuthor } from './ink'
import type { Companion, LetterData } from './letter-data'
import { annualPng, pagePng, savePng, type ExportJob, type PrintPage } from './letter-export'
import { planLetters, planReceivedLetters } from './letter-plan'
import { engrave } from './stationery'

export interface LetterEdition {
  report: LetterData
  nickname: string
  avatarUrl: string
  letters: CompanionLetter[]
  owner?: { key: ReportKey, visible: Readonly<Ref<boolean>>, readOnly?: Readonly<Ref<boolean>>, recheck: (status?: number) => void }
  inbox?: { sample: (id: Companion) => CompanionLetter }
}

async function loadImage(url: string) {
  const image = new Image()
  image.crossOrigin = 'anonymous'
  image.referrerPolicy = 'no-referrer'
  image.src = url
  await image.decode()
  return image
}

// Never draw a tainted image on either the live canvas or its PNG copy.
async function loadPortrait(url: string) {
  if (!url) return null
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      loadImage(url),
      new Promise<null>((resolve) => { timeout = setTimeout(() => resolve(null), 4000) }),
    ])
  }
  catch {
    return null
  }
  finally {
    clearTimeout(timeout)
  }
}

async function loadAuthors(ids: Companion[]) {
  const authors = new Map<Companion, InkAuthor>()
  await Promise.all(ids.map(async (id) => {
    const { name, color, logo } = companionsById[id]
    authors.set(id, { name, color, mark: await loadImage(logo) })
  }))
  return authors
}

export async function prepareBook(edition: LetterEdition, width: number) {
  const { report, nickname, avatarUrl } = edition
  const [paper, portrait, authors] = await Promise.all([
    loadImage(paperUrl), loadPortrait(avatarUrl), loadAuthors(report.companions),
    document.fonts.load('44px InkLatin'),
    document.fonts.load('54px ReportSerif'),
    document.fonts.load('50px ReportItalic'),
  ])

  // Reflow is synchronous. Never reload artwork or fonts when adding a letter.
  function layout(letters: CompanionLetter[], available: number) {
    const plan = report.personal ? planReceivedLetters : planLetters
    const pages = plan(letters.map(letter => ({
      ...letter, message: formatLetterTokens(letter.message),
    })), measureLines, available)
    const writers = pages.filter(leaf => leaf.index === 0).map(leaf => authors.get(leaf.letter.agent)!)
    const titles = [
      'Your ' + report.year, 'Your Coding Habits',
      ...pages.map(({ letter, count, index }) => {
        const name = authors.get(letter.agent)!.name
        return 'A Letter from ' + name + (count === 1 ? '' : ' · ' + (index + 1) + ' / ' + count)
      }),
      'That was my ' + report.year + '. What about yours?',
    ]

    // Personal folios count actual sheets. The closing illustration is a navigation stop.
    const sheets = report.personal ? titles.length - 1 : titles.length

    function paint(page: number, paperLayer: HTMLCanvasElement, inkLayer: HTMLCanvasElement, ink: ReturnType<typeof createInk>) {
      const ctx = paperLayer.getContext('2d')!
      ctx.setTransform(paperLayer.width / 800, 0, 0, paperLayer.height / 1000, 0, 0)
      ctx.imageSmoothingQuality = 'high'
      const stationery = engrave(ctx)
      stationery.frame(paper, page, report.personal)
      const inkContext = inkLayer.getContext('2d')!
      inkContext.setTransform(inkLayer.width / 800, 0, 0, inkLayer.height / 1000, 0, 0)
      inkContext.imageSmoothingQuality = 'high'
      inkContext.clearRect(0, 0, 800, 1000)
      if (page === 1) annualPrint(engrave(inkContext), report, nickname, portrait, available)
      else if (page === 2) habitsPrint(engrave(inkContext), report)
      else if (page === titles.length) endingPrint(stationery, report.year, writers)
      else {
        const leaf = pages[page - 3]!
        const writer = authors.get(leaf.letter.agent)!
        letterhead(stationery, leaf, writer)
        return ink.setup(leaf.lines, leaf.size, leaf.mode, writer)
      }
      return 0
    }

    const printPage: PrintPage = (page, sheet, writing, ink) => {
      const duration = paint(page, sheet, writing, ink)
      // A continuation has a static ink layer even when its duration is zero.
      if (pages[page - 3]) ink.render(duration)
    }

    const suffix = report.personal ? '' : '-Preview'
    async function download(page: number) {
      const blob = await pagePng(printPage, page)
      savePng(blob, `CodeToken-${report.year}${suffix}-${String(page).padStart(2, '0')}.png`)
    }

    async function downloadAnnual(job: ExportJob) {
      const blob = await annualPng(printPage, sheets, job)
      job.signal.throwIfAborted()
      savePng(blob, `CodeToken-Wrapped-${report.year}${suffix}.png`)
    }

    return { personal: report.personal, letters, titles, sheets, pages, paint, download, downloadAnnual, layout }
  }

  return layout(edition.letters.filter(letter => letter.message.trim() && authors.has(letter.agent)), width)
}
