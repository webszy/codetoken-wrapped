export interface LegalLink {
  label: string
  to: string
  external?: boolean
}

type LegalBlock = string | { heading: string } | { items: string[] } | { text: (string | LegalLink)[] }

export interface LegalSection {
  id: string
  title: string
  blocks: LegalBlock[]
}

export interface LegalDocument {
  title: string
  path: '/privacy' | '/terms'
  description: string
  introduction: string
  updated: string
  sections: LegalSection[]
  promises?: string[]
}

export const legalOrigin = 'https://wrapped.codetoken.cloud'
export const legalEmail = { label: 'cycceme@gmail.com', to: 'mailto:cycceme@gmail.com' }
export const privacyLink = { label: 'Privacy Policy', to: '/privacy' }
export const termsLink = { label: 'Terms of Service', to: '/terms' }

export const contactSection: LegalSection = {
  id: 'contact-us',
  title: 'Contact Us',
  blocks: [
    'CodeToken Wrapped is operated by SUN ZHENYU.',
    { text: ['Email ', legalEmail] },
    { text: ['Website ', { label: legalOrigin, to: '/' }] },
  ],
}

export const reportVisibility = 'Personal reports and AI letters start private. In My 2026, choose Share for a ready report to make its statistics public and copy the link. Each agent has a separate link.'
export const reportSharing = 'Anyone with the link can view, download and forward the shared content. Uploading a letter only saves it to your private report. To share a letter, choose Review AI letters, check its text and select Publish this letter. You can make that letter private again while keeping the statistics public.'
export const reportRegeneration = 'The link shows the latest successful report for that agent and year. While a new report is pending or if it fails, the previous report stays visible. Earlier versions remain private once replaced. New or edited letters need their own approval.'
export const reportUnsharing = 'Stop Sharing disables the link and withdraws approval for the current letters. Your private report stays available. Sharing again restores the same link with statistics only. Deleting the report permanently retires its link. People may keep copies, downloads and screenshots they already have.'
