import { contactSection, reportRegeneration, reportSharing, reportUnsharing, legalEmail, reportVisibility, type LegalDocument } from './shared'

export const privacyPolicy: LegalDocument = {
  title: 'Privacy Policy',
  path: '/privacy',
  description: 'Learn how CodeToken Wrapped processes your AI coding statistics locally, protects your privacy, and gives you control over your annual reports and AI-generated letters.',
  introduction: 'This policy explains what happens on your device, what CodeToken Wrapped receives, and how we handle the information you share when creating your AI coding annual report.',
  updated: '2026-12-25',
  promises: [
    'Your usage statistics are calculated locally.',
    'Our collector does not upload raw conversations or source code.',
    'The supplied prompts ask you to review statistics and each optional letter before submitting.',
    'Your personal reports and letters are private by default.',
    'Submitting a letter to your report does not authorize public sharing.',
    'We do not sell your personal data.',
    'We do not use your reports or letters to train AI models.',
    'We use your report data only for CodeToken Wrapped.',
    'You can delete individual reports in My Wrapped or request deletion by email.',
  ],
  sections: [
    {
      id: 'who-we-are', title: 'Who We Are',
      blocks: [
        { text: ['SUN ZHENYU operates CodeToken Wrapped at ', { label: 'wrapped.codetoken.cloud', to: '/' }, '. This policy applies to the CodeToken Wrapped website and its annual report services. If you have a question about your data, contact ', legalEmail, '.'] },
      ],
    },
    {
      id: 'information-we-collect', title: 'Information We Collect',
      blocks: [
        { heading: 'Account information' },
        'When you sign in, Clerk processes your account and session information. Depending on your sign-in method and profile, this can include an email address, a display name, a profile image and the identity provider you use. We use your Clerk account identifier to associate your account with report tasks, reports and letters. Profile and sign-in information may be handled by Clerk or displayed by its account controls.',
        { heading: 'AI coding usage statistics' },
        'An approved submission contains the reporting year, available history dates, time zone and collection metadata. It can include selected and observed agent identifiers, recognized model identifiers, aggregate token counts and their available breakdowns, model request and session counts, daily and hourly activity, active days and streaks. It also includes coverage information, source types, collection and adapter versions, and warning codes that describe gaps or uncertainty in the statistics.',
        { heading: 'AI-generated letters' },
        'An approved letter submission contains an agent identifier, a language tag and two sentences. One looks back at your year and the other looks ahead. Those sentences can include reflections and personal observations, including wording you edited and chose to send.',
        { heading: 'Technical information' },
        'To deliver and protect the site, our infrastructure and sign-in providers may process IP addresses, browser or device information, request metadata, session data, and operational or security logs. Our site also uses the website analytics described below. Infrastructure logs, cookies and provider records are handled separately from the report statistics stored for your account.',
      ],
    },
    {
      id: 'local-data-processing', title: 'Local Data Processing',
      blocks: [
        'You choose a supported coding agent and copy a prompt to start the process. The supplied workflow reads the available local usage records needed to calculate aggregate statistics on your device. The official collector produces a local results file. It makes no report upload.',
        { text: ['You can inspect the ', { label: 'public Skill and its embedded collector source', to: '/skill.md', external: true }, ' before running them. The prompt asks your agent to show a summary, offer the full local results for review and wait for an explicit decision before sending your report. If you decline, the supplied workflow keeps the result local and stops before the business upload. A task created when you prepare the prompt can still exist on the site.'] },
      ],
    },
    {
      id: 'information-we-do-not-collect', title: 'Information We Do Not Collect',
      blocks: [
        'Our official statistics collector outputs aggregate measurements and reporting metadata. The statistics submission format excludes the following material.',
        { items: ['Raw conversations, original prompts and raw AI agent logs.', 'Source code, repository or project directory contents, and local file paths.', 'Passwords, API keys, private keys and third-party authentication credentials.'] },
        'You can submit an optional letter with your statistics or add it later. Its approved text may mention a project or a personal experience. The provider of the coding agent you choose may process information in its own app or session under its policies and your settings.',
      ],
    },
    {
      id: 'personalized-ai-letters', title: 'Personalized AI Letters',
      blocks: [
        'Your chosen agent may draw on context or memory it already has available to write a letter. A letter can reflect on specific projects, experiences, accomplishments, difficulties, skills and personal qualities. It can also contain the agent’s opinions and wishes for the year ahead. Our letter prompt asks the agent to work from context it already has and avoid searching your history, memory or project files for additional material.',
        'The supplied prompt lets you review both sentences, edit them, ask the agent to regenerate them or skip the letter. You can approve your statistics and the exact final text together, approve only the statistics, or review a letter separately later. Only the agent identifier, language and the two chosen sentences are sent in the letter. Please check them for trade secrets, personal details and information about other people that you lack permission to send.',
        'A submitted letter starts private in your report. Your upload approval applies to that letter and gives us permission to store it with the report. Public sharing requires separate approval for each letter, including a replacement or a newly generated letter. The agent provider controls its own context, memory, cloud processing, telemetry and retention.',
      ],
    },
    {
      id: 'how-we-use-your-information', title: 'How We Use Your Information',
      blocks: [
        'We use your information to create and display your annual report, store and retrieve reports and letters, maintain report versions, and respond to support and privacy requests. If you turn on sharing, we use report content to deliver the public view you authorize. We also use information to operate the site, prevent fraud and abuse, troubleshoot technical problems, understand site usage and comply with legal obligations.',
        'We do not sell personal data, provide personal report contents to advertisers, or use reports or letters to train AI models. Other CodeToken products are not permitted to access or reuse your personal annual report data.',
        'Where applicable law requires us to identify a legal basis, we use account and report data as needed to provide the services you request. We may rely on legitimate interests to maintain security, prevent abuse and resolve technical issues where those interests are permitted and are not overridden by your rights. We process information as required to comply with applicable law. We will ask for consent before a use that legally requires it.',
      ],
    },
    {
      id: 'aggregated-and-anonymous-statistics', title: 'Aggregated and Anonymous Statistics',
      blocks: [
        'We do not currently use personal reports to publish a global AI coding industry report, public rankings, percentile comparisons or head-to-head comparisons with friends.',
        'If we introduce industry insights based on anonymized report statistics, or offer optional comparisons or rankings, we will explain the new use before it begins and obtain separate permission where required. Public rankings would require you to opt in. Submitting a report today does not authorize future uses. We will not include personal letter text in industry statistics.',
      ],
    },
    {
      id: 'public-sharing-and-report-visibility', title: 'Public Sharing and Report Visibility',
      blocks: [
        reportVisibility,
        'Where your account supports separate reports for different agents, the service treats each as a distinct report with its own content and version history. When a new version for the same agent and year becomes ready, it can replace the current version while keeping earlier versions in your account.',
        reportSharing, reportRegeneration, reportUnsharing,
      ],
    },
    {
      id: 'cookies-and-analytics', title: 'Cookies and Analytics',
      blocks: [
        { heading: 'Public report interactions' },
        'When you open a public report, we use your signed-in account or a random first-party cookie (__Host-wrapped-visitor, valid for one year) to remember likes and count at most one view per UTC day. We store a separate identifier hash for each report. We periodically remove old daily records and keep totals and active likes until the report is deleted. Stopping sharing preserves these counts. Visitors can see counts and their own like status.',
        { heading: 'Essential cookies' },
        'The website and Clerk use essential cookies or equivalent session technologies for authentication, session management, security and basic site functions.',
        { heading: 'Website analytics' },
        'The site loads Google Analytics 4 to measure page visits and understand how users reach and use the site. Analytics cookies are separate from the essential cookies used to run the service. Analytics may process general location, browser and device information. The site sends page titles and URL paths and strips query strings and fragments from the page and referrer URLs it sends explicitly. That filtering leaves the path itself, which can contain identifiers. Advertising personalization and Google signals are disabled in the site’s configuration.',
        'We do not deliberately send report contents, token counts, letter text, email addresses, account identifiers, submission credentials or original prompts to Analytics. Before enabling dedicated events for report generation, sharing or downloads, we would limit them to general interaction data and exclude report identifiers and private report URLs. The site does not currently provide a cookie settings panel.',
      ],
    },
    {
      id: 'third-party-services', title: 'Third-Party Services',
      blocks: [
        { text: [{ label: 'Clerk', to: 'https://clerk.com/legal/privacy' }, ' provides sign-in, session and account management. The service may also interact with the identity provider you choose to use for sign-in.'] },
        { text: [{ label: 'Cloudflare', to: 'https://www.cloudflare.com/privacypolicy/' }, ' hosts the site and provides its network, security, queues and report storage.'] },
        { text: [{ label: 'Google Analytics', to: 'https://policies.google.com/privacy' }, ' provides website analytics as described in the Cookies and Analytics section.'] },
        { text: ['The AI agent you select is a separate service that you direct. It runs the workflow and can generate a letter under its own account terms and privacy settings. See the policies for ', { label: 'OpenAI', to: 'https://openai.com/policies/privacy-policy/' }, ', ', { label: 'Anthropic', to: 'https://www.anthropic.com/legal/privacy' }, ', ', { label: 'Google Antigravity', to: 'https://antigravity.google/privacy/' }, ' and ', { label: 'Grok', to: 'https://spacexsi.com/legal/privacy-policy' }, ', as applicable. If you sign in with GitHub, see the ', { label: 'GitHub Privacy Statement', to: 'https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement' }, '.'] },
      ],
    },
    {
      id: 'data-retention', title: 'Data Retention',
      blocks: [
        'Annual reports have no default expiration date. We keep reports, their saved versions and associated letters while your account is active and the information is needed to provide the report service. We use the account identifier while needed to maintain access, handle requests and meet legal or security obligations. Clerk handles its account and session records under its own retention practices.',
        'Submission credentials expire after a short period. Expiry prevents use of the credential. Task metadata and credential verification records may remain to support submission processing, recovery and security.',
        'Operational and security records are handled separately from saved reports. We retain such records as needed for operations, security, dispute handling or legal obligations. Copies can remain in backups or provider systems until applicable retention and deletion processes complete.',
      ],
    },
    {
      id: 'data-deletion', title: 'Data Deletion',
      blocks: [
        'To delete one annual report, open My Wrapped (My 2026), select the report, choose Delete and confirm by choosing Delete Report. Once deletion starts, the report becomes unavailable. We remove its versions and saved AI letters from active application storage in batches. Your other reports and account remain available.',
        { text: ['To delete all your reports, delete them individually or email ', legalEmail, '. To request deletion of your account and its associated data, including all reports, email the same address. You can also contact us about a specific report, its history or letters. We may verify your identity before acting. Please do not send passwords or submission credentials.'] },
        'We cannot delete images or other files you have downloaded to your device. Infrastructure backups and third-party systems may retain copies until their applicable retention and deletion processes finish. We may keep information where law requires or permits it for a specific purpose.',
      ],
    },
    {
      id: 'data-security', title: 'Data Security',
      blocks: [
        'We use HTTPS, account authentication and owner-bound access checks for personal report data. A short-lived report credential covers the report and any letter you approve with it. Adding a letter later uses a separate short-lived credential. We validate submissions against defined formats and limits and collect aggregated usage in place of raw local records.',
        'Keep your sign-in information and task prompts private. Give a task prompt only to the agent you trust to run it. Internet transmission and storage carry risks even when safeguards are in place.',
      ],
    },
    {
      id: 'international-data-transfers', title: 'International Data Transfers',
      blocks: [
        'We rely on third-party cloud infrastructure and authentication services. Depending on where you live and how those services operate, information may be processed or accessed outside your country or region. Where applicable law requires safeguards for an international transfer, those requirements apply to the transfer.',
      ],
    },
    {
      id: 'your-privacy-rights', title: 'Your Privacy Rights',
      blocks: [
        'Depending on where you live and the law that applies, you may have the right to access or correct your personal data, request deletion or restriction, receive a portable copy, object to certain processing, or withdraw consent for processing that relies on it. You may also have the right to lodge a complaint with your privacy regulator.',
        { text: ['To exercise a right, email ', legalEmail, '. We may ask for information reasonably needed to identify your account and confirm the request. Withdrawal of consent does not affect processing that was lawful before withdrawal.'] },
      ],
    },
    {
      id: 'childrens-privacy', title: 'Children’s Privacy',
      blocks: [
        { text: ['CodeToken Wrapped is designed for developers and users of AI coding tools and is not directed to children. If you are a parent or guardian and believe a child provided personal information through the service, contact ', legalEmail, ' so we can review and address it under applicable law.'] },
      ],
    },
    {
      id: 'changes-to-this-policy', title: 'Changes to This Policy',
      blocks: [
        'We may update this policy as our services or legal obligations change. We will post the updated policy with a new date. For material changes we will provide notice as appropriate or required by law, and obtain fresh consent where required.',
      ],
    },
    contactSection,
  ],
}
