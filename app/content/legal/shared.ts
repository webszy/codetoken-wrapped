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

export const reportVisibility = 'Personal reports and their letters start private. The service offers a public example and lets you download available report pages for your own use. Public links for personal reports and controls for publishing individual letters are not currently available.'
export const futureSharing = 'If personal sharing becomes available, it will require you to turn it on for each report. Anyone with an enabled link could view and forward the shared content. Choosing to submit a letter to your private report gives us permission to store it there. Making a letter public would require a separate choice for that specific letter.'
export const futureRegeneration = 'Under those sharing rules, a regenerated report would keep its existing link and update the shared statistics to the latest version. Past versions and new letters would remain private. A new letter would need its own publication approval, even if an earlier letter was public.'
export const futureUnsharing = 'Turning off sharing would stop access through the link and retain both the private report and its link for possible reuse. Other people may retain copies, downloads, screenshots or cached content from when it was public.'
