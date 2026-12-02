// 참조 구현: silverbulletmd/silverbullet (MIT) — 콜아웃·접힘 토큰 및 embed/bookmark 컨테이너 모델
import type { SiteLanguage } from "../../libs/language"
import {
  extractAsideOpenTail,
  hasCommonMarkCodeIndent,
  overlapsSortedRanges,
  stripClosingAsideTag,
} from "../../libs/markdown/pandocMathScanner"
import { parseCommonMarkBlockRanges } from "../../libs/markdown/commonMarkCodeBlockRanges"
import {
  isLineStartInCommentRanges,
  resolveCustomDirectiveBlockPayload,
} from "../../libs/markdown/renderingDirectiveModel"
import { normalizeSafeMarkdownUrl } from "../../libs/markdown/safeMarkdownUrl"
import { normalizePublicExternalThumbnailUrl } from "../../libs/markdown/externalThumbnailUrlPolicy"
import { normalizePublicPostImageUrl } from "../../libs/markdown/postImageUrlPolicy"
import { resolveEmbedPreviewUrl } from "../../libs/unfurl/extractMeta"
import {
  parseCustomDirectiveFromOpening,
  parseOpeningDirectiveLine,
  resolveCalloutDirectiveRawHeader,
  resolveClosingDirectiveFenceLength,
} from "../../libs/markdown/sharedDirectiveContainerParser"
import {
  buildAsideCalloutBlock,
  parseCalloutContainerPayload,
  type EditorCalloutContainerBlock,
  type EditorCalloutTone,
  type OpenAsideCandidate,
} from "./markdownEditorCalloutContainerModel"

const FENCE_DELIMITER_LINE_RE =
  /^(?: {0,3}>)*[ \t]*(?:(?:[-*+](?: \[[ xX]\])? |\d+\. )[ \t]*)?( {0,3})(`{3,}|~{3,})(.*)$/

export type { EditorCalloutContainerBlock, EditorCalloutTone }

export type EditorToggleContainerBlock = {
  kind: "toggle"
  from: number
  to: number
  title: string
  body: string
  bodyOffset: number
}

export type EditorBookmarkContainerBlock = {
  kind: "bookmark"
  from: number
  to: number
  url: string
  title: string
  description: string
  siteName?: string
  provider?: string
  thumbnailUrl?: string
}

export type EditorEmbedContainerBlock = {
  kind: "embed"
  from: number
  to: number
  url: string
  title: string
  caption: string
  provider?: string
  siteName?: string
  thumbnailUrl?: string
  embedUrl?: string
}

export type EditorFileContainerBlock = {
  kind: "file"
  from: number
  to: number
  url: string
  name: string
  description: string
  mimeType?: string
  sizeBytes?: number
}

export type EditorContainerBlock =
  | EditorCalloutContainerBlock
  | EditorToggleContainerBlock
  | EditorBookmarkContainerBlock
  | EditorEmbedContainerBlock
  | EditorFileContainerBlock

type OpenContainerCandidate =
  | {
      kind: "callout"
      from: number
      bodyOffset: number
      fenceStack: number[]
      rawHeader: string
      quotedTitle: string | null
      bodyLines: string[]
    }
  | {
      kind: "toggle"
      from: number
      bodyOffset: number
      fenceStack: number[]
      rawTitle: string
      bodyLines: string[]
    }
  | {
      kind: "bookmark" | "embed" | "file"
      from: number
      fenceStack: number[]
      url: string
      inlineTitle: string
      bodyLines: string[]
    }

const readExtraText = (value: unknown): string | undefined =>
  typeof value === "string" && value ? value : undefined

const finalizeCustomContainerBlock = (
  candidate: Extract<OpenContainerCandidate, { kind: "bookmark" | "embed" | "file" }>,
  lineEnd: number
): EditorContainerBlock | null => {
  const resolved = resolveCustomDirectiveBlockPayload(
    candidate.kind,
    candidate.url,
    candidate.inlineTitle,
    candidate.bodyLines
  )
  const finalizedUrl =
    candidate.url && normalizeSafeMarkdownUrl(candidate.url) ? candidate.url : resolved.url
  if (!finalizedUrl) return null
  const primaryTitle =
    resolved.primaryTitle === resolved.url && finalizedUrl !== resolved.url
      ? finalizedUrl
      : resolved.primaryTitle

  const siteName = readExtraText(resolved.extraAttrs.siteName)
  const provider = readExtraText(resolved.extraAttrs.provider)
  const rawThumb = readExtraText(resolved.extraAttrs.thumbnailUrl)
  const thumbnailUrl = rawThumb
    ? normalizePublicPostImageUrl(rawThumb) || normalizePublicExternalThumbnailUrl(rawThumb)
    : ""
  const rawEmbedUrl = readExtraText(resolved.extraAttrs.embedUrl)
  const embedUrl = rawEmbedUrl ? resolveEmbedPreviewUrl(rawEmbedUrl) : ""
  const mimeType = readExtraText(resolved.extraAttrs.mimeType)
  const rawSize = resolved.extraAttrs.sizeBytes
  const sizeBytes = typeof rawSize === "number" && Number.isFinite(rawSize) ? rawSize : undefined

  if (candidate.kind === "embed") {
    return {
      kind: "embed", from: candidate.from, to: lineEnd, url: finalizedUrl,
      title: primaryTitle, caption: resolved.secondaryText,
      ...(provider ? { provider } : {}), ...(siteName ? { siteName } : {}),
      ...(thumbnailUrl ? { thumbnailUrl } : {}), ...(embedUrl ? { embedUrl } : {}),
    }
  }
  if (candidate.kind === "file") {
    return {
      kind: "file", from: candidate.from, to: lineEnd, url: finalizedUrl,
      name: primaryTitle, description: resolved.secondaryText,
      ...(mimeType ? { mimeType } : {}), ...(sizeBytes !== undefined ? { sizeBytes } : {}),
    }
  }
  return {
    kind: "bookmark", from: candidate.from, to: lineEnd, url: finalizedUrl,
    title: primaryTitle, description: resolved.secondaryText,
    ...(siteName ? { siteName } : {}), ...(provider ? { provider } : {}),
    ...(thumbnailUrl ? { thumbnailUrl } : {}),
  }
}

const finalizeBlockCandidate = (
  candidate: OpenContainerCandidate,
  lineEnd: number,
  language: SiteLanguage = "ko"
): EditorContainerBlock | null => {
  if (candidate.kind === "callout") {
    const parsed = parseCalloutContainerPayload(
      candidate.rawHeader,
      candidate.bodyLines,
      candidate.quotedTitle,
      language
    )
    return {
      kind: "callout",
      from: candidate.from,
      to: lineEnd,
      tone: parsed.tone,
      icon: parsed.icon,
      title: parsed.title,
      body: parsed.body,
      bodyOffset: candidate.bodyOffset,
      ...(parsed.foldable
        ? { foldable: true, defaultCollapsed: Boolean(parsed.defaultCollapsed) }
        : {}),
    }
  }
  if (candidate.kind === "toggle") {
    return {
      kind: "toggle",
      from: candidate.from,
      to: lineEnd,
      title: candidate.rawTitle.trim() || (language === "en" ? "Toggle block" : "토글 블록"),
      body: candidate.bodyLines.join("\n").trim(),
      bodyOffset: candidate.bodyOffset,
    }
  }
  return finalizeCustomContainerBlock(candidate, lineEnd)
}

export const parseBlockContainerBlocks = (
  docText: string,
  language: SiteLanguage = "ko"
): EditorContainerBlock[] => {
  if (!docText.includes(":::") && !docText.includes("<aside")) return []

  const { codeBlockRanges, commentRanges } = parseCommonMarkBlockRanges(docText)
  const blocks: EditorContainerBlock[] = []
  let pos = 0
  let inFence = false
  let openFenceMarker = ""
  let openFenceLength = 0
  let candidate: OpenContainerCandidate | null = null
  let asideCandidate: OpenAsideCandidate | null = null

  while (pos <= docText.length) {
    const nextBreak = docText.indexOf("\n", pos)
    const lineStart = pos
    const lineEnd = nextBreak === -1 ? docText.length : nextBreak
    const rawLine = docText.slice(lineStart, lineEnd)
    const lineText = rawLine.endsWith("\r") ? rawLine.slice(0, -1) : rawLine
    const offset = nextBreak === -1 ? lineEnd : lineEnd + 1
    pos = nextBreak === -1 ? docText.length + 1 : lineEnd + 1

    const isInComment = isLineStartInCommentRanges(commentRanges, lineText, lineStart)
    const isInCommonMarkCode =
      overlapsSortedRanges(codeBlockRanges, lineStart, Math.max(lineStart + 1, lineEnd)) ||
      hasCommonMarkCodeIndent(lineText)

    const fenceMatch = isInComment ? null : FENCE_DELIMITER_LINE_RE.exec(lineText)
    if (fenceMatch) {
      const marker = fenceMatch[2]?.[0] ?? ""
      const length = fenceMatch[2]?.length ?? 0
      const info = fenceMatch[3] ?? ""
      if (!inFence) {
        inFence = true
        openFenceMarker = marker
        openFenceLength = length
      } else if (marker === openFenceMarker && length >= openFenceLength && info.trim() === "") {
        inFence = false
        openFenceMarker = ""
        openFenceLength = 0
      }
      if (candidate) candidate.bodyLines.push(lineText)
      else if (asideCandidate) asideCandidate.bodyLines.push(lineText)
      continue
    }

    if (inFence) {
      if (candidate) candidate.bodyLines.push(lineText)
      else if (asideCandidate) asideCandidate.bodyLines.push(lineText)
      continue
    }

    if (asideCandidate) {
      if (!isInComment && !hasCommonMarkCodeIndent(lineText)) {
        const closedTail = stripClosingAsideTag(lineText)
        if (closedTail !== null) {
          if (closedTail.length > 0) asideCandidate.bodyLines.push(closedTail)
          blocks.push(buildAsideCalloutBlock(asideCandidate, lineEnd, language))
          asideCandidate = null
          continue
        }
      }
      asideCandidate.bodyLines.push(lineText)
      continue
    }

    if (candidate) {
      if (!isInComment && !hasCommonMarkCodeIndent(lineText)) {
        const closeLen = resolveClosingDirectiveFenceLength(lineText)
        if (closeLen >= 3) {
          const stack = candidate.fenceStack
          while (stack.length > 0 && closeLen > stack[stack.length - 1]!) {
            stack.pop()
          }
          if (stack.length > 0 && closeLen >= stack[stack.length - 1]!) {
            stack.pop()
          }
          if (stack.length === 0) {
            const finalized = finalizeBlockCandidate(candidate, lineEnd, language)
            if (finalized) blocks.push(finalized)
            candidate = null
            continue
          }
          candidate.bodyLines.push(lineText)
          continue
        }

        const nestedOpen = parseOpeningDirectiveLine(lineText)
        if (nestedOpen) {
          candidate.fenceStack.push(nestedOpen.fenceLength)
        }
      }
      candidate.bodyLines.push(lineText)
      continue
    }

    if (isInComment || isInCommonMarkCode) {
      continue
    }

    if (!hasCommonMarkCodeIndent(lineText)) {
      const asideOpenTail = extractAsideOpenTail(lineText)
      if (asideOpenTail !== null) {
        const inlineClosed = stripClosingAsideTag(asideOpenTail)
        const nextAside: OpenAsideCandidate = {
          from: lineStart,
          bodyOffset: Math.max(0, offset - lineStart),
          bodyLines: inlineClosed !== null
            ? (inlineClosed.length > 0 ? [inlineClosed] : [])
            : asideOpenTail.length > 0
              ? [asideOpenTail]
              : [],
        }
        if (inlineClosed !== null) {
          blocks.push(buildAsideCalloutBlock(nextAside, lineEnd, language))
        } else {
          asideCandidate = nextAside
        }
        continue
      }
    }

    const open = parseOpeningDirectiveLine(lineText)
    if (!open) continue

    if (open.kind === "callout") {
      candidate = {
        kind: "callout",
        from: lineStart,
        bodyOffset: Math.max(0, offset - lineStart),
        fenceStack: [open.fenceLength],
        rawHeader: resolveCalloutDirectiveRawHeader(open),
        quotedTitle: open.quotedTitle,
        bodyLines: [],
      }
      continue
    }
    if (open.kind === "toggle") {
      const rawTitle = open.quotedTitle !== null ? open.quotedTitle : open.remainder
      candidate = {
        kind: "toggle",
        from: lineStart,
        bodyOffset: Math.max(0, offset - lineStart),
        fenceStack: [open.fenceLength],
        rawTitle,
        bodyLines: [],
      }
      continue
    }
    const custom = parseCustomDirectiveFromOpening(open)
    if (!custom) continue
    const url = custom.rawUrl.trim()
    candidate = !url || normalizeSafeMarkdownUrl(url)
      ? { kind: custom.directive, from: lineStart, fenceStack: [open.fenceLength], url, inlineTitle: custom.inlineTitle, bodyLines: [] }
      : null
  }

  return blocks
}
