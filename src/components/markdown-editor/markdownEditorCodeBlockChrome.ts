import { EditorView, WidgetType } from "@codemirror/view"
import { copyTextToClipboard } from "src/libs/clipboard"
import type { SiteLanguage } from "src/libs/language"
import { CODE_BLOCK_LANGUAGE_OPTIONS } from "./markdownEditorCodeLanguages"
import { resolveEditorViewLanguage } from "./markdownEditorLanguageState"
import { EDITOR_SYNTAX_COLORS } from "./markdownEditorSyntaxThemeTokens"
import { getCodeChromeLabels } from "./markdownEditorWidgetLabels"

export const LIVE_CODE_HEADER_STYLES = `
  .cm-live-code-fence-open.cm-live-code-has-header {
    display: block;
    width: 100%;
    box-sizing: border-box;
    min-height: 36px;
    padding: 6px 14px;
    background: ${EDITOR_SYNTAX_COLORS.codeLangBadgeSurface};
    border-bottom: 1px solid ${EDITOR_SYNTAX_COLORS.codeBlockLineBorder};
  }
  .cm-live-code-fence-open.cm-live-code-has-header .cm-widgetBuffer,
  .cm-live-code-fence-open.cm-live-code-has-header > span[contenteditable="false"]:empty {
    display: none;
  }
  .cm-live-code-fence-open.cm-live-code-has-header .cm-live-fenced-code {
    display: block;
    width: 100%;
  }
  .cm-live-code-header {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-width: 0;
  }
  .cm-live-code-header-left,
  .cm-live-code-header-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
  }
  .cm-live-code-lang-label {
    color: ${EDITOR_SYNTAX_COLORS.codeBlockLineMuted};
    font: 700 10px/1 var(--aq-font-mono);
    letter-spacing: 0.06em;
    text-transform: uppercase;
    user-select: none;
  }
  .cm-live-code-lang-select,
  .cm-live-code-copy-btn {
    box-sizing: border-box;
    height: 24px;
    padding: 0 8px;
    border-radius: 5px;
    border: 1px solid ${EDITOR_SYNTAX_COLORS.codeLangBadgeBorder};
    background: ${EDITOR_SYNTAX_COLORS.codeBlockLineSurface};
    color: ${EDITOR_SYNTAX_COLORS.codeLangBadgeText};
    font: 600 11px/1.2 var(--aq-font-mono);
    cursor: pointer;
    transition: border-color 0.15s ease, color 0.15s ease;
  }
  .cm-live-code-copy-btn[data-copied="true"] {
    color: ${EDITOR_SYNTAX_COLORS.codeTokString};
    border-color: ${EDITOR_SYNTAX_COLORS.codeTokString};
  }
  .cm-live-code-lang-select:focus-visible,
  .cm-live-code-copy-btn:focus-visible {
    outline: 2px solid ${EDITOR_SYNTAX_COLORS.codeBlockCursor};
    outline-offset: 1px;
  }
  @media (pointer: coarse) {
    .cm-live-code-lang-select,
    .cm-live-code-copy-btn {
      min-width: 44px;
      min-height: 44px;
      height: auto;
      padding: 0 12px;
      font-size: 12px;
    }
    .cm-live-code-lang-select {
      font-size: 1rem;
      max-width: 100%;
      text-overflow: ellipsis;
    }
  }
`

const resolveOpenLineFromDom = (view: EditorView, el: HTMLElement, fallbackFrom: number) => {
  let pos = fallbackFrom
  try {
    const domPos = view.posAtDOM(el)
    if (typeof domPos === "number" && domPos >= 0) pos = domPos
  } catch {
    // fallbackFrom 사용
  }
  return view.state.doc.lineAt(Math.min(pos, view.state.doc.length))
}

const updateFenceLineLanguage = (view: EditorView, el: HTMLElement, fallbackFrom: number, nextLanguage: string) => {
  if (!view.state.facet(EditorView.editable)) return
  const openLine = resolveOpenLineFromDom(view, el, fallbackFrom)
  const match = /^( {0,3})(`{3,}|~{3,})([^\r\n]*)$/.exec(openLine.text)
  if (!match) return
  const indent = match[1] ?? ""
  const fence = match[2] ?? "```"
  const cleanLang = nextLanguage.trim().toLowerCase()
  const replacement = `${indent}${fence}${cleanLang}`
  if (replacement === openLine.text) return
  view.dispatch({
    changes: { from: openLine.from, to: openLine.to, insert: replacement },
  })
}

const extractCodeBlockBodyText = (view: EditorView, el: HTMLElement, fallbackFrom: number): string => {
  const openLine = resolveOpenLineFromDom(view, el, fallbackFrom)
  const openMatch = /^( {0,3})(`{3,}|~{3,})/.exec(openLine.text)
  if (!openMatch) return ""
  const fenceChar = openMatch[2]?.[0] ?? "`"
  const fenceLen = openMatch[2]?.length ?? 3
  const lines: string[] = []
  for (let lineNo = openLine.number + 1; lineNo <= view.state.doc.lines; lineNo += 1) {
    const line = view.state.doc.line(lineNo)
    const closeMatch = /^( {0,3})(`{3,}|~{3,})\s*$/.exec(line.text)
    if (closeMatch && closeMatch[2]?.[0] === fenceChar && (closeMatch[2]?.length ?? 0) >= fenceLen) {
      break
    }
    lines.push(line.text)
  }
  return lines.join("\n")
}

export class MarkdownCodeBlockHeaderWidget extends WidgetType {
  constructor(
    private readonly language: string,
    private readonly openFrom: number,
    private readonly uiLanguage: SiteLanguage = "ko"
  ) {
    super()
  }

  eq(other: MarkdownCodeBlockHeaderWidget) {
    return other.language === this.language && other.uiLanguage === this.uiLanguage
  }

  toDOM(view: EditorView) {
    const uiLang = resolveEditorViewLanguage(view, this.uiLanguage)
    const labels = getCodeChromeLabels(uiLang)
    const root = document.createElement("span")
    root.className = "cm-live-code-header"
    root.dataset.testid = "cm-live-code-header"
    root.setAttribute("contenteditable", "false")

    const leftGroup = document.createElement("span")
    leftGroup.className = "cm-live-code-header-left"

    const langLabel = document.createElement("span")
    langLabel.className = "cm-live-code-lang-label"
    langLabel.textContent = uiLang === "en" ? "CODE" : "코드"

    const normalizedLang = this.language.trim().toLowerCase()
    const select = document.createElement("select")
    select.className = "cm-live-code-lang-select"
    select.setAttribute("aria-label", labels.languageAria)
    let hasCurrent = normalizedLang === ""

    for (const optionSpec of CODE_BLOCK_LANGUAGE_OPTIONS) {
      const option = document.createElement("option")
      option.value = optionSpec.value
      option.textContent = optionSpec.label
      if (optionSpec.value === normalizedLang) hasCurrent = true
      select.appendChild(option)
    }
    if (!hasCurrent && normalizedLang) {
      const customOption = document.createElement("option")
      customOption.value = normalizedLang
      customOption.textContent = normalizedLang
      select.appendChild(customOption)
    }
    select.value = normalizedLang

    const editable = view.state.facet(EditorView.editable)
    select.disabled = !editable
    for (const evName of ["mousedown", "pointerdown", "click"] as const) {
      select.addEventListener(evName, (event) => event.stopPropagation())
    }
    select.addEventListener("change", () => {
      updateFenceLineLanguage(view, root, this.openFrom, select.value)
    })

    const rightGroup = document.createElement("span")
    rightGroup.className = "cm-live-code-header-right"

    const copyBtn = document.createElement("button")
    copyBtn.type = "button"
    copyBtn.className = "cm-live-code-copy-btn"
    copyBtn.textContent = labels.copyText
    copyBtn.setAttribute("aria-label", labels.copyAria)
    for (const evName of ["mousedown", "pointerdown"] as const) {
      copyBtn.addEventListener(evName, (event) => {
        event.preventDefault()
        event.stopPropagation()
      })
    }
    let copiedTimer: ReturnType<typeof setTimeout> | null = null
    copyBtn.addEventListener("click", (event) => {
      event.preventDefault()
      event.stopPropagation()
      const code = extractCodeBlockBodyText(view, root, this.openFrom)
      void copyTextToClipboard(code).then((ok) => {
        if (!ok) return
        copyBtn.textContent = labels.copiedText
        copyBtn.dataset.copied = "true"
        if (copiedTimer) clearTimeout(copiedTimer)
        copiedTimer = setTimeout(() => {
          copyBtn.textContent = labels.copyText
          delete copyBtn.dataset.copied
        }, 1400)
      })
    })

    leftGroup.appendChild(langLabel)
    leftGroup.appendChild(select)
    rightGroup.appendChild(copyBtn)
    root.appendChild(leftGroup)
    root.appendChild(rightGroup)
    return root
  }

  ignoreEvent(event: Event) {
    return event.type !== "keydown"
  }
}
