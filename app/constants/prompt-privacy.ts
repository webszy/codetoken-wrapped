const uploadNotices = {
  local: [
    'Nothing. Your report JSON is generated and stored locally.',
  ],
  submission: [
    'The collector never uploads data. Your agent will show a summary and ask again before sending the aggregated report JSON to CodeToken Wrapped.',
    'The report includes token usage, models, sessions, activity, time zone and coverage. You can decline and keep it local.',
    'Optional letters are separate. Each agent sends its name, language and two final sentences only after you approve them. This does not give permission to share them publicly.',
  ],
} as const

export const promptPrivacy = {
  localItems: [
    { icon: 'i-lucide-messages-square', label: 'Your conversations and prompts' },
    { icon: 'i-lucide-file-code-2', label: 'Your source code and files' },
    { icon: 'i-lucide-key-round', label: 'Your sign-in credentials and raw activity logs' },
  ],
  uploadNotice: import.meta.dev ? uploadNotices.local : uploadNotices.submission,
}
