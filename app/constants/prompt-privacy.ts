const uploadNotices = {
  local: [
    'Collect Only saves a private JSON file on your device. CodeToken receives no report submission.',
  ],
  submission: [
    'CodeToken receives only your aggregated coding statistics and the AI letter you explicitly approve, if you choose to submit one.',
    'The collector never uploads data. Your agent will show a summary and ask again before sending the aggregated report JSON to CodeToken Wrapped.',
    'The report includes token usage, models, sessions, activity, time zone and coverage. You can decline and keep it local.',
    'Review the summary and both letter sentences together. You can edit, regenerate or skip the letter. Only the approved agent name, language and two sentences accompany the stats. This does not give permission to share them publicly.',
  ],
} as const

const agentProcessing = 'Your coding agent’s session, telemetry and cloud processing depend on its provider and your settings.'

export const promptPrivacy = {
  localItems: [
    { icon: 'i-lucide-messages-square', label: 'Your conversations and prompts' },
    { icon: 'i-lucide-file-code-2', label: 'Your source code and files' },
    { icon: 'i-lucide-key-round', label: 'Your sign-in credentials and raw activity logs' },
  ],
  consentItems: (workflow: 'collect' | 'upload' | 'full') => [
    {
      icon: 'i-lucide-laptop',
      title: 'Processed locally',
      description: workflow === 'upload'
        ? 'Your agent checks the saved JSON without reading your coding history again.'
        : 'Your coding history is analyzed on your device.',
    },
    {
      icon: 'i-lucide-lock',
      title: 'Private by default',
      description: "Raw conversations, source files and credentials aren't submitted to CodeToken.",
    },
    {
      icon: 'i-lucide-chart-column',
      title: "You're in control",
      description: workflow === 'collect'
        ? 'No report data is submitted to CodeToken.'
        : 'Review your stats and two-sentence AI letter together. Edit or regenerate the letter, upload both, send stats only, or keep everything local.',
    },
  ],
  localNotice: [...uploadNotices.local, agentProcessing],
  uploadNotice: import.meta.dev ? [...uploadNotices.local, agentProcessing] : [...uploadNotices.submission, agentProcessing],
}
