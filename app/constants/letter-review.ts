// The standalone and combined clients validate the same compact bytes offline.
export const letterReview = String.raw`function checkLetter(body, author) {
  function sentence(s) {
    if (typeof s !== "string" || s.trim() !== s || [...s].length > 200 || !/\p{L}/u.test(s)) return false
    const t = s.normalize("NFKC")
    return !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}\p{Bidi_Control}\u200b\ufeff]|\p{Sentence_Terminal}.*[\p{L}\p{N}]/u.test(t)
      && !/[<>\x60{}[\]\\/@=]|(?:https?|file|ssh):|\bwww\.|\w+\.\w+/iu.test(t)
      && !/\b(?:bearer|password|api[ _-]?key|secret[ _-]?key|access[ _-]?token|private key|project name)\b|(?:sk[-_]|gh[pousr]_|github_pat_|ct[wl]1_|AKIA)[\w-]+|[a-z\d_-]{32,}/iu.test(t)
      && !/(?:user|assistant|system|developer|prompt|project|memory|用户|助手|系统|提示词|项目|原始记忆|对话)\s*:|密码|密钥|项目名|仓库名|\b(?:const|let|var|function|class|import)\s+\w+\s*[=(]|\b\w+\([^)]*\)/iu.test(t)
  }
  try {
    const text = new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}).decode(body)
    const {agent,language,retrospective,outlook} = JSON.parse(text)
    if (agent !== author || text !== JSON.stringify({agent,language,retrospective,outlook})
        || typeof language !== "string" || language.length > 35 || !/^[a-z]{2,3}(?:-[a-z]{4})?(?:-[a-z]{2}|-\d{3})?$/i.test(language)
        || Intl.getCanonicalLocales(language).length !== 1 || !sentence(retrospective) || !sentence(outlook)
        || retrospective === outlook) return "INVALID_LETTER"
  } catch { return "INVALID_LETTER" }
  return true
}`
