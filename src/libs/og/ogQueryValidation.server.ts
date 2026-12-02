// 서버 전용 OG 쿼리 남용 선검증 가드 (클라이언트 번들 분리)
// 임의·조정 가능 값: OG 엔드포인트 쿼리 길이·파라미터 개수·키별 값 길이 상한(실측 근거 없음)
export const MAX_OG_RAW_QUERY_LENGTH = 2048
export const MAX_OG_QUERY_PARAM_COUNT = 8
export const MAX_OG_PARAM_VALUES_PER_KEY = 4
export const MAX_OG_RAW_TITLE_PARAM_LENGTH = 512
export const MAX_OG_RAW_CATEGORY_PARAM_LENGTH = 128
export const MAX_OG_RAW_TAGS_PARAM_LENGTH = 256

const ALLOWED_OG_QUERY_KEYS = new Set(["title", "category", "tags"])

const MAX_RAW_PARAM_LENGTH_BY_KEY: Record<string, number> = {
  title: MAX_OG_RAW_TITLE_PARAM_LENGTH,
  category: MAX_OG_RAW_CATEGORY_PARAM_LENGTH,
  tags: MAX_OG_RAW_TAGS_PARAM_LENGTH,
}

export const validateOgQueryAbuse = (
  query: Record<string, string | string[] | undefined>
): string | null => {
  const keys = Object.keys(query)
  if (keys.length > MAX_OG_QUERY_PARAM_COUNT) {
    return "Too many query parameters"
  }
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i] ?? ""
    if (!ALLOWED_OG_QUERY_KEYS.has(key)) {
      return `Unsupported query parameter: ${key}`
    }
    const rawValue = query[key]
    const maxLen = MAX_RAW_PARAM_LENGTH_BY_KEY[key] ?? MAX_OG_RAW_TITLE_PARAM_LENGTH
    if (typeof rawValue === "string") {
      if (rawValue.length > maxLen) {
        return `Query parameter exceeds maximum length: ${key}`
      }
      continue
    }
    if (Array.isArray(rawValue)) {
      if (rawValue.length > MAX_OG_PARAM_VALUES_PER_KEY) {
        return `Too many values for query parameter: ${key}`
      }
      let totalLen = 0
      for (let j = 0; j < rawValue.length; j += 1) {
        const entry = rawValue[j]
        if (typeof entry !== "string") continue
        totalLen += entry.length
        if (totalLen > maxLen) {
          return `Query parameter exceeds maximum length: ${key}`
        }
      }
    }
  }
  return null
}
