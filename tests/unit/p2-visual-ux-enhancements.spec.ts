import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { createElement, type ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ThemeProvider } from "@emotion/react"
import { expect, test } from "@playwright/test"
import { materializePlaywrightJsx } from "./helpers/materializePlaywrightJsx"
import { LanguageProvider } from "../../src/libs/language"
import { createTheme } from "../../src/styles/theme"
import PrettyCodeBlock from "../../src/libs/markdown/components/PrettyCodeBlock"
import { MarkdownFootnoteReferenceLink } from "../../src/libs/markdown/MarkdownRendererFootnotes"
import {
  hasPrismLanguageLoaded,
  isPrismLanguageLoadable,
} from "../../src/libs/markdown/prismRuntime"
import { ConfirmDialog } from "../../src/design-system/ConfirmDialog"
import { EditorStudioGuideModal } from "../../src/routes/Admin/EditorStudioGuideModal"
import {
  CLOUD_BULK_DOWNLOAD_LIMIT,
  resolveCloudBulkDownloadPlan,
} from "../../src/routes/Admin/AdminCloudWorkspaceModel"
import type { CloudFile } from "../../src/apis/backend/cloud"

const REPO_ROOT = path.resolve(__dirname, "../..")
const readRepoFile = (relPath: string) => readFileSync(path.join(REPO_ROOT, relPath), "utf8")
const lightTheme = createTheme({ scheme: "light" })
const renderStatic = (node: unknown) =>
  renderToStaticMarkup(materializePlaywrightJsx(node) as ReactElement)

const hexToRgb = (hex: string): [number, number, number] => {
  const num = Number.parseInt(hex.slice(1), 16)
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255]
}

const blendRgb = (
  bg: [number, number, number],
  fg: [number, number, number],
  alpha: number
): [number, number, number] => [
  bg[0] * (1 - alpha) + fg[0] * alpha,
  bg[1] * (1 - alpha) + fg[1] * alpha,
  bg[2] * (1 - alpha) + fg[2] * alpha,
]

const relativeLuminance = ([r, g, b]: [number, number, number]) => {
  const linearize = (channel: number) => {
    const v = channel / 255
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b)
}

const contrastRatio = (fgHex: string, bgRgb: [number, number, number]) => {
  const l1 = relativeLuminance(hexToRgb(fgHex))
  const l2 = relativeLuminance(bgRgb)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

test.describe("P2 Visual & UX enhancements unit contract", () => {
  test("1. Code block styles remove dead rehype-pretty-code/shiki CSS and pass WCAG AA across line states", () => {
    const codeStyles = readRepoFile("src/libs/markdown/components/MarkdownRendererRootCodeStyles.ts")
    expect(codeStyles).not.toContain("data-rehype-pretty-code-figure")
    expect(codeStyles).not.toContain("--shiki-light")
    expect(codeStyles).toContain('data-highlight-state="pending"')
    expect(codeStyles).toContain('data-highlight-state="ready"')

    const baseBg = hexToRgb("#0f1728")
    const diffAddBg = blendRgb(baseBg, [34, 197, 94], 0.16)
    const diffRemoveBg = blendRgb(baseBg, [239, 68, 68], 0.16)
    const hexMatches = Array.from(
      codeStyles.matchAll(/(?<![-\w])color:\s*(#[0-9a-fA-F]{6})\b/g),
      (match) => match[1]!
    ).filter((hex) => hex.toLowerCase() !== "#b42318")
    expect(hexMatches.length).toBeGreaterThanOrEqual(10)
    for (const fgHex of hexMatches) {
      if (fgHex.toLowerCase() === "#4ade80" || fgHex.toLowerCase() === "#f87171") continue
      expect(contrastRatio(fgHex, baseBg), `${fgHex} on base`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(fgHex, diffAddBg), `${fgHex} on diffAdd`).toBeGreaterThanOrEqual(4.5)
      expect(contrastRatio(fgHex, diffRemoveBg), `${fgHex} on diffRemove`).toBeGreaterThanOrEqual(4.5)
    }

    expect(isPrismLanguageLoadable("rust")).toBe(true)
    expect(isPrismLanguageLoadable("solidity")).toBe(true)
    expect(isPrismLanguageLoadable("ts")).toBe(true)
    expect(isPrismLanguageLoadable("text")).toBe(false)
    expect(hasPrismLanguageLoaded("ts")).toBe(true)
    expect(hasPrismLanguageLoaded("solidity")).toBe(false)

    const pendingMarkup = renderStatic(
      createElement(LanguageProvider, {
        initialLanguage: "ko",
        children: createElement(PrettyCodeBlock, {
          language: "rust",
          rawCode: "fn main() {}",
          highlightState: "pending",
          preElement: createElement("pre", null, createElement("code", null, "fn main() {}")),
        }),
      })
    )
    expect(pendingMarkup).toContain('data-highlight-state="pending"')
    expect(pendingMarkup).toContain("--aq-code-gutter-width")
  })

  test("2. Print stylesheets & Footnote native Popover API + Anchor Positioning @supports gate", () => {
    const globalSource = readRepoFile("src/layouts/RootLayout/ThemeProvider/Global/index.tsx")
    const postDetailStyles = readRepoFile("src/routes/Detail/PostDetail/PostDetail.styles.ts")
    const baseStyles = readRepoFile("src/libs/markdown/components/MarkdownRendererRootBaseStyles.ts")
    const codeStyles = readRepoFile("src/libs/markdown/components/MarkdownRendererRootCodeStyles.ts")

    expect(globalSource).toContain("@media print")
    expect(postDetailStyles).toContain("@media print")
    expect(baseStyles).toContain("@media print")
    expect(codeStyles).toContain("@media print")

    expect(baseStyles).toContain('a[href^="http"]')
    expect(baseStyles).toContain("break-inside: avoid")
    expect(baseStyles).toContain("break-after: avoid")
    expect(codeStyles).toContain("max-height: none")
    expect(codeStyles).toContain("white-space: pre-wrap")

    expect(baseStyles).toContain("@supports (position-area: block-start)")
    expect(baseStyles).toContain("@supports not (position-area: block-start)")
    expect(baseStyles).toContain(":is(:popover-open, .\\:popover-open)")
    expect(baseStyles).toContain("inset: auto 1rem 1rem 1rem")

    const footnoteHtmlKo = renderStatic(
      createElement(LanguageProvider, {
        initialLanguage: "ko",
        children: createElement(MarkdownFootnoteReferenceLink, {
          href: "#aq-footnote-1",
          title: "aq-footnote:10:0:aq-footnote-ref-1-1",
          marker: "aq-footnote:10:0",
          footnotes: [
            {
              identifier: "note",
              number: 1,
              targetId: "aq-footnote-1",
              referenceIds: ["aq-footnote-ref-1-1"],
              content: "각주 미리보기 본문입니다.",
            },
          ],
          children: "1",
        }),
      })
    )
    expect(footnoteHtmlKo).toContain('popover="auto"')
    expect(footnoteHtmlKo).toContain('role="note"')
    expect(footnoteHtmlKo).not.toContain('role="tooltip"')
    expect(footnoteHtmlKo).toContain("각주 본문으로 이동")
    expect(footnoteHtmlKo).toContain("data-footnote-ref")

    const describedByKo = footnoteHtmlKo.match(/aria-describedby="([^"]+)"/)?.[1] ?? ""
    const popoverContainerIdKo = footnoteHtmlKo.match(/id="([^"]+)"[^>]*class="aq-footnote-popover"/)?.[1] ?? ""
    const popoverTextMatchKo = footnoteHtmlKo.match(
      /<span id="([^"]+)" class="aq-footnote-popover-text">([^<]*)<\/span>/
    )
    expect(describedByKo).not.toBe("")
    expect(popoverContainerIdKo).not.toBe("")
    expect(popoverTextMatchKo?.[1]).toBe(describedByKo)
    expect(popoverContainerIdKo).not.toBe(describedByKo)
    expect(popoverTextMatchKo?.[2]).toBe("각주 미리보기 본문입니다.")
    expect(popoverTextMatchKo?.[2]).not.toContain("각주 본문으로 이동")

    const footnoteHtmlEn = renderStatic(
      createElement(LanguageProvider, {
        initialLanguage: "en",
        children: createElement(MarkdownFootnoteReferenceLink, {
          href: "#aq-footnote-1",
          title: "aq-footnote:10:0:aq-footnote-ref-1-1",
          marker: "aq-footnote:10:0",
          footnotes: [
            {
              identifier: "note",
              number: 1,
              targetId: "aq-footnote-1",
              referenceIds: ["aq-footnote-ref-1-1"],
              content: "Footnote preview body.",
            },
          ],
          children: "1",
        }),
      })
    )
    expect(footnoteHtmlEn).toContain('role="note"')
    expect(footnoteHtmlEn).toContain("Jump to footnote")
    const describedByEn = footnoteHtmlEn.match(/aria-describedby="([^"]+)"/)?.[1] ?? ""
    const popoverTextMatchEn = footnoteHtmlEn.match(
      /<span id="([^"]+)" class="aq-footnote-popover-text">([^<]*)<\/span>/
    )
    expect(popoverTextMatchEn?.[1]).toBe(describedByEn)
    expect(popoverTextMatchEn?.[2]).toBe("Footnote preview body.")
    expect(popoverTextMatchEn?.[2]).not.toContain("Jump to footnote")

    const richFootnoteHtml = renderStatic(
      createElement(LanguageProvider, {
        initialLanguage: "ko",
        children: createElement(MarkdownFootnoteReferenceLink, {
          href: "#aq-footnote-2",
          title: "aq-footnote:20:0:aq-footnote-ref-2-1",
          marker: "aq-footnote:20:0",
          footnotes: [
            {
              identifier: "rich",
              number: 2,
              targetId: "aq-footnote-2",
              referenceIds: ["aq-footnote-ref-2-1"],
              content: "**강조** [참고 링크](https://example.com) 및 `DEL` 호출",
            },
          ],
          children: "2",
        }),
      })
    )
    const describedByRich = richFootnoteHtml.match(/aria-describedby="([^"]+)"/)?.[1] ?? ""
    const richTextMatch = richFootnoteHtml.match(
      /<span id="([^"]+)" class="aq-footnote-popover-text">([^<]*)<\/span>/
    )
    expect(richFootnoteHtml).toContain('role="note"')
    expect(richTextMatch?.[1]).toBe(describedByRich)
    expect(richTextMatch?.[2]).toBe("강조 참고 링크 및 DEL 호출")
    expect(richTextMatch?.[2]).not.toContain("각주 본문으로 이동")
  })

  test("3. Editor Studio code header, HUD dividers, synced shortcuts, mobile handles, and cloud 10-item limit notice", () => {
    const codeChromeSource = readRepoFile("src/components/markdown-editor/markdownEditorCodeBlockChrome.ts")
    const statusHudSource = readRepoFile("src/routes/Admin/EditorStudioDedicatedOutlineAndHud.tsx")
    const panelPartsSource = readRepoFile("src/routes/Admin/EditorStudioDedicatedPanelParts.tsx")
    const blockChromeSource = readRepoFile("src/components/markdown-editor/MarkdownEditorBlockChrome.tsx")

    expect(codeChromeSource).toContain("justify-content: space-between")
    expect(codeChromeSource).toContain("flex-wrap: wrap;")
    expect(codeChromeSource).toContain("min-height: 44px")
    expect(codeChromeSource).toContain("font: 600 11px/1.2 var(--aq-font-mono);")
    const coarseBlock = codeChromeSource.match(/@media\s*\(pointer:\s*coarse\)\s*\{[\s\S]*?\n\s*\}\s*`/)?.[0] ?? ""
    expect(coarseBlock).toContain("min-width: 44px;")
    expect(coarseBlock).toContain("min-height: 44px;")
    expect(coarseBlock).toMatch(
      /\.cm-live-code-lang-select,\s*\.cm-live-code-copy-btn\s*\{[\s\S]*?font-size:\s*12px;[\s\S]*?\}\s*\.cm-live-code-lang-select\s*\{[\s\S]*?font-size:\s*1rem;/
    )
    expect(panelPartsSource).toContain("border-left: 1px solid")
    expect(statusHudSource).toContain("EditorStudioStatusBar")
    expect(blockChromeSource).not.toContain("@media (pointer: coarse) { display: none; }")
    expect(blockChromeSource).not.toContain("@media (max-width: 820px) { display: none; }")
    expect(blockChromeSource).toContain("min-width: 44px")
    expect(blockChromeSource).toContain("min-height: 44px")

    const guideKo = renderStatic(
      createElement(ThemeProvider, {
        theme: lightTheme,
        children: createElement(LanguageProvider, {
          initialLanguage: "ko",
          children: createElement(EditorStudioGuideModal, { onClose: () => {} }),
        }),
      })
    )
    const guideEn = renderStatic(
      createElement(ThemeProvider, {
        theme: lightTheme,
        children: createElement(LanguageProvider, {
          initialLanguage: "en",
          children: createElement(EditorStudioGuideModal, { onClose: () => {} }),
        }),
      })
    )
    for (const shortcut of ["⌘S", "⌘F", "⌘⇧F", "⌘⇧E", "⌘⇧P", "⌘⇧X"]) {
      expect(guideKo).toContain(shortcut)
      expect(guideEn).toContain(shortcut)
    }

    const sampleFiles = Array.from({ length: 12 }, (_, idx) => ({
      id: idx + 1,
      originalFilename: `file-${idx + 1}.png`,
      folderPath: "",
      mediaKind: "IMAGE",
      byteSize: 1024,
      mimeType: "image/png",
      createdAt: "2026-12-01T00:00:00Z",
    })) as unknown as CloudFile[]

    expect(CLOUD_BULK_DOWNLOAD_LIMIT).toBe(10)
    const planKo = resolveCloudBulkDownloadPlan(sampleFiles, "ko")
    expect(planKo.downloadTargets).toHaveLength(10)
    expect(planKo.excludedCount).toBe(2)
    expect(planKo.limitNotice).toContain("10")
    expect(planKo.limitNotice).toContain("2")

    const planEn = resolveCloudBulkDownloadPlan(sampleFiles, "en")
    expect(planEn.downloadTargets).toHaveLength(10)
    expect(planEn.excludedCount).toBe(2)
    expect(planEn.limitNotice).toContain("10")
    expect(planEn.limitNotice).toContain("2")

    const underLimitPlan = resolveCloudBulkDownloadPlan(sampleFiles.slice(0, 5), "ko")
    expect(underLimitPlan.downloadTargets).toHaveLength(5)
    expect(underLimitPlan.excludedCount).toBe(0)
    expect(underLimitPlan.limitNotice).toBeNull()
  })

  test("4. ConfirmDialog, QuickSearchPalette, and EditorStudioGuideModal use native <dialog> without manual trap/role/aria-modal", () => {
    expect(existsSync(path.join(REPO_ROOT, "src/design-system/useNativeModalDialog.ts"))).toBe(true)

    const confirmSource = readRepoFile("src/design-system/ConfirmDialog.tsx")
    const quickSearchSource = readRepoFile("src/components/quick-search/QuickSearchPalette.tsx")
    const quickSearchStyles = readRepoFile("src/components/quick-search/QuickSearchPalette.styles.ts")
    const guideSource = readRepoFile("src/routes/Admin/EditorStudioGuideModal.tsx")

    for (const [name, src] of [
      ["ConfirmDialog", confirmSource],
      ["QuickSearchPalette", quickSearchSource],
      ["EditorStudioGuideModal", guideSource],
    ] as const) {
      expect(src, `${name} should not import useModalFocusTrap`).not.toContain("useModalFocusTrap")
      expect(src, `${name} should not set role="dialog"`).not.toContain('role="dialog"')
      expect(src, `${name} should not set aria-modal`).not.toContain("aria-modal")
      expect(src, `${name} should set closedby="any"`).toContain('closedby: "any"')
    }

    for (const [name, cssSrc] of [
      ["ConfirmDialog", confirmSource],
      ["QuickSearchPalette.styles", quickSearchStyles],
      ["EditorStudioGuideModal", guideSource],
    ] as const) {
      expect(cssSrc, `${name} uses styled.dialog`).toMatch(/styled(?:\.dialog|\("dialog")/)
      expect(cssSrc, `${name} sets overscroll-behavior: contain on :modal`).toContain("overscroll-behavior: contain")
      expect(cssSrc, `${name} sets overflow: hidden on ::backdrop`).toContain("&::backdrop")
    }

    const confirmHtml = renderStatic(
      createElement(ThemeProvider, {
        theme: lightTheme,
        children: createElement(LanguageProvider, {
          initialLanguage: "ko",
          children: createElement(ConfirmDialog, {
            open: true,
            titleId: "cd-title",
            descriptionId: "cd-desc",
            title: "삭제 확인",
            description: "계속할까요?",
            confirmLabel: "삭제하기",
            onConfirm: () => {},
            onCancel: () => {},
          }),
        }),
      })
    )
    expect(confirmHtml).toContain("<dialog")
    expect(confirmHtml).toContain('closedby="any"')
    expect(confirmHtml).not.toContain('role="dialog"')
    expect(confirmHtml).not.toContain("aria-modal")
    expect(confirmHtml).toContain("autofocus")
  })
})
