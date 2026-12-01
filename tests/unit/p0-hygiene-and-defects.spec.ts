import { expect, test } from "@playwright/test"
import { readFileSync } from "node:fs"
import path from "node:path"
import type { GetServerSidePropsContext } from "next"
import { CONFIG } from "../../site.config"
import { planBubbleLinkApply } from "../../src/components/markdown-editor/MarkdownEditorBubbleLinkPopover"
import {
  findMarkdownLinkAtOffset,
  matchesSuppressedLinkSelection,
} from "../../src/components/markdown-editor/markdownEditorLinkUtils"
import { buildContentSecurityPolicy } from "../../src/libs/security/contentSecurityPolicy"
import { openImageLightboxOverlay } from "../../src/libs/markdown/imageLightboxOverlay"
import { openMermaidOverlay } from "../../src/libs/markdown/mermaidRuntimeOverlay"
import { inferLinkProvider } from "../../src/libs/unfurl/extractMeta"
import { createFeedServerSideProps } from "../../src/pages/feed"
import { zIndexes } from "../../src/styles/zIndexes"

const repoRoot = path.resolve(__dirname, "../..")
const readRepoFile = (relPath: string) => readFileSync(path.join(repoRoot, relPath), "utf8")

test.describe("P0 hygiene, tokens, z-index and RSS feed contracts", () => {
  test("Global styles define --aq-font-mono and --font-mono and editor/renderer unify monospace stacks", () => {
    const globalSource = readRepoFile("src/layouts/RootLayout/ThemeProvider/Global/index.tsx")
    expect(globalSource).toContain("--aq-font-mono:")
    expect(globalSource).toContain("--font-mono: var(--aq-font-mono);")
    expect(globalSource).toContain("font-family: var(--aq-font-mono);")

    for (const relPath of [
      "src/design-system/tokens.ts",
      "src/components/markdown-editor/MarkdownEditor.styles.ts",
      "src/components/markdown-editor/MarkdownEditorBlockChrome.styles.ts",
      "src/components/markdown-editor/MarkdownEditorBlockChrome.tsx",
      "src/components/markdown-editor/MarkdownEditorFindReplace.styles.ts",
      "src/components/markdown-editor/MarkdownEditorSlashMenu.tsx",
      "src/components/markdown-editor/markdownEditorCodeBlockChrome.ts",
      "src/components/markdown-editor/markdownEditorLiveSurfaceCommands.ts",
      "src/components/markdown-editor/markdownEditorLiveTableAndCardTheme.ts",
      "src/libs/markdown/components/MarkdownRendererRootCardStyles.ts",
      "src/libs/markdown/components/MarkdownRendererRootCodeStyles.ts",
      "src/libs/markdown/components/MarkdownRendererRootTableToggleStyles.ts",
      "src/libs/markdown/contentTypography.ts",
      "src/routes/Detail/PostDetail/PostDetailNavigationChrome.tsx",
      "src/routes/Detail/PostDetail/PostDetailSection.styles.ts",
      "src/routes/Detail/PostDetail/PostDetailSeriesCard.tsx",
      "src/routes/Detail/PostDetail/PostHeader.styles.ts",
    ]) {
      const source = readRepoFile(relPath)
      expect(source, relPath).toContain("var(--aq-font-mono)")
      expect(source, relPath).not.toContain("var(--font-mono")
      expect(source, relPath).not.toContain("SFMono-Regular")
    }
  })

  test("imageLightboxOverlay, mermaidRuntimeOverlay and Header synchronize with zIndexes SSOT", () => {
    const headerSource = readRepoFile("src/layouts/RootLayout/Header/index.tsx")
    expect(headerSource).toContain('from "src/styles/zIndexes"')
    expect(headerSource).toContain("z-index: ${zIndexes.header};")
    expect(headerSource).not.toContain("z-index: 50;")

    const origDocDescriptor = Object.getOwnPropertyDescriptor(globalThis, "document")
    const appended: Array<{ style: Record<string, unknown>; remove: () => void }> = []
    const makeStyle = (): Record<string, unknown> => ({
      setProperty: () => undefined,
      getPropertyValue: () => "",
      removeProperty: () => "",
    })
    const makeNode = () => {
      const attrs = new Map<string, string>()
      const node: Record<string, unknown> = {
        className: "",
        dataset: {} as Record<string, string>,
        style: makeStyle(),
        children: [] as unknown[],
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        getAttribute: (k: string) => attrs.get(k) ?? null,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
        appendChild: (child: unknown) => {
          ;(node.children as unknown[]).push(child)
          return child
        },
        querySelector: () => null,
        querySelectorAll: () => [],
        focus: () => undefined,
        remove: () => {
          const idx = appended.indexOf(node as never)
          if (idx >= 0) appended.splice(idx, 1)
        },
      }
      return node
    }

    try {
      Object.defineProperty(globalThis, "document", {
        configurable: true,
        writable: true,
        value: {
          activeElement: null,
          documentElement: { style: makeStyle() },
          body: {
            style: makeStyle(),
            appendChild: (node: { style: Record<string, unknown>; remove: () => void }) => {
              appended.push(node)
              return node
            },
          },
          createElement: () => makeNode(),
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
        },
      })

      const closeLightbox = openImageLightboxOverlay({
        src: "https://cdn.aquilaxk.site/sample.png",
        alt: "Sample diagram",
      })
      expect(appended).toHaveLength(1)
      expect(appended[0].style.zIndex).toBe(String(zIndexes.lightbox))
      expect(Number(appended[0].style.zIndex)).toBeGreaterThan(zIndexes.publishModal)
      expect(Number(appended[0].style.zIndex)).toBeGreaterThan(zIndexes.editorGuide)
      closeLightbox?.()
      expect(appended).toHaveLength(0)

      const closeMermaid = openMermaidOverlay(
        '<svg viewBox="0 0 100 40"><rect width="100" height="40" /></svg>',
        null,
        "graph LR\nA-->B"
      )
      expect(appended).toHaveLength(1)
      expect(appended[0].style.zIndex).toBe(String(zIndexes.lightbox))
      expect(Number(appended[0].style.zIndex)).toBeGreaterThan(zIndexes.publishModal)
      expect(Number(appended[0].style.zIndex)).toBeGreaterThan(zIndexes.editorGuide)
      closeMermaid?.()
      expect(appended).toHaveLength(0)
    } finally {
      if (origDocDescriptor) {
        Object.defineProperty(globalThis, "document", origDocDescriptor)
      } else {
        delete (globalThis as Record<string, unknown>).document
      }
    }
  })

  test("Footer uses plain anchor for /feed and /feed rejects company/product hosts with 404", async () => {
    const footerSource = readRepoFile("src/routes/Feed/Footer.tsx")
    expect(footerSource).toContain('<a href="/feed"')
    expect(footerSource).not.toContain('<Link href="/feed"')

    const companyHost = CONFIG.surfaces.company.url.replace(/^https?:\/\//, "")
    const productHost = CONFIG.surfaces.product.url.replace(/^https?:\/\//, "")
    const blogHost = CONFIG.link.replace(/^https?:\/\//, "")

    for (const blockedHost of [
      companyHost,
      `${companyHost}:443`,
      `${companyHost}.`,
      `${companyHost}.:443`,
      productHost,
      `${productHost}:443`,
      `${productHost}.`,
      `${productHost}, edge.internal`,
    ]) {
      let called = false
      const getServerSideProps = createFeedServerSideProps(async () => {
        called = true
        return { posts: [], totalCount: 0, pageNumber: 1, pageSize: 50, hasMore: false }
      })
      const result = await getServerSideProps({
        req: { headers: { host: blockedHost } },
        res: {
          statusCode: 0,
          setHeader: () => undefined,
          write: () => undefined,
          end: () => undefined,
        },
      } as unknown as GetServerSidePropsContext)
      expect(result).toEqual({ notFound: true })
      expect(called).toBe(false)
    }

    const chunks: string[] = []
    const res = {
      statusCode: 0,
      setHeader: () => undefined,
      write: (chunk: string) => chunks.push(chunk),
      end: () => undefined,
    }
    const allowedGssp = createFeedServerSideProps(async () => ({
      posts: [],
      totalCount: 0,
      pageNumber: 1,
      pageSize: 50,
      hasMore: false,
    }))
    await allowedGssp({
      req: { headers: { host: blogHost } },
      res,
    } as unknown as GetServerSidePropsContext)
    expect(res.statusCode).toBe(200)
    expect(chunks.join("")).toContain("<rss")
  })

  test("CSP omits legacy external image hosts and inferLinkProvider keeps embed/code providers with generic fallback", () => {
    const csp = buildContentSecurityPolicy({ includeUnsafeEval: false })
    expect(csp).not.toContain("s3-us-west-2.amazonaws.com")
    expect(csp).toContain("https://*.aquilaxk.site")
    expect(csp).toContain("https://avatars.githubusercontent.com")

    expect(inferLinkProvider("https://github.com/AquilaXk/aquila-blog")).toBe("GitHub")
    expect(inferLinkProvider("https://youtu.be/dQw4w9WgXcQ")).toBe("YouTube")
    expect(inferLinkProvider("https://docs.example.org/guide")).toBe("Docs.Example.Org")
    expect(inferLinkProvider("not-a-url")).toBe("")
  })

  test("matchesSuppressedLinkSelection prevents immediate link popover reopen at applied link end offset", () => {
    const initial = "TargetWord and more."
    const applied = planBubbleLinkApply(initial, { from: 0, to: "TargetWord".length }, "example.com/guide", "ko")
    expect(applied.ok).toBe(true)
    if (!applied.ok) return

    const nextValue = `${applied.plan.replacement}${initial.slice(applied.plan.rangeEnd)}`
    expect(nextValue).toBe("[TargetWord](https://example.com/guide) and more.")
    expect(applied.plan.selectionStart).toBe(applied.plan.selectionEnd)

    const linkAtEnd = findMarkdownLinkAtOffset(nextValue, applied.plan.selectionStart)
    expect(linkAtEnd).not.toBeNull()
    expect(linkAtEnd?.to).toBe(applied.plan.selectionStart)

    const suppressed = { from: applied.plan.selectionStart, to: applied.plan.selectionEnd }
    expect(matchesSuppressedLinkSelection(suppressed, applied.plan.selectionStart, applied.plan.selectionEnd)).toBe(true)
    expect(matchesSuppressedLinkSelection(suppressed, applied.plan.selectionStart - 1, applied.plan.selectionEnd - 1)).toBe(false)
    expect(matchesSuppressedLinkSelection(null, applied.plan.selectionStart, applied.plan.selectionEnd)).toBe(false)
  })
})
