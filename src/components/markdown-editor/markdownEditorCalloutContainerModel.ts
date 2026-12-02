// 참조 구현: silverbulletmd/silverbullet (MIT) — 콜아웃·어사이드 컨테이너 모델
import type { SiteLanguage } from "../../libs/language"
import { translations, type TranslationKey } from "../../libs/language/translations"
import {
  resolveCalloutBlockquote,
  resolveCalloutLegacyEmoji,
  type CalloutKind,
} from "../../libs/markdown/calloutRegistry"
import { extractPromotedCalloutTitle } from "../../libs/markdown/renderingDirectiveModel"

const LEADING_EMOJI_RE =
  /^\[?(ℹ️?|⚠️|[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}](?:\uFE0F)?)\]?(?:[ \t]+|$)/u

export type EditorCalloutTone = "info" | "tip" | "warning" | "danger" | "purple" | "default"

export type EditorCalloutContainerBlock = {
  kind: "callout"
  from: number
  to: number
  tone: EditorCalloutTone
  icon: string
  title: string
  body: string
  bodyOffset: number
  foldable?: boolean
  defaultCollapsed?: boolean
}

export type OpenAsideCandidate = {
  from: number
  bodyOffset: number
  bodyLines: string[]
}

const CONTAINER_TONE_BY_CALLOUT_KIND: Record<CalloutKind, { tone: EditorCalloutTone; icon: string }> = {
  info: { tone: "info", icon: "ℹ️" },
  tip: { tone: "tip", icon: "💡" },
  warning: { tone: "warning", icon: "⚠️" },
  danger: { tone: "danger", icon: "🚨" },
  outline: { tone: "default", icon: "📋" },
  example: { tone: "tip", icon: "✨" },
  summary: { tone: "purple", icon: "📌" },
}

const CONTAINER_KEYWORD_OVERRIDES: Record<string, { tone: EditorCalloutTone; icon: string }> = {
  success: { tone: "tip", icon: "✅" },
  check: { tone: "tip", icon: "✅" },
  purple: { tone: "purple", icon: "📌" },
  default: { tone: "default", icon: "💡" },
}

const CONTAINER_EMOJI_TONE_OVERRIDES: Record<string, EditorCalloutTone> = {
  "✅": "tip",
  "✔️": "tip",
  "☑️": "tip",
  "❗": "danger",
  "📌": "purple",
}

const normalizeEmojiIcon = (raw: string): string => {
  if (raw === "ℹ") return "ℹ️"
  return raw === "⚠" ? "⚠️" : raw
}

const DEFAULT_CALLOUT_TITLE_KEYS: Record<CalloutKind, TranslationKey> = {
  summary: "calloutTitleSummary",
  info: "calloutTitleInfo",
  tip: "calloutTitleTip",
  warning: "calloutTitleWarning",
  danger: "calloutTitleDanger",
  example: "calloutTitleExample",
  outline: "calloutTitleOutline",
}

const resolveCalloutToneFromKeyword = (
  token: string
): { tone: EditorCalloutTone; icon: string; calloutKind?: CalloutKind } | undefined => {
  if (Object.hasOwn(CONTAINER_KEYWORD_OVERRIDES, token)) {
    return CONTAINER_KEYWORD_OVERRIDES[token]
  }
  const registryEntry = resolveCalloutBlockquote(token)
  return registryEntry
    ? { ...CONTAINER_TONE_BY_CALLOUT_KIND[registryEntry.kind], calloutKind: registryEntry.kind }
    : undefined
}

const resolveCalloutToneFromEmoji = (normalizedIcon: string, rawEmoji: string): EditorCalloutTone => {
  if (Object.hasOwn(CONTAINER_EMOJI_TONE_OVERRIDES, normalizedIcon)) {
    return CONTAINER_EMOJI_TONE_OVERRIDES[normalizedIcon]!
  }
  if (Object.hasOwn(CONTAINER_EMOJI_TONE_OVERRIDES, rawEmoji)) {
    return CONTAINER_EMOJI_TONE_OVERRIDES[rawEmoji]!
  }
  const legacyEntry = resolveCalloutLegacyEmoji(normalizedIcon) ?? resolveCalloutLegacyEmoji(rawEmoji)
  return legacyEntry ? CONTAINER_TONE_BY_CALLOUT_KIND[legacyEntry.kind].tone : "info"
}

export const parseCalloutContainerPayload = (
  rawHeader: string,
  bodyLines: readonly string[],
  quotedTitle: string | null,
  language: SiteLanguage = "ko"
): {
  tone: EditorCalloutTone
  icon: string
  title: string
  body: string
  foldable?: boolean
  defaultCollapsed?: boolean
} => {
  let rest = rawHeader.trim()
  let tone: EditorCalloutTone = "info"
  let icon = "💡"
  let hasExplicitTone = false
  let foldable = false
  let defaultCollapsed = false
  let calloutKind: CalloutKind | undefined

  if (rest.length > 0) {
    const bracketedTokenMatch = /^\[!([a-zA-Z0-9_-]+)\]([+-])?(?=[ \t]|$)/.exec(rest)
    if (bracketedTokenMatch) {
      const token = bracketedTokenMatch[1]!.toLowerCase()
      const foldSign = bracketedTokenMatch[2]
      const mappedKeyword = resolveCalloutToneFromKeyword(token)
      if (mappedKeyword) {
        tone = mappedKeyword.tone
        icon = mappedKeyword.icon
        calloutKind = mappedKeyword.calloutKind
        hasExplicitTone = true
      }
      if (foldSign === "+" || foldSign === "-") {
        foldable = true
        defaultCollapsed = foldSign === "-"
      }
      rest = rest.slice(bracketedTokenMatch[0].length).trim()
    } else {
      const firstSpace = rest.search(/[ \t]/)
      const rawToken = (firstSpace === -1 ? rest : rest.slice(0, firstSpace)).toLowerCase()
      let mappedKeyword = resolveCalloutToneFromKeyword(rawToken)
      if (!mappedKeyword && rawToken.length > 1) {
        const lastChar = rawToken[rawToken.length - 1]
        if (lastChar === "+" || lastChar === "-") {
          const baseKeyword = resolveCalloutToneFromKeyword(rawToken.slice(0, -1))
          if (baseKeyword) {
            mappedKeyword = baseKeyword
            foldable = true
            defaultCollapsed = lastChar === "-"
          }
        }
      }
      if (mappedKeyword) {
        tone = mappedKeyword.tone
        icon = mappedKeyword.icon
        calloutKind = mappedKeyword.calloutKind
        hasExplicitTone = true
        rest = firstSpace === -1 ? "" : rest.slice(firstSpace).trim()
      }
    }
  }

  const headerEmojiMatch = LEADING_EMOJI_RE.exec(rest)
  if (headerEmojiMatch) {
    const rawEmoji = headerEmojiMatch[1]!
    icon = normalizeEmojiIcon(rawEmoji)
    if (!hasExplicitTone) {
      tone = resolveCalloutToneFromEmoji(icon, rawEmoji)
    }
    rest = rest.slice(headerEmojiMatch[0].length).trim()
  }

  const foldFields = foldable ? { foldable: true, defaultCollapsed } : {}

  if (quotedTitle !== null && quotedTitle.length > 0) {
    return {
      tone,
      icon,
      title: quotedTitle,
      body: bodyLines.join("\n").trim(),
      ...foldFields,
    }
  }

  let remainingBodyLines = [...bodyLines]
  if (rest.length === 0 && remainingBodyLines.length > 0) {
    const firstLine = (remainingBodyLines[0] ?? "").trim()
    const bodyEmojiMatch = LEADING_EMOJI_RE.exec(firstLine)
    if (bodyEmojiMatch) {
      const rawEmoji = bodyEmojiMatch[1]!
      icon = normalizeEmojiIcon(rawEmoji)
      if (!hasExplicitTone) {
        tone = resolveCalloutToneFromEmoji(icon, rawEmoji)
      }
      rest = firstLine.slice(bodyEmojiMatch[0].length).trim()
      remainingBodyLines = remainingBodyLines.slice(1)
    } else {
      const promoted = extractPromotedCalloutTitle(remainingBodyLines)
      if (promoted.title) {
        rest = promoted.title
        remainingBodyLines = promoted.bodyLines
      }
    }
  }

  const resolvedDefaultTitle =
    calloutKind === "summary"
      ? translations[language][DEFAULT_CALLOUT_TITLE_KEYS.summary]
      : foldable && calloutKind
        ? translations[language][DEFAULT_CALLOUT_TITLE_KEYS[calloutKind]]
        : language === "en"
          ? "Callout"
          : "콜아웃"

  return {
    tone,
    icon,
    title: rest || resolvedDefaultTitle,
    body: remainingBodyLines.join("\n").trim(),
    ...foldFields,
  }
}

export const buildAsideCalloutBlock = (
  aside: OpenAsideCandidate,
  lineEnd: number,
  language: SiteLanguage = "ko"
): EditorCalloutContainerBlock => {
  const trimmedBodyLines = aside.bodyLines.map((row) => row.trim())
  const parsed = parseCalloutContainerPayload("", trimmedBodyLines, null, language)
  return {
    kind: "callout",
    from: aside.from,
    to: lineEnd,
    tone: parsed.tone,
    icon: parsed.icon,
    title: parsed.title,
    body: parsed.body,
    bodyOffset: aside.bodyOffset,
    ...(parsed.foldable ? { foldable: true, defaultCollapsed: Boolean(parsed.defaultCollapsed) } : {}),
  }
}
