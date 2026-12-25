import { contactSection, reportRegeneration, reportSharing, reportUnsharing, legalEmail, privacyLink, reportVisibility, type LegalDocument } from './shared'

export const termsOfService: LegalDocument = {
  title: 'Terms of Service',
  path: '/terms',
  description: 'Read the Terms of Service governing your use of CodeToken Wrapped, including AI coding reports, personalized letters, data processing, and public sharing.',
  introduction: 'These Terms of Service govern your access to and use of CodeToken Wrapped, including how you create, save and use your AI coding annual reports.',
  updated: '2026-12-25',
  sections: [
    {
      id: 'introduction', title: 'Introduction',
      blocks: [
        { text: ['SUN ZHENYU operates CodeToken Wrapped at ', { label: 'wrapped.codetoken.cloud', to: '/' }, '. These Terms apply when you access the site or use its report, letter and related services. Our ', privacyLink, ' explains how we handle your information.'] },
      ],
    },
    {
      id: 'description-of-the-service', title: 'Description of the Service',
      blocks: [
        'CodeToken Wrapped helps you summarize available AI coding activity from supported tools. The site provides prompts for local statistical collection, visualizes statistics you submit as an annual report, and stores saved reports and versions for your account. A compatible coding agent can also write an optional letter, which you may review and submit with the statistics or add later.',
        'Where offered, you can download images of supported report pages. The site includes a public example. Availability of personal sharing is described in the Public Sharing section below.',
      ],
    },
    {
      id: 'eligibility', title: 'Eligibility',
      blocks: [
        'You must have the legal capacity to use the service and agree to these Terms under the law that applies to you. If that law requires a parent or guardian to consent or act on your behalf, use the service only with that involvement and as permitted by law.',
      ],
    },
    {
      id: 'accounts-and-authentication', title: 'Accounts and Authentication',
      blocks: [
        'You may need to sign in to create or manage a saved personal report. Keep access to your chosen sign-in account and active sessions secure. You are responsible for actions you authorize through your account. Please contact us if you believe someone else has accessed it without permission.',
        'Use only an account you have permission to use. Do not impersonate another person or obtain access by using another person’s credentials without authorization.',
      ],
    },
    {
      id: 'local-ai-agents-and-data-collection', title: 'Local AI Agents and Data Collection',
      blocks: [
        'You decide whether to run our prompt and Skill in a coding agent. Only process records you are entitled to access and use. If you use a work device, enterprise account or shared environment, check your organization’s rules before collecting or submitting any information. Follow the terms and policies of your agent provider.',
        'The supplied workflow asks you to review your locally calculated statistics before sending them. You can decline the upload and keep the results on your device. We do not ask for the password or a long-lived API key for your AI provider. A task prompt can contain a short-lived CodeToken Wrapped credential for that specific submission. Keep it private and give it only to the agent you trust with that task.',
      ],
    },
    {
      id: 'accuracy-of-reports', title: 'Accuracy of Reports',
      blocks: [
        'Reports use the available local records on the device where you run the workflow. Missing or cleaned-up logs, differences between devices, changes to agent formats, model accounting and cached tokens can affect the results. Third-party logging practices, time zones, how dates are assigned, parsing and deduplication can also change the totals and coverage.',
        'CodeToken Wrapped reports are provided for informational and entertainment purposes. They are not official billing statements, independently audited usage records, or verified financial documents.',
        'Use records from your provider to verify actual charges or payments. Report values should not be treated as proof of spending or as an authoritative evaluation of a developer’s productivity.',
      ],
    },
    {
      id: 'ai-generated-content', title: 'AI-Generated Content',
      blocks: [
        'Letters are written by the third-party AI agent you choose. A letter can contain errors, speculation or subjective observations. It is provided as a personal reflection and does not constitute professional advice.',
        'Review the complete letter before approving it. You can edit the draft, ask for another version or skip it. Check for inaccuracies, trade secrets, personal details and information about others that you lack permission to share. You decide which text to submit.',
      ],
    },
    {
      id: 'user-content-and-ownership', title: 'User Content and Ownership',
      blocks: [
        'You retain whatever rights you have in your data and submitted content. Creating or uploading a report does not transfer ownership of your source code, projects or original conversations to CodeToken Wrapped. Rights in AI-generated content depend on applicable law and your agreement with the provider that generated it.',
        'You grant CodeToken Wrapped permission to process, host, store, format, render and deliver the content you submit, only as needed to provide the report service you request. Where personal sharing is available and you authorize it, that permission includes displaying the specific content you choose to share. It lasts only as needed for those purposes and the retention described in our Privacy Policy. It does not authorize sale, unrelated commercial reuse, AI model training or access by other CodeToken products.',
      ],
    },
    {
      id: 'public-sharing', title: 'Public Sharing',
      blocks: [reportVisibility, reportSharing, reportRegeneration, reportUnsharing],
    },
    {
      id: 'acceptable-use', title: 'Acceptable Use',
      blocks: [
        'Use CodeToken Wrapped lawfully and respect the privacy and rights of other people. In particular, you must not do any of the following.',
        { items: [
          'Access accounts, reports or systems without authorization, evade access controls, misuse credentials or impersonate another person.',
          'Collect other users’ private information without permission or submit content or data you lack the right to use.',
          'Send malicious payloads or spam, run abusive automation, manipulate our infrastructure or disrupt the availability of the service.',
        ] },
        'You may review the public Skill and collector source and verify the statistics produced from your own authorized data.',
      ],
    },
    {
      id: 'intellectual-property', title: 'Intellectual Property',
      blocks: [
        'The CodeToken Wrapped name, logo, site design, animations and other original site material belong to their respective rights holders. Third-party names and marks belong to their respective owners. Open-source materials and dependencies remain subject to their own licenses. You retain your rights in your own content as described above.',
      ],
    },
    {
      id: 'third-party-services-and-non-affiliation', title: 'Third-Party Services and Non-Affiliation',
      blocks: [
        'CodeToken Wrapped is an independent service and is not affiliated with, endorsed by, or officially sponsored by the AI providers whose products may be referenced on this website. References to OpenAI, Anthropic, Google, xAI, GitHub and other providers identify third-party tools or services.',
        'Third-party platforms, including your selected coding agent and identity provider, have their own terms, privacy policies and availability. Your use of their services is subject to those rules.',
      ],
    },
    {
      id: 'service-availability-and-changes', title: 'Service Availability and Changes',
      blocks: [
        'We may update the service or temporarily interrupt it for maintenance, security or operational reasons. Changes to third-party tools, data formats or infrastructure may affect features, calculations or access to past reports. We do not guarantee continuous operation or uninterrupted availability. We will provide notice of material service changes when reasonably practicable or where required by law.',
      ],
    },
    {
      id: 'suspension-and-termination', title: 'Suspension and Termination',
      blocks: [
        { text: ['You may stop using CodeToken Wrapped at any time. To request deletion of your account or related data, contact ', legalEmail, '. The ', privacyLink, ' explains how we handle deletion requests, including after account access ends.'] },
        'We may restrict or suspend access to address serious abuse, unlawful use or a threat to the security or availability of the service. We will apply restrictions reasonably in light of the circumstances and follow any notice or other requirements imposed by law.',
      ],
    },
    {
      id: 'disclaimers', title: 'Disclaimers',
      blocks: [
        'To the extent permitted by applicable law, the service is provided as available. Compatibility can vary by agent, model, version and operating system. We do not promise complete historical data, accurate generated content or uninterrupted access to third-party services. Warranties, guarantees and remedies that cannot be limited by law continue to apply.',
      ],
    },
    {
      id: 'limitation-of-liability', title: 'Limitation of Liability',
      blocks: [
        'To the extent applicable law allows, we are not responsible for indirect losses that were not reasonably foreseeable from use of the service or for loss caused solely by an independent third-party service. This section does not limit liability that cannot be limited by law, and it preserves your mandatory consumer rights and remedies.',
      ],
    },
    {
      id: 'governing-law-and-disputes', title: 'Governing Law and Disputes',
      blocks: [
        { text: ['Applicable law determines your rights and where a dispute may be brought. You are welcome to contact ', legalEmail, ' first so we can try to resolve the issue directly. You may exercise any right to bring a claim, seek a remedy or contact a regulator under applicable law.'] },
      ],
    },
    {
      id: 'changes-to-these-terms', title: 'Changes to These Terms',
      blocks: [
        'We may update these Terms as the service or legal requirements change. We will post the current version here with its updated date. For material changes, we will give notice as appropriate or required by law and seek agreement where required.',
      ],
    },
    contactSection,
  ],
}
