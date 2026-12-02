import type { ClipboardEventHandler, DragEventHandler, KeyboardEventHandler, MutableRefObject } from "react"
import { copyLineDown, copyLineUp, moveLineDown, moveLineUp } from "@codemirror/commands"
import { EditorView, type KeyBinding } from "@codemirror/view"
import type { SiteLanguage } from "../../libs/language"
import type { MarkdownLiveSelection } from "./markdownEditorLivePreview"
import {
  cycleTaskCommand,
  handleFenceEnter,
  handleFenceShiftEnter,
  selectNextOccurrenceCommand,
} from "./markdownEditorLiveSurfaceCommands"
import type { PlannedTextMutation } from "./markdownEditorTextMutation"

export type MarkdownEditorSnapshot = {
  documentValue: string
  selection: MarkdownLiveSelection
}

export type MarkdownEditorLiveSurfaceProps = {
  value: string
  disabled: boolean
  disableMermaid?: boolean
  mode?: "live" | "source" | "split" | "reading"
  language?: SiteLanguage
  ariaDescription: string
  onToggleViewMode?: () => void
  onChange: (
    value: string,
    editorFocused: boolean,
    options?: { clearUploadError?: boolean }
  ) => void
  onSelectionChange: (
    selection: MarkdownLiveSelection,
    docChanged?: boolean,
    isComposing?: boolean
  ) => void
  onRequestFocusTitle?: () => void
  onKeyDownCapture?: KeyboardEventHandler<HTMLDivElement>
  onPasteCapture?: ClipboardEventHandler<HTMLDivElement>
  onDragOver?: DragEventHandler<HTMLDivElement>
  onDropCapture?: DragEventHandler<HTMLDivElement>
}

export type MarkdownEditorLiveMutationOptions = {
  focus?: boolean
  scrollIntoView?: boolean
  addToHistory?: boolean
  clearUploadError?: boolean
  replaceTransientContent?: boolean
}

export type MarkdownEditorLiveMeasureSpec<T> = {
  key?: string
  read: () => T
  write: (measured: T) => void
}

export type MarkdownEditorLiveSurfaceHandle = {
  applyMutation: (
    plan: PlannedTextMutation,
    options?: MarkdownEditorLiveMutationOptions
  ) => boolean
  focus: (selection?: MarkdownLiveSelection) => void
  readSnapshot: () => MarkdownEditorSnapshot
  posAtCoords: (coords: { x: number; y: number }) => number | null
  coordsAtPos?: (pos: number) => { top: number; bottom: number; left: number; right: number } | null
  requestMeasure?: <T>(spec: MarkdownEditorLiveMeasureSpec<T>) => boolean
  setSelection: (selection: MarkdownLiveSelection) => void
  isCompletionActive?: () => boolean
}

export const buildLiveSurfaceContentAttributes = (
  language: SiteLanguage,
  ariaDescription: string
) => [
  EditorView.contentAttributes.of({
    "aria-label": language === "en" ? "Markdown body" : "Markdown 본문",
    "aria-description": ariaDescription,
    title: ariaDescription,
    "data-testid": "markdown-editor-content",
    spellcheck: "false",
  }),
  EditorView.editorAttributes.of({
    "data-editor-lang": language,
  }),
]

export const createLiveSurfaceCustomKeymaps = (
  onToggleViewModeRef: MutableRefObject<(() => void) | undefined>,
  onRequestFocusTitleRef: MutableRefObject<(() => void) | undefined>
): KeyBinding[] => [
  handleFenceEnter,
  handleFenceShiftEnter,
  {
    key: "Mod-Shift-e",
    run: () => {
      if (onToggleViewModeRef.current) {
        onToggleViewModeRef.current()
        return true
      }
      return false
    },
  },
  { key: "Mod-Enter", run: cycleTaskCommand },
  { key: "Mod-d", run: selectNextOccurrenceCommand },
  { key: "Alt-ArrowUp", run: moveLineUp },
  { key: "Alt-ArrowDown", run: moveLineDown },
  { key: "Shift-Alt-ArrowUp", run: copyLineUp },
  { key: "Shift-Alt-ArrowDown", run: copyLineDown },
  {
    key: "ArrowUp",
    run: (view) => {
      if (view.state.selection.main.empty && view.state.selection.main.from === 0) {
        if (onRequestFocusTitleRef.current) {
          onRequestFocusTitleRef.current()
          return true
        }
      }
      return false
    },
  },
  {
    key: "Backspace",
    run: (view) => {
      if (view.state.selection.main.empty && view.state.selection.main.from === 0) {
        if (onRequestFocusTitleRef.current) {
          onRequestFocusTitleRef.current()
          return true
        }
      }
      return false
    },
  },
]

export const resolveLiveSurfaceCoordsAtPos = (
  view: EditorView | null,
  pos: number
): { top: number; bottom: number; left: number; right: number } | null => {
  if (!view) return null
  const clamped = Math.max(0, Math.min(pos, view.state.doc.length))
  const direct = view.coordsAtPos(clamped)
  if (direct && direct.bottom > direct.top) return direct
  if (clamped >= view.viewport.from && clamped <= view.viewport.to) {
    try {
      const block = view.lineBlockAt(clamped)
      const docTop = view.documentTop
      const contentLeft = view.contentDOM.getBoundingClientRect().left
      if (block.bottom > block.top) {
        return {
          top: docTop + block.top,
          bottom: docTop + block.bottom,
          left: direct?.left ?? contentLeft,
          right: direct?.right ?? contentLeft,
        }
      }
    } catch {
      return direct
    }
  }
  return direct
}
