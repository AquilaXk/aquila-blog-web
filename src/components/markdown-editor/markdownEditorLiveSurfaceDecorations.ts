import { syntaxTree } from "@codemirror/language"
import { EditorState, StateEffect, StateField, type Range, type StateEffectType } from "@codemirror/state"
import { Decoration, EditorView, type DecorationSet } from "@codemirror/view"
import {
  buildActiveWatchRanges,
  computeMinimalDocChange,
  walkSyntaxTreeForDocBlocks,
  type DocBlockCollector,
  type ImageReplacementSpec,
  type MermaidReplacementSpec,
  type RangeSpec,
  type TableReplacementSpec,
} from "./markdownEditorLiveBlockCollector"
import {
  collectUniqueSortedIndicesForRegions,
  computeDirtyRegionsForTransaction,
  haveSameActiveWatchHitsIndexed,
  isRangeCoveredBySortedRegions,
  type DecorationRangeSpec,
} from "./markdownEditorLiveDecorationRegions"
import {
  getMarkdownLivePreviewBundle, isLivePreviewSurfaceMode, isTokenActive, resolveMarkdownLivePreviewPlanFromEntries,
  type MarkdownEditorSurfaceMode,
  type MarkdownLivePreviewPlanEntry,
} from "./markdownEditorLivePreview"
import {
  filterDisjointPreorderItems, filterItemsOutsideSortedRanges, hasNewlineBetween, isLivePlanSpecBlockedByReplacedRanges,
  type MathReplacementSpec,
} from "./markdownEditorMathModel"
export { collectMathReplacementSpecs } from "./markdownEditorMathModel"
import { editorLanguageField, setEditorLanguage } from "./markdownEditorLanguageState"
import { type CalloutReplacementSpec } from "./markdownEditorWidgets"
export { parseCalloutBlockquoteSpec } from "./markdownEditorWidgets"
import {
  appendBlockWidgetDecorations,
  appendSinglePlanSpecDecoration,
  type PlanSpecDecorationContext,
  type ResolvedPreviewSpec,
} from "./markdownEditorLiveDecorationSpecs"

export const setComposition = StateEffect.define<boolean>()
export const setPointerSelecting = StateEffect.define<boolean>()
export const setEditorMode = StateEffect.define<MarkdownEditorSurfaceMode>()
export const setDisableMermaid = StateEffect.define<boolean>()
export const setEditorFocus = StateEffect.define<boolean>()

const defineEffectStateField = <T>(initial: T, effectType: StateEffectType<T>) =>
  StateField.define<T>({
    create: () => initial,
    update: (value, transaction) => {
      for (const effect of transaction.effects) {
        if (effect.is(effectType)) return effect.value
      }
      return value
    },
  })

export const compositionField = defineEffectStateField(false, setComposition)
export const pointerSelectingField = defineEffectStateField(false, setPointerSelecting)
export const editorModeField = defineEffectStateField<MarkdownEditorSurfaceMode>("live", setEditorMode)
export const disableMermaidField = defineEffectStateField(false, setDisableMermaid)
export const editorFocusField = defineEffectStateField(true, setEditorFocus)

const docStringCacheByDoc = new WeakMap<EditorState["doc"], string>()
export const getDocString = (doc: EditorState["doc"]): string => {
  let text = docStringCacheByDoc.get(doc)
  if (text === undefined) {
    text = doc.toString()
    docStringCacheByDoc.set(doc, text)
  }
  return text
}

export { computeMinimalDocChange }

type CachedDocBlocksEntry = {
  tree: ReturnType<typeof syntaxTree>
  markdownValue: string
  previewEntries: readonly MarkdownLivePreviewPlanEntry[]
  tables: TableReplacementSpec[]
  callouts: CalloutReplacementSpec[]
  images: ImageReplacementSpec[]
  maths: MathReplacementSpec[]
  mermaids: MermaidReplacementSpec[]
  blockGroups: readonly (readonly RangeSpec[])[]
  activeWatchRanges: RangeSpec[]
}

export type { CachedDocBlocksEntry }

const docBlocksCacheByDoc = new WeakMap<EditorState["doc"], CachedDocBlocksEntry>()

export const haveSameActiveWatchHits = (
  activeWatchRanges: readonly RangeSpec[],
  prevSelections: readonly RangeSpec[],
  nextSelections: readonly RangeSpec[]
): boolean => haveSameActiveWatchHitsIndexed(activeWatchRanges, prevSelections, nextSelections)

export const getCachedDocBlocksIfReady = (state: EditorState): CachedDocBlocksEntry | null => {
  const cached = docBlocksCacheByDoc.get(state.doc)
  return cached && cached.tree === syntaxTree(state) ? cached : null
}

export const getCachedDocBlocks = (state: EditorState): CachedDocBlocksEntry => {
  const tree = syntaxTree(state)
  const existing = docBlocksCacheByDoc.get(state.doc)
  if (existing && existing.tree === tree) return existing
  const markdownValue = getDocString(state.doc)
  const { entries: previewEntries, mathSpecs: maths, syntaxRoot } = getMarkdownLivePreviewBundle(markdownValue, tree.topNode)
  const collector: DocBlockCollector = {
    state, markdownValue, hasCalloutMarker: markdownValue.includes("[!"),
    hasMermaidMarker: /mermaid/i.test(markdownValue), maths,
    tables: [], callouts: [], images: [], mermaids: [],
  }
  walkSyntaxTreeForDocBlocks(syntaxRoot, collector)
  const { tables, callouts, images, mermaids } = collector
  const blockGroups = [tables, callouts, images, maths, mermaids] as const
  const activeWatchRanges = buildActiveWatchRanges(markdownValue, previewEntries, blockGroups)
  const entry: CachedDocBlocksEntry = {
    tree, markdownValue, previewEntries, tables, callouts, images, maths, mermaids, blockGroups, activeWatchRanges,
  }
  docBlocksCacheByDoc.set(state.doc, entry)
  return entry
}

const resolveCompositionRange = (state: EditorState, currentMode: MarkdownEditorSurfaceMode): RangeSpec | null => {
  if (currentMode === "reading" || !(state.field(compositionField, false) ?? false)) return null
  const compSel = state.selection.main
  const compLine = state.doc.lineAt(compSel.head)
  return { from: Math.min(compSel.from, compLine.from), to: Math.max(compSel.to, compLine.to) }
}

const overlapsComposition = (compRange: RangeSpec | null, from: number, to: number): boolean =>
  Boolean(compRange && compRange.from <= to && compRange.to >= from)

const filterEligibleBlockSpecs = <T extends RangeSpec>(
  items: readonly T[],
  selections: readonly RangeSpec[],
  compRange: RangeSpec | null
): T[] => items.filter((item) => !isTokenActive(item.from, item.to, selections) && !overlapsComposition(compRange, item.from, item.to))

const sortRanges = (ranges: RangeSpec[]): RangeSpec[] => {
  ranges.sort((a, b) => a.from - b.from || a.to - b.to)
  return ranges
}

const isPlanSpecSkipped = (
  markdownValue: string,
  spec: ResolvedPreviewSpec,
  replacedRanges: readonly RangeSpec[],
  compRange: RangeSpec | null
): boolean => {
  const checkTo = spec.kind === "task" ? Math.min(spec.to, spec.from + 3) : spec.to
  if (spec.from >= checkTo || overlapsComposition(compRange, spec.from, checkTo)) return true
  if (spec.kind === "quote" || spec.kind === "list") return false
  return isLivePlanSpecBlockedByReplacedRanges(markdownValue, spec.kind, spec.from, checkTo, replacedRanges)
}

const pickItemsByRegions = <T extends DecorationRangeSpec>(
  items: readonly T[],
  targetRegions?: readonly DecorationRangeSpec[]
): readonly T[] => {
  if (!targetRegions) return items
  const indices = collectUniqueSortedIndicesForRegions(items, targetRegions)
  const picked: T[] = new Array(indices.length)
  for (let i = 0; i < indices.length; i += 1) picked[i] = items[indices[i]!]!
  return picked
}

export type DecorationBuildOptions = {
  includeBlocks: boolean
  includeInline: boolean
  disallowMultilineReplace: boolean
}

const DEFAULT_DECORATION_BUILD_OPTIONS: DecorationBuildOptions = {
  includeBlocks: true,
  includeInline: true,
  disallowMultilineReplace: false,
}

export const hasAnyDocBlockWidgets = (blocks: CachedDocBlocksEntry): boolean =>
  blocks.tables.length > 0 ||
  blocks.callouts.length > 0 ||
  blocks.images.length > 0 ||
  blocks.maths.length > 0 ||
  blocks.mermaids.length > 0

export const resolveScopedDecorations = (
  state: EditorState,
  blocks: CachedDocBlocksEntry,
  currentMode: MarkdownEditorSurfaceMode,
  targetRegions?: readonly DecorationRangeSpec[],
  options: DecorationBuildOptions = DEFAULT_DECORATION_BUILD_OPTIONS
): Range<Decoration>[] => {
  const decorations: Range<Decoration>[] = []
  if (!options.includeInline && !hasAnyDocBlockWidgets(blocks)) return decorations
  const { markdownValue, previewEntries, tables, callouts, images, maths, mermaids } = blocks
  const selections = currentMode === "reading" ? [] : state.selection.ranges.map(({ from, to }) => ({ from, to }))
  const compRange = resolveCompositionRange(state, currentMode)
  const disableMermaid = state.field(disableMermaidField, false) ?? false

  const filtered = {
    tables: filterEligibleBlockSpecs(pickItemsByRegions(tables, targetRegions), selections, compRange),
    callouts: filterDisjointPreorderItems(filterEligibleBlockSpecs(pickItemsByRegions(callouts, targetRegions), selections, compRange)),
    images: filterEligibleBlockSpecs(pickItemsByRegions(images, targetRegions), selections, compRange),
    maths: filterEligibleBlockSpecs(pickItemsByRegions(maths, targetRegions), selections, compRange),
    mermaids: disableMermaid ? [] : filterEligibleBlockSpecs(pickItemsByRegions(mermaids, targetRegions), selections, compRange),
  }
  filtered.tables = filterItemsOutsideSortedRanges(filtered.tables, filtered.callouts)
  filtered.mermaids = filterItemsOutsideSortedRanges(filtered.mermaids, filtered.callouts)
  const outerBlockRanges = sortRanges([...filtered.tables, ...filtered.callouts, ...filtered.mermaids])
  filtered.images = filterDisjointPreorderItems(filterItemsOutsideSortedRanges(filtered.images, outerBlockRanges))
  const nonMathRanges = sortRanges([...outerBlockRanges, ...filtered.images])
  filtered.maths = filterItemsOutsideSortedRanges(filtered.maths, nonMathRanges)

  if (options.includeInline) {
    const replacedRanges = sortRanges([...nonMathRanges, ...filtered.maths])
    const multiLineMaths = filtered.maths.filter((m) => hasNewlineBetween(markdownValue, m.from, m.to))
    const blockOrMultiLineReplaced = sortRanges([...nonMathRanges, ...multiLineMaths])

    const scopedEntries = pickItemsByRegions(previewEntries, targetRegions)
    const plan = resolveMarkdownLivePreviewPlanFromEntries(scopedEntries, selections, false, currentMode)
    const ctx: PlanSpecDecorationContext = {
      state, markdownValue, selections, decorations,
      styledHeadingLineStarts: new Set<number>(),
      styledCodeFenceLineStarts: new Set<number>(),
      disallowMultilineReplace: options.disallowMultilineReplace,
      isComposing: state.field(compositionField, false) ?? false,
    }
    for (const spec of plan) {
      if (!isPlanSpecSkipped(markdownValue, spec, replacedRanges, compRange)) {
        appendSinglePlanSpecDecoration(spec, ctx, blockOrMultiLineReplaced)
      }
    }
  }

  if (options.includeBlocks) {
    appendBlockWidgetDecorations(decorations, filtered, state.field(editorLanguageField, false) ?? "ko")
  }
  return decorations
}

export const buildDecorations = (
  state: EditorState,
  visibleRanges?: readonly DecorationRangeSpec[]
): DecorationSet => {
  const currentMode = state.field(editorModeField, false) ?? "live"
  if (currentMode === "source" || (visibleRanges && visibleRanges.length === 0)) return Decoration.none
  const blocks = getCachedDocBlocks(state)
  return Decoration.set(resolveScopedDecorations(state, blocks, currentMode, visibleRanges), true)
}

export const hasRelevantDecorationEffect = (effects: readonly StateEffect<unknown>[]): boolean =>
  effects.some(
    (effect) =>
      effect.is(setComposition) || (effect.is(setPointerSelecting) && !effect.value) ||
      effect.is(setEditorMode) || effect.is(setDisableMermaid) || effect.is(setEditorLanguage)
  )

export const canReuseSelectionDecorations = (startState: EditorState, nextState: EditorState): boolean => {
  if ((nextState.field(editorModeField, false) ?? "live") === "reading") return true
  const isComposing =
    (nextState.field(compositionField, false) ?? false) || (startState.field(compositionField, false) ?? false)
  if (isComposing) return false
  return haveSameActiveWatchHits(
    getCachedDocBlocks(nextState).activeWatchRanges,
    startState.selection.ranges,
    nextState.selection.ranges
  )
}

export type ScopedDecorationResolver = (
  state: EditorState,
  blocks: CachedDocBlocksEntry,
  currentMode: MarkdownEditorSurfaceMode,
  dirtyRegions: readonly DecorationRangeSpec[]
) => Range<Decoration>[]

export const tryIncrementalDecorationSetUpdate = (
  decorations: DecorationSet,
  transaction: Parameters<Parameters<typeof StateField.define<DecorationSet>>[0]["update"]>[1],
  treeChanged: boolean,
  resolveScope: ScopedDecorationResolver
): DecorationSet | null => {
  if (!transaction.docChanged && treeChanged) return null
  const prevMode = transaction.startState.field(editorModeField, false) ?? "live"
  const nextMode = transaction.state.field(editorModeField, false) ?? "live"
  if (!isLivePreviewSurfaceMode(prevMode) || !isLivePreviewSurfaceMode(nextMode)) return null
  if (
    (transaction.startState.field(compositionField, false) ?? false) ||
    (transaction.state.field(compositionField, false) ?? false) ||
    (transaction.startState.field(disableMermaidField, false) ?? false) !==
      (transaction.state.field(disableMermaidField, false) ?? false)
  ) {
    return null
  }
  const prevBlocks = transaction.docChanged ? getCachedDocBlocksIfReady(transaction.startState) : null
  if (transaction.docChanged && !prevBlocks) return null

  const nextBlocks = getCachedDocBlocks(transaction.state)
  const dirtyRegions = computeDirtyRegionsForTransaction(
    transaction.state,
    syntaxTree(transaction.startState),
    syntaxTree(transaction.state),
    transaction.changes,
    transaction.docChanged,
    transaction.startState.selection.ranges,
    transaction.state.selection.ranges,
    nextBlocks.blockGroups,
    prevBlocks ? prevBlocks.blockGroups : null
  )
  if (dirtyRegions === null) return null
  if (dirtyRegions.length === 0) {
    return transaction.docChanged ? decorations.map(transaction.changes) : decorations
  }
  const mapped = transaction.docChanged ? decorations.map(transaction.changes) : decorations
  const replacementDecos = resolveScope(transaction.state, nextBlocks, nextMode, dirtyRegions)
  if (mapped.size === 0 && replacementDecos.length === 0) return mapped
  return mapped.update({
    filterFrom: dirtyRegions[0]!.from,
    filterTo: dirtyRegions[dirtyRegions.length - 1]!.to,
    filter: (from, to) => !isRangeCoveredBySortedRegions(dirtyRegions, from, to),
    add: replacementDecos,
    sort: true,
  })
}

export const decorationField = StateField.define<DecorationSet>({
  create: (state) => buildDecorations(state),
  update: (decorations, transaction) => {
    if ((transaction.state.field(pointerSelectingField, false) ?? false) && !transaction.docChanged) {
      return decorations.map(transaction.changes)
    }
    const hasRelevantEffect = hasRelevantDecorationEffect(transaction.effects)
    const treeChanged = syntaxTree(transaction.startState) !== syntaxTree(transaction.state)
    if (!transaction.docChanged && !treeChanged && !hasRelevantEffect) {
      if (!transaction.selection || canReuseSelectionDecorations(transaction.startState, transaction.state)) {
        return decorations
      }
    }
    if (!transaction.docChanged && !transaction.selection && !treeChanged && !hasRelevantEffect) {
      return decorations.map(transaction.changes)
    }
    const incremental = !hasRelevantEffect
      ? tryIncrementalDecorationSetUpdate(decorations, transaction, treeChanged, resolveScopedDecorations)
      : null
    return incremental ?? buildDecorations(transaction.state)
  },
  provide: (field) => EditorView.decorations.from(field),
})
