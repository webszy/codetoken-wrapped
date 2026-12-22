export const codeTokenUrl = 'https://codetoken.cloud'
export const creatorXUsername = 'WalterAIBuilder'

interface CreatorProject {
  id: string
  name: string
  description: string
  logo: string
  url: string
  enabled: boolean
}

// Cards follow the order of this list. Keep unpublished projects disabled.
export const creatorProjects: readonly CreatorProject[] = [
  {
    id: 'webify',
    name: 'Webify.tools',
    description: 'Edit images, PDFs and videos in your browser without uploads.',
    logo: '/creator-projects/webify.webp',
    url: 'https://webify.tools/',
    enabled: true,
  },
  {
    id: 'deepusername',
    name: 'DeepUsername',
    description: 'Find public profiles and web mentions by username.',
    logo: '/creator-projects/deepusername.svg',
    url: 'https://deepusername.ai/',
    enabled: true,
  },
]
