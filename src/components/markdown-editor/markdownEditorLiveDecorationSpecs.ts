import type { EditorState, Range } from "@codemirror/state"
import { Decoration } from "@codemirror/view"
import {
  findTaskListGapEnd,
  isTaskCheckedRange,
  resolveTaskPrefixRange,
  type ImageReplacementSpec,
  type MermaidReplacementSpec,
  type RangeSpec,
  type TableReplacementSpec,
} from "./markdownEditorLiveBlockCollector"
import {
  isTokenActive,
  resolveMarkdownLivePreviewPlanFromEntries,
  type MarkdownLivePreviewDecoration,
} from "./markdownEditorLivePreview"
import { hasNewlineBetween, type MathReplacementSpec } from "./markdownEditorMathModel"
import { MarkdownCodeBlockHeaderWidget } from "./markdownEditorCodeBlockChrome"
import { editorLanguageField } from "./markdownEditorLanguageState"
import {
  MarkdownCalloutWidget,
  MarkdownImageWidget,
  MarkdownMarkerWidget,
  MarkdownMathWidget,
  MarkdownMermaidWidget,
  MarkdownRuleWidget,
  MarkdownTableWidget,
  MarkdownTaskWidget,
  MarkdownWikilinkWidget,
  type CalloutReplacementSpec,
} from "./markdownEditorWidgets"

const markClassByKind: Partial<Record<MarkdownLivePreviewDecoration["kind"], string>> = {
  strong: "cm-live-strong",
  emphasis: "cm-live-emphasis",
  strikethrough: "cm-live-strikethrough",
  "inline-code": "cm-live-inline-code",
  link: "cm-live-link",
  quote: "cm-live-quote",
  list: "cm-live-list",
  "fenced-code": "cm-live-fenced-code",
  highlight: "cm-live-highlight",
}

const HIDE_MARK_DECORATION = Decoration.replace({})
const TASK_SPACE_DECORATION = Decoration.mark({ class: "cm-live-task-space" })
const RULE_DECORATION = Decoration.replace({ widget: new MarkdownRuleWidget() })
const QUOTE_MARKER_DECORATION = Decoration.replace({ widget: new MarkdownMarkerWidget("", "cm-live-quote-marker") })
const BULLET_MARKER_DECORATION = Decoration.replace({ widget: new MarkdownMarkerWidget("•", "cm-live-list-marker") })
const CODE_FENCE_OPEN_DECORATION = Decoration.line({ class: "cm-live-code-line cm-live-code-fence-open" })
const CODE_FENCE_HEADER_OPEN_DECORATION = Decoration.line({ class: "cm-live-code-line cm-live-code-fence-open cm-live-code-has-header" })
const CODE_BODY_LINE_DECORATION = Decoration.line({ class: "cm-live-code-line cm-live-code-body-line" })
const CODE_FENCE_CLOSE_DECORATION = Decoration.line({ class: "cm-live-code-line cm-live-code-fence-close" })
const HEADING_LINE_DECORATIONS = [1, 2, 3, 4, 5, 6].map((level) =>
  Decoration.line({ class: `cm-live-heading-line cm-live-heading-line-${level}` })
)
const HEADING_MARK_DECORATIONS = [1, 2, 3, 4, 5, 6].map((level) =>
  Decoration.mark({ class: `cm-live-heading cm-live-heading-${level}` })
)
const MARK_DECORATION_BY_KIND: Partial<Record<MarkdownLivePreviewDecoration["kind"], Decoration>> =
  Object.fromEntries(
    Object.entries(markClassByKind).map(([kind, className]) => [kind, Decoration.mark({ class: className! })])
  )

export type PlanSpecDecorationContext = {
  state: EditorState
  markdownValue: string
  selections: { from: number; to: number }[]
  styledHeadingLineStarts: Set<number>
  styledCodeFenceLineStarts: Set<number>
  decorations: Range<Decoration>[]
  disallowMultilineReplace: boolean
  isComposing: boolean
}

export type ResolvedPreviewSpec = ReturnType<typeof resolveMarkdownLivePreviewPlanFromEntries>[number]

const pushReplaceDecoration = (
  ctx: PlanSpecDecorationContext,
  deco: Decoration,
  from: number,
  to: number
): void => {
  if (from >= to) return
  if (ctx.disallowMultilineReplace && hasNewlineBetween(ctx.markdownValue, from, to)) return
  ctx.decorations.push(deco.range(from, to))
}

const appendTaskWidgetSpec = (spec: ResolvedPreviewSpec, ctx: PlanSpecDecorationContext): void => {
  const taskPrefix = resolveTaskPrefixRange(ctx.markdownValue, spec.from, spec.to)
  if (isTokenActive(taskPrefix.from, taskPrefix.to, ctx.selections)) return
  const checked = isTaskCheckedRange(ctx.markdownValue, spec.from, taskPrefix.markerTo)
  const language = ctx.state.field(editorLanguageField, false) ?? "ko"
  pushReplaceDecoration(ctx, Decoration.replace({ widget: new MarkdownTaskWidget(checked, spec.from, taskPrefix.markerTo, language) }), spec.from, taskPrefix.markerTo)
  const trailingCode = ctx.markdownValue.charCodeAt(taskPrefix.markerTo)
  if (trailingCode === 32 || trailingCode === 9) {
    ctx.decorations.push(TASK_SPACE_DECORATION.range(taskPrefix.markerTo, taskPrefix.markerTo + 1))
  }
}

const appendListMarkerWidgetSpec = (spec: ResolvedPreviewSpec, ctx: PlanSpecDecorationContext): void => {
  const gapEnd = findTaskListGapEnd(ctx.markdownValue, spec.to)
  if (gapEnd !== -1) {
    if (!isTokenActive(spec.from, gapEnd + 3, ctx.selections)) {
      pushReplaceDecoration(ctx, HIDE_MARK_DECORATION, spec.from, gapEnd)
    }
    return
  }
  if (isTokenActive(spec.from, spec.to, ctx.selections)) return
  const firstCode = ctx.markdownValue.charCodeAt(spec.from)
  const deco =
    firstCode >= 48 && firstCode <= 57
      ? Decoration.replace({
          widget: new MarkdownMarkerWidget(ctx.markdownValue.slice(spec.from, spec.to), "cm-live-list-marker"),
        })
      : BULLET_MARKER_DECORATION
  pushReplaceDecoration(ctx, deco, spec.from, spec.to)
}

const appendActiveAwareWidgetSpec = (spec: ResolvedPreviewSpec, ctx: PlanSpecDecorationContext): boolean => {
  if (spec.kind === "task") {
    appendTaskWidgetSpec(spec, ctx)
    return true
  }
  if (spec.kind === "list-marker") {
    appendListMarkerWidgetSpec(spec, ctx)
    return true
  }
  if (spec.kind !== "wikilink" && spec.kind !== "quote-mark") return false
  if (isTokenActive(spec.from, spec.to, ctx.selections)) return true
  const lang = ctx.state.field(editorLanguageField, false) ?? "ko"
  const deco = spec.kind === "wikilink"
    ? Decoration.replace({ widget: new MarkdownWikilinkWidget(spec.target ?? "", spec.alias, spec.from, spec.to, lang) })
    : QUOTE_MARKER_DECORATION
  pushReplaceDecoration(ctx, deco, spec.from, spec.to)
  return true
}

const addCodeLineDecorationOnce = (ctx: PlanSpecDecorationContext, lineFrom: number, decoration: Decoration) => {
  if (ctx.styledCodeFenceLineStarts.has(lineFrom)) return
  ctx.styledCodeFenceLineStarts.add(lineFrom)
  ctx.decorations.push(decoration.range(lineFrom))
}

const isClosingCodeFenceLine = (text: string): boolean => {
  const trimmed = text.trim()
  return trimmed.startsWith("```") || trimmed.startsWith("~~~")
}

const appendFencedCodeLineDecorations = (spec: ResolvedPreviewSpec, ctx: PlanSpecDecorationContext) => {
  const { isComposing } = ctx
  const startLine = ctx.state.doc.lineAt(spec.from)
  const endLine = ctx.state.doc.lineAt(spec.to)
  const hasClosingFence = endLine.number > startLine.number && isClosingCodeFenceLine(endLine.text)
  const hideFrom = Math.max(startLine.from, spec.from)
  const showHeader = !isComposing && hasClosingFence && startLine.to > hideFrom && !isTokenActive(startLine.from, startLine.to, ctx.selections)
  const openClass = showHeader ? "cm-live-code-line cm-live-code-fence-open cm-live-code-has-header" : "cm-live-code-line cm-live-code-fence-open"
  const openDeco = spec.codeLanguage
    ? Decoration.line({ class: openClass, attributes: { "data-code-lang": spec.codeLanguage } })
    : (showHeader ? CODE_FENCE_HEADER_OPEN_DECORATION : CODE_FENCE_OPEN_DECORATION)
  addCodeLineDecorationOnce(ctx, startLine.from, openDeco)
  if (hasClosingFence && !isComposing && startLine.to > hideFrom) {
    pushReplaceDecoration(ctx, HIDE_MARK_DECORATION, hideFrom, startLine.to)
    if (showHeader) {
      const editorLang = ctx.state.field(editorLanguageField, false) ?? "ko"
      ctx.decorations.push(Decoration.widget({ widget: new MarkdownCodeBlockHeaderWidget(spec.codeLanguage ?? "", startLine.from, editorLang), side: 1 }).range(startLine.to))
    }
  }
  const bodyEndLine = hasClosingFence ? endLine.number - 1 : endLine.number
  for (let lineNo = startLine.number + 1; lineNo <= bodyEndLine; lineNo += 1) {
    addCodeLineDecorationOnce(ctx, ctx.state.doc.line(lineNo).from, CODE_BODY_LINE_DECORATION)
  }
  if (hasClosingFence) {
    addCodeLineDecorationOnce(ctx, endLine.from, CODE_FENCE_CLOSE_DECORATION)
    if (!isComposing && endLine.to > endLine.from) {
      const fenceOffset = endLine.text.search(/```|~~~/)
      const hideFrom = fenceOffset >= 0 ? endLine.from + fenceOffset : endLine.from
      if (endLine.to > hideFrom) {
        pushReplaceDecoration(ctx, HIDE_MARK_DECORATION, hideFrom, endLine.to)
      }
    }
  }
}

const appendStructuralBlockSpec = (spec: ResolvedPreviewSpec, ctx: PlanSpecDecorationContext): boolean => {
  if (spec.kind === "heading") {
    const levelIdx = Math.max(0, Math.min(5, (spec.level ?? 1) - 1))
    const line = ctx.state.doc.lineAt(spec.from)
    if (!ctx.styledHeadingLineStarts.has(line.from)) {
      ctx.styledHeadingLineStarts.add(line.from)
      ctx.decorations.push(HEADING_LINE_DECORATIONS[levelIdx]!.range(line.from))
    }
    ctx.decorations.push(HEADING_MARK_DECORATIONS[levelIdx]!.range(spec.from, spec.to))
    return true
  }
  if (spec.kind === "fenced-code") {
    if (!isTokenActive(spec.from, spec.to, ctx.selections)) {
      appendFencedCodeLineDecorations(spec, ctx)
    }
    ctx.decorations.push(MARK_DECORATION_BY_KIND["fenced-code"]!.range(spec.from, spec.to))
    return true
  }
  return false
}

const appendSlicedContainerMark = (
  markDeco: Decoration,
  from: number,
  to: number,
  excludedRanges: readonly RangeSpec[],
  decorations: Range<Decoration>[]
): void => {
  let cursor = from
  for (const r of excludedRanges) {
    if (r.to <= cursor) continue
    if (r.from >= to) break
    if (r.from > cursor) decorations.push(markDeco.range(cursor, r.from))
    cursor = Math.max(cursor, r.to)
  }
  if (cursor < to) decorations.push(markDeco.range(cursor, to))
}

export const appendSinglePlanSpecDecoration = (
  spec: ResolvedPreviewSpec,
  ctx: PlanSpecDecorationContext,
  blockOrMultiLineReplaced: readonly RangeSpec[]
): void => {
  if (spec.kind === "hide-mark") {
    pushReplaceDecoration(ctx, HIDE_MARK_DECORATION, spec.from, spec.to)
    return
  }
  if (spec.kind === "horizontal-rule") {
    pushReplaceDecoration(ctx, RULE_DECORATION, spec.from, spec.to)
    return
  }
  if (spec.kind === "inline-color") {
    ctx.decorations.push(
      Decoration.mark({ class: "cm-live-color", attributes: { style: `color: ${spec.color}` } }).range(spec.from, spec.to)
    )
    return
  }
  if (appendActiveAwareWidgetSpec(spec, ctx)) return
  if (appendStructuralBlockSpec(spec, ctx)) return
  const markDeco = MARK_DECORATION_BY_KIND[spec.kind]
  if (!markDeco) return
  if (spec.kind === "quote" || spec.kind === "list") {
    appendSlicedContainerMark(markDeco, spec.from, spec.to, blockOrMultiLineReplaced, ctx.decorations)
    return
  }
  ctx.decorations.push(markDeco.range(spec.from, spec.to))
}

export const appendBlockWidgetDecorations = (
  decorations: Range<Decoration>[],
  groups: {
    tables: readonly TableReplacementSpec[]
    callouts: readonly CalloutReplacementSpec[]
    images: readonly ImageReplacementSpec[]
    maths: readonly MathReplacementSpec[]
    mermaids: readonly MermaidReplacementSpec[]
  },
  editorLanguage: "ko" | "en" = "ko"
) => {
  for (const t of groups.tables) {
    decorations.push(Decoration.replace({ widget: new MarkdownTableWidget(t.markdown, t.from, t.to, editorLanguage) }).range(t.from, t.to))
  }
  for (const c of groups.callouts) {
    decorations.push(Decoration.replace({ widget: new MarkdownCalloutWidget(c.type, c.title, c.content, c.from, c.to, c.foldState) }).range(c.from, c.to))
  }
  for (const img of groups.images) {
    decorations.push(Decoration.replace({ widget: new MarkdownImageWidget(img.src, img.alt, img.widthPx, img.align, img.title, img.from, editorLanguage) }).range(img.from, img.to))
  }
  for (const m of groups.maths) {
    decorations.push(Decoration.replace({ widget: new MarkdownMathWidget(m.math, m.displayMode) }).range(m.from, m.to))
  }
  for (const m of groups.mermaids) {
    decorations.push(Decoration.replace({ widget: new MarkdownMermaidWidget(m.source, m.from, undefined, { uiLanguage: editorLanguage }) }).range(m.from, m.to))
  }
}
