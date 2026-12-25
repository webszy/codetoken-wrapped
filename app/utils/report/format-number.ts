const compact = new Intl.NumberFormat('en-US', {
  notation: 'compact', minimumFractionDigits: 2, maximumFractionDigits: 2,
})

export function formatReportNumber(value: number | null, missing = 'Unknown') {
  if (value === null) return missing
  return value < 1000 && Number.isInteger(value) ? String(value) : compact.format(value)
}

export function fullReportNumber(value: number | null) {
  return value?.toLocaleString('en-US')
}

// Only abbreviate explicit token quantities in the display copy of a letter.
export function formatLetterTokens(message: string) {
  return message.replace(/(?<![\w.,])(\d{1,3}(?:,\d{3})+|\d{4,})(?=\s*(?:个\s*)?tokens?\b)/gi,
    count => formatReportNumber(Number(count.replaceAll(',', ''))))
}
