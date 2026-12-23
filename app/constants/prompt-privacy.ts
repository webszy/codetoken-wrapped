const uploadNotices = {
  local: [
    'Nothing. Your report JSON is generated and stored locally.',
  ],
  submission: [
    'Only aggregated usage statistics, including token usage, models, sessions, and activity statistics, are submitted as structured JSON to generate your Wrapped.',
    "You'll be able to review your statistics before submitting them.",
  ],
} as const

// Switch to submission only when uploads, Queue and a separate pre-upload confirmation are ready.
export const promptPrivacy = {
  localItems: [
    { icon: 'i-lucide-messages-square', label: 'Your conversations and prompts' },
    { icon: 'i-lucide-file-code-2', label: 'Your source code and files' },
    { icon: 'i-lucide-key-round', label: 'Your sign-in credentials and raw activity logs' },
  ],
  uploadNotice: uploadNotices.local,
}
