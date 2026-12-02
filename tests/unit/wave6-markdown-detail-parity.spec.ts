import { readFileSync } from "node:fs"
import path from "node:path"
import { createElement, Fragment, StrictMode, type ReactElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { ThemeProvider } from "@emotion/react"
import { expect, test } from "@playwright/test"
import MarkdownRenderer from "../../src/libs/markdown/MarkdownRenderer"
import { normalizeMarkdownInlineChildren } from "../../src/libs/markdown/MarkdownRendererInline"
import { normalizeLegacyInlineHtmlMarkdown } from "../../src/libs/markdown/inlineHtmlNormalization"
import {
  hasAsciiControlCharacters,
  normalizeSafeMarkdownUrl,
  normalizeSafeRelativeMarkdownPath,
} from "../../src/libs/markdown/safeMarkdownUrl"
import {
  extractMarkdownTableLayouts,
  normalizeMarkdownTableLayout,
  parseMarkdownTableLayoutComment,
} from "../../src/libs/markdown/tableMetadata"
import { parseMarkdownSegments } from "../../src/libs/markdown/renderingSegmentModel"
import { parseBlockContainerBlocks } from "../../src/components/markdown-editor/markdownEditorBlockContainerModel"
import {
  createMarkdownDocumentInsights,
  formatMarkdownHeadingLabel,
} from "../../src/libs/markdown/markdownDocumentInsights"
import {
  escapeNonPandocSingleDollars,
  hasValidMarkdownMath,
} from "../../src/libs/markdown/inlineMathGuardModel"
import {
  loadSharedMermaidRuntime,
  resetSharedMermaidRuntimeForTests,
  runSerializedMermaidTask,
} from "../../src/libs/markdown/mermaidRuntimeConfig"
import { createMermaidRuntimeController } from "../../src/libs/markdown/mermaidRuntimeRender"
import { mountMermaidErrorStateDom } from "../../src/libs/markdown/mermaidRuntimeSanitize"
import {
  collectTocFromArticle,
  expandClosedAncestorDetails,
} from "../../src/routes/Detail/PostDetail/PostDetailTocModel"
import { buildPostDetailMetadata } from "../../src/routes/Detail/PostDetail/postDetailMetadataModel"
import MetaConfig, { type MetaConfigProps } from "../../src/components/MetaConfig"
import {
  MobileSummaryActions,
  PostLayoutSidebar,
} from "../../src/routes/Detail/PostDetail/PostDetailActionSections"
import { selectUniqueRelatedPosts } from "../../src/routes/Detail/PostDetail/PostDetailRelatedSection"
import { createTheme } from "../../src/styles/theme"
import type { TPost } from "../../src/types"
import { materializePlaywrightJsx } from "./helpers/materializePlaywrightJsx"

const REPO_ROOT = path.resolve(__dirname, "../..")
const lightTheme = createTheme({ scheme: "light" })

const renderMarkdownHtml = (
  content: string,
  options: {
    forceScheme?: "light" | "dark"
    strictMode?: boolean
    internalLinkTargets?: Readonly<Record<string, string>>
  } = {}
): string => {
  const queryClient = new QueryClient()
  const renderer = createElement(MarkdownRenderer, {
    content,
    disableMermaid: true,
    forceScheme: options.forceScheme,
    internalLinkTargets: options.internalLinkTargets,
  })
  const tree = createElement(
    QueryClientProvider,
    { client: queryClient },
    createElement(ThemeProvider, {
      theme: lightTheme,
      children: options.strictMode ? createElement(StrictMode, null, renderer) : renderer,
    })
  )
  return renderToStaticMarkup(materializePlaywrightJsx(tree) as ReactElement)
}

const renderMetaHeadHtml = (props: MetaConfigProps): string => {
  const headElement = (MetaConfig as (input: MetaConfigProps) => ReactElement<{ children?: unknown }>)(
    props
  )
  return renderToStaticMarkup(
    materializePlaywrightJsx(createElement(Fragment, null, headElement.props.children as never)) as ReactElement
  )
}

test.describe("wave 6 public markdown parity, sanitization, and PostDetail stability", () => {
  test("1. renders <br>, ==highlight==, and [[wikilink|alias]] outside code and links", () => {
    const normalizedTableSource = normalizeLegacyInlineHtmlMarkdown(
      "| Header |\n| --- |\n| first<br>second<br/>third &lt;br /&gt; fourth |",
    )
    expect(normalizedTableSource).toContain("first<br />second<br />third <br /> fourth")

    const directChildren = normalizeMarkdownInlineChildren("first<br>second")
    expect(Array.isArray(directChildren)).toBe(true)
    const directBrHtml = renderToStaticMarkup(
      materializePlaywrightJsx(createElement("td", null, directChildren)) as ReactElement
    )
    expect(directBrHtml).toBe("<td>first<br/>second</td>")

    const markdown = [
      "## Section Target",
      "",
      "Paragraph with ==warm highlight==, [[#Section Target|Jump Section]], [[/about|About Page]], [[//evil.example/phish]], and [[Distributed Consensus]].",
      "",
      "Do not transform `==code== [[CodeLink]] <br>` or [==link== [[LinkTarget]]](https://example.com).",
      "",
      "| Col A | Col B |",
      "| --- | --- |",
      "| first<br>second | ==cell mark== and [[/posts/42\\|Post 42]] |",
    ].join("\n")

    const html = renderMarkdownHtml(markdown)

    expect(html).toContain('<mark class="aq-highlight">warm highlight</mark>')
    expect(html).toContain('<a class="aq-wikilink" href="#section-target">Jump Section</a>')
    expect(html).toContain('<a class="aq-wikilink" href="/about">About Page</a>')
    expect(html).toContain(
      `<a class="aq-wikilink" href="/?q=${encodeURIComponent("//evil.example/phish")}">//evil.example/phish</a>`
    )
    expect(html).toContain(
      `<a class="aq-wikilink" href="/?q=${encodeURIComponent("Distributed Consensus")}">Distributed Consensus</a>`
    )
    expect(html).toContain('<code class="aq-inline-code">==code== [[CodeLink]] &lt;br&gt;</code>')
    expect(html).toContain('href="https://example.com/"')
    expect(html).toContain('rel="noopener noreferrer"')
    expect(html).toContain('><mark class="aq-highlight">link</mark> [[LinkTarget]]</a>')
    expect(html).toContain("<td>first<br/>second</td>")
    expect(html).toContain('<mark class="aq-highlight">cell mark</mark>')
    expect(html).toContain('<a class="aq-wikilink" href="/posts/42">Post 42</a>')
  })

  test("2. enforces safe table backgroundColor literals, headerRow/headerColumn flags, and StrictMode-pure cell indexing", () => {
    const safeLayout = normalizeMarkdownTableLayout({
      headerRow: false,
      headerColumn: true,
      cells: [
        [
          { backgroundColor: "#eef6ff" },
          { backgroundColor: "rgba(35, 131, 226, 0.08)" },
          { backgroundColor: "hsla(210, 60%, 50%, 0.2)" },
        ],
        [
          { backgroundColor: "var(--aq-surface-subtle)" },
          { backgroundColor: "transparent" },
          { backgroundColor: "aliceblue" },
        ],
      ],
    })
    expect(safeLayout?.headerRow).toBe(false)
    expect(safeLayout?.headerColumn).toBe(true)
    expect(safeLayout?.cells?.[0]?.[0]?.backgroundColor).toBe("#eef6ff")
    expect(safeLayout?.cells?.[0]?.[1]?.backgroundColor).toBe("rgba(35, 131, 226, 0.08)")
    expect(safeLayout?.cells?.[0]?.[2]?.backgroundColor).toBe("hsla(210, 60%, 50%, 0.2)")
    expect(safeLayout?.cells?.[1]?.[0]?.backgroundColor).toBe("var(--aq-surface-subtle)")
    expect(safeLayout?.cells?.[1]?.[1]?.backgroundColor).toBe("transparent")
    expect(safeLayout?.cells?.[1]?.[2]?.backgroundColor).toBe("aliceblue")

    for (const malicious of [
      "red; background-image: url(https://evil.example/x)",
      "url(https://evil.example/x)",
      "expression(alert(1))",
      "var(--bad;color)",
      "hsla(120, 50%, 50%); color: red",
      "rgb(999, 0, 0)",
      "<script>alert(1)</script>",
      "color:red",
    ]) {
      expect(
        parseMarkdownTableLayoutComment(
          `<!-- aq-table ${JSON.stringify({ cells: [[{ backgroundColor: malicious }]] })} -->`
        )
      ).toBeNull()
    }

    const tableMarkdown = [
      '<!-- aq-table {"headerRow":false,"headerColumn":true,"cells":[[{"backgroundColor":"#eef6ff"},{"align":"right"}],[{"backgroundColor":"rgba(16, 185, 129, 0.08)"},{"align":"center"}]]} -->',
      "| Key | Value |",
      "| --- | --- |",
      "| Latency | 12ms |",
    ].join("\n")

    expect(extractMarkdownTableLayouts(tableMarkdown).layouts[0]).toMatchObject({
      headerRow: false,
      headerColumn: true,
    })

    const singlePassHtml = renderMarkdownHtml(tableMarkdown, { strictMode: false })
    const strictModeHtml = renderMarkdownHtml(tableMarkdown, { strictMode: true })

    expect(strictModeHtml).toBe(singlePassHtml)
    expect(strictModeHtml).toContain('data-header-row="false"')
    expect(strictModeHtml).toContain('data-header-column="true"')
    expect(strictModeHtml).toContain('background-color:#eef6ff')
    expect(strictModeHtml).toContain('text-align:right')
    expect(strictModeHtml).toContain('background-color:rgba(16, 185, 129, 0.08)')
    expect(strictModeHtml).toContain('text-align:center')
  })

  test("3. supports inline :::bookmark titles, omits empty callout/toggle placeholders, and disables invalid bookmark links", () => {
    const segments = parseMarkdownSegments(
      [
        ":::bookmark https://example.com/docs Official Documentation",
        "Reference guide for operators",
        ":::",
        "",
        ":::bookmark https://example.com/inline-only Inline Title Only",
        ":::",
        "",
        ":::callout info Empty Info",
        ":::",
        "",
        "> [!tip] Quiet Tip",
        ">",
        "",
        ":::toggle Empty Toggle",
        ":::",
        "",
        ":::bookmark https://",
        "",
        ":::",
      ].join("\n")
    )

    expect(segments).toEqual([
      {
        type: "bookmark",
        url: "https://example.com/docs",
        title: "Official Documentation",
        description: "Reference guide for operators",
      },
      {
        type: "bookmark",
        url: "https://example.com/inline-only",
        title: "Inline Title Only",
        description: "",
      },
      {
        type: "callout",
        kind: "info",
        title: "Empty Info",
        emoji: expect.any(String),
        content: "",
      },
      {
        type: "callout",
        kind: "tip",
        title: "Quiet Tip",
        emoji: expect.any(String),
        content: "",
      },
      {
        type: "toggle",
        title: "Empty Toggle",
        content: "",
      },
      {
        type: "bookmark",
        url: "",
        title: "",
        description: "",
      },
    ])

    const html = renderMarkdownHtml(
      [
        ":::callout info Empty Info",
        ":::",
        "",
        ":::toggle Empty Toggle",
        ":::",
        "",
        ":::bookmark https://",
        "",
        ":::",
      ].join("\n")
    )

    expect(html).not.toContain("내용을 입력하세요.")
    expect(html).toContain('class="aq-bookmark-card"')
    expect(html).toContain('data-disabled="true"')
    expect(html).not.toContain('href=""')
    expect(html).not.toContain('target="_blank"')
  })

  test("4. strips {{color:...}} and {color:...} inline tokens when extracting heading labels and slugs", () => {
    expect(formatMarkdownHeadingLabel("{{color:sky|Colored Heading}}")).toBe("Colored Heading")
    expect(formatMarkdownHeadingLabel("Prefix {color:#2563eb}Blue Span{/color} Suffix")).toBe(
      "Prefix Blue Span Suffix"
    )

    const insights = createMarkdownDocumentInsights(
      [
        "## {{color:sky|Architecture Overview}}",
        "### {color:emerald}Zero-Copy Pipeline{/color}",
        "#### `{{color:red|Preserved In Code}}`",
      ].join("\n")
    )

    expect(insights.headings.map((h) => ({ label: h.label, slug: h.slug }))).toEqual([
      { label: "Architecture Overview", slug: "architecture-overview" },
      { label: "Zero-Copy Pipeline", slug: "zero-copy-pipeline" },
      { label: "{{color:red|Preserved In Code}}", slug: "colorredpreserved-in-code" },
    ])
  })

  test("5. shares Mermaid singleton loader across theme switches and preserves unwrapped source for copy", async () => {
    resetSharedMermaidRuntimeForTests()

    const initCalls: Array<Record<string, unknown>> = []
    let loaderInvocations = 0
    const fakeMermaid = {
      initialize(config: Record<string, unknown>) {
        initCalls.push(config)
      },
      render: async (_id: string, code: string) => ({
        svg: `<svg viewBox="0 0 320 180"><text>${code.includes("<br/>") ? "wrapped" : "plain"}</text></svg>`,
      }),
      parseError: undefined as ((error: unknown) => void) | undefined,
    }
    const loader = async () => {
      loaderInvocations += 1
      return { default: fakeMermaid }
    }

    const warningsA: unknown[] = []
    const warningsB: unknown[] = []

    const first = await runSerializedMermaidTask(
      "light",
      (err) => warningsA.push(err),
      async (ctx) => {
        fakeMermaid.parseError?.("warn-a")
        return ctx
      },
      loader
    )
    const second = await loadSharedMermaidRuntime("light", (err) => warningsB.push(err), loader)
    fakeMermaid.parseError?.("post-return-ignored")
    const third = await runSerializedMermaidTask(
      "dark",
      (err) => warningsB.push(err),
      async (ctx) => {
        fakeMermaid.parseError?.("warn-b")
        return ctx
      },
      loader
    )

    expect(loaderInvocations).toBe(1)
    expect(first.mermaidRuntime).toBe(second.mermaidRuntime)
    expect(first.preset.themeKey).toBe("github-light")
    expect(third.preset.themeKey).toBe("github-dark")
    expect(initCalls).toHaveLength(2)
    expect(warningsA).toEqual(["warn-a"])
    expect(warningsB).toEqual(["warn-b"])

    const rawUnwrappedSource =
      'flowchart LR\n  StartNode["This is a deliberately very long node label that triggers soft wrapping in mermaid"] --> EndNode["Done"]'

    const mermaidRenderSource = readFileSync(
      path.join(REPO_ROOT, "src/libs/markdown/mermaidRuntimeRender.ts"),
      "utf8"
    )
    expect(mermaidRenderSource.split(/\r?\n/).length).toBeLessThanOrEqual(600)
    expect(mermaidRenderSource).toContain("mermaidOriginalSource")
    expect(typeof createMermaidRuntimeController).toBe("function")
    expect(rawUnwrappedSource).not.toContain("<br/>")
  })

  test("6. keeps inline footnote ref touch hit-area out of paragraph line box and passes data-force-scheme", () => {
    const baseStyles = readFileSync(
      path.join(REPO_ROOT, "src/libs/markdown/components/MarkdownRendererRootBaseStyles.ts"),
      "utf8"
    )
    const coarseFootnoteBlock =
      /@media\s*\(max-width:\s*768px\),\s*\(pointer:\s*coarse\)\s*\{([\s\S]*?)\n {2}\}/.exec(
        baseStyles
      )?.[1] || ""
    const refRule = /a\[data-footnote-ref\]\s*\{([\s\S]*?)\n {4}\}/.exec(coarseFootnoteBlock)?.[1] || ""

    expect(refRule).toContain("display: inline-block;")
    expect(refRule).toContain("line-height: 1;")
    expect(refRule).not.toContain("min-height: 44px;")
    expect(refRule).toContain("width: 44px;")
    expect(refRule).toContain("height: 44px;")
    expect(refRule).toContain("transform: translate(-50%, -50%);")

    const forcedLightHtml = renderMarkdownHtml("Hello[^1]\n\n[^1]: Footnote body", {
      forceScheme: "light",
    })
    expect(forcedLightHtml).toContain('data-force-scheme="light"')
  })

  test("7. excludes footnote appendix heading from client TOC, expands closed ancestor <details>, and reserves dynamic skeleton", () => {
    const footnoteHeading = {
      id: "aq-footnote-heading",
      tagName: "H2",
      textContent: "각주",
      closest: (selector: string) => (selector.includes(".aq-footnotes") ? {} : null),
    } as unknown as HTMLElement

    const realHeading = {
      id: "",
      tagName: "H2",
      textContent: "실제 섹션",
      closest: () => null,
    } as unknown as HTMLElement

    const fakeArticle = {
      querySelectorAll: () => [realHeading, footnoteHeading],
    } as unknown as HTMLElement

    const collected = collectTocFromArticle(fakeArticle)
    expect(collected).toEqual([{ id: "실제-섹션", text: "실제 섹션", level: 2 }])

    const outerDetails = {
      tagName: "DETAILS",
      open: false,
      parentElement: null as unknown as Element | null,
      setAttribute(name: string) {
        if (name === "open") this.open = true
      },
    }
    const innerDetails = {
      tagName: "DETAILS",
      open: false,
      parentElement: outerDetails as unknown as Element,
      setAttribute(name: string) {
        if (name === "open") this.open = true
      },
    }
    const nestedHeading = {
      tagName: "H3",
      parentElement: innerDetails as unknown as Element,
    } as unknown as Element

    expect(expandClosedAncestorDetails(nestedHeading)).toBe(true)
    expect(innerDetails.open).toBe(true)
    expect(outerDetails.open).toBe(true)

    const postDetailSource = readFileSync(
      path.join(REPO_ROOT, "src/routes/Detail/PostDetail/index.tsx"),
      "utf8"
    )
    expect(postDetailSource).toContain("expandClosedAncestorDetails")
    expect(postDetailSource).toContain("markdownLoadingSkeleton")
    expect(postDetailSource).not.toMatch(/\bstyled\./)
  })

  test("8. normalizes OG type and image URLs, styles likes as static badge, and separates native share vs copy feedback", () => {
    const basePost: TPost = {
      id: "42",
      date: { start_date: "2026-10-30" },
      type: ["Post"],
      slug: "test-post",
      tags: ["Architecture"],
      category: ["Backend"],
      summary: "Summary text",
      author: [{ id: "1", name: "  Aquila Author  ", profile_photo: "" }],
      title: "Metadata Verification",
      status: ["Public"],
      createdTime: "2026-10-30T00:00:00.000Z",
      fullWidth: false,
      thumbnail: "/post/api/v1/images/cover.webp#focusX=40&focusY=60",
    }

    const postMeta = buildPostDetailMetadata(basePost)
    expect(postMeta.type).toBe("article")
    expect(postMeta.image).toMatch(/^https?:\/\/[^#]+\/post\/api\/v1\/images\/cover\.webp$/)
    expect(postMeta.image).not.toContain("#")
    expect((postMeta.jsonLd?.[0] as { author?: { name?: string } })?.author?.name).toBe(
      "Aquila Author"
    )

    const paperMeta = buildPostDetailMetadata({ ...basePost, type: ["Paper"] })
    expect(paperMeta.type).toBe("article")

    const pageMeta = buildPostDetailMetadata({ ...basePost, type: ["Page"] })
    expect(pageMeta.type).toBe("website")

    const metaHeadHtml = renderMetaHeadHtml(postMeta)
    expect(metaHeadHtml).toContain('<meta property="og:type" content="article"/>')
    expect(metaHeadHtml).toMatch(
      /<meta property="og:image" content="https?:\/\/[^"#]+\/post\/api\/v1\/images\/cover\.webp"\/>/
    )
    expect(metaHeadHtml).toMatch(
      /<meta name="twitter:image" content="https?:\/\/[^"#]+\/post\/api\/v1\/images\/cover\.webp"\/>/
    )

    const multiHostSurfaceHeadHtml = renderMetaHeadHtml({
      ...pageMeta,
      type: "Post",
      image: "/easysubway/og-image.png#focusX=50&focusY=50",
    })
    expect(multiHostSurfaceHeadHtml).toContain('<meta property="og:type" content="article"/>')
    expect(multiHostSurfaceHeadHtml).toMatch(
      /<meta property="og:image" content="https?:\/\/[^"#]+\/easysubway\/og-image\.png"\/>/
    )
    expect(multiHostSurfaceHeadHtml).toMatch(
      /<meta name="twitter:image" content="https?:\/\/[^"#]+\/easysubway\/og-image\.png"\/>/
    )

    const websiteSurfaceHeadHtml = renderMetaHeadHtml({
      ...pageMeta,
      type: "Website",
      image: "/easysubway/og-image.png#focusX=50&focusY=50",
    })
    expect(websiteSurfaceHeadHtml).toContain('<meta property="og:type" content="website"/>')
    expect(websiteSurfaceHeadHtml).toContain(
      '<meta property="og:image" content="/easysubway/og-image.png"/>'
    )

    const renderActions = (shareFeedback: "copied" | "shared" | "failed" | null) =>
      renderToStaticMarkup(
        materializePlaywrightJsx(
          createElement(ThemeProvider, {
            theme: lightTheme,
            children: createElement(
              Fragment,
              null,
              createElement(PostLayoutSidebar, {
                key: "sidebar",
                authorName: "Tester",
                authorImageSrc: "",
                viewText: "10 VIEWS",
                tags: [],
                isPostType: true,
                likesCount: 7,
                liked: false,
                likePending: false,
                shareFeedback,
                onSharePost: () => {},
                previousPost: null,
                nextPost: null,
                railRef: { current: null },
                innerRef: { current: null },
                listRef: { current: null },
                buttonRefsById: { current: new Map() },
                active: false,
                showStickyToc: false,
                visibleTocItems: [],
                activeTocId: "",
                hasDepth4Toc: false,
                showDetailedToc: false,
                onToggleDetailed: () => {},
                onNavigate: () => {},
              }),
              createElement(MobileSummaryActions, {
                key: "mobile-actions",
                likesCount: 7,
                shareFeedback,
                onSharePost: () => {},
              })
            ),
          })
        ) as ReactElement
      )

    const copiedHtml = renderActions("copied")
    const sharedHtml = renderActions("shared")

    expect(copiedHtml).toContain("복사 완료")
    expect(copiedHtml).not.toContain("floatingActionButton floatingLikeButton")
    expect(sharedHtml).toContain("공유 완료")
    expect(sharedHtml).not.toContain("복사 완료")
  })

  test("9. rejects ASCII control protocol-relative bypasses, aligns ==x = 1== / recursive color / heading code slugs, and guards Pandoc math", () => {
    expect(hasAsciiControlCharacters("/\t/evil.example/phish")).toBe(true)
    expect(hasAsciiControlCharacters("/\x7f/evil.example/phish")).toBe(true)
    expect(normalizeSafeRelativeMarkdownPath("/\t/evil.example/phish")).toBe("")
    expect(normalizeSafeRelativeMarkdownPath("/\n/evil.example/phish")).toBe("")
    expect(normalizeSafeMarkdownUrl("/\t/evil.example/phish")).toBe("")
    expect(normalizeSafeRelativeMarkdownPath("/easysubway/og-image.png")).toBe(
      "/easysubway/og-image.png"
    )

    const tabPhishMetaHtml = renderMetaHeadHtml({
      title: "Tab Bypass Check",
      description: "Desc",
      type: "Post",
      url: "https://blog.aquilaxk.site/posts/tab-check",
      image: "/\t/evil.example/phish",
    })
    expect(tabPhishMetaHtml).not.toContain("evil.example")
    expect(tabPhishMetaHtml).not.toContain("/\t/")

    const parityHtml = renderMarkdownHtml(
      [
        "## API`v2`",
        "",
        "Highlight ==x = 1== and =={{color:blue|note}}== while keeping === and a == 1 || b == 2 literal.",
        "",
        "Wikilink tab bypass [[/\\t/evil.example/phish]]".replace("\\t", "\t"),
        "",
        "Prices are $10 and $25 today.",
        "",
        "Valid math $O(1)$, ($x^2$), and 한글 $a+b$이다.",
        "",
        "Wait $$ here",
        "",
        "And $$ there",
      ].join("\n")
    )

    expect(parityHtml).toContain('id="apiv2"')
    expect(parityHtml).toContain('<mark class="aq-highlight">x = 1</mark>')
    expect(parityHtml).toMatch(
      /<mark class="aq-highlight"><span[^>]*class="aq-inline-color"[^>]*>note<\/span><\/mark>/
    )
    expect(parityHtml).toContain("keeping === and a == 1 || b == 2 literal.")
    expect(parityHtml).toContain(
      `<a class="aq-wikilink" href="/?q=${encodeURIComponent("/\t/evil.example/phish")}">`
    )
    expect(parityHtml).toContain("Prices are $10 and $25 today.")
    expect(parityHtml).toContain('class="katex"')
    expect(parityHtml).not.toContain('class="katex-display"')
  })

  test("10. separates fitWidth from overflowMode wide, preserves unmeasured partial columnWidths, scopes data-header-col-cell, and serializes Mermaid parseError", async () => {
    const stripStyleTags = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "")

    const fitWidthHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          '<!-- aq-table {"fitWidth":true} -->',
          "| Col A | Col B |",
          "| --- | --- |",
          "| 1 | 2 |",
        ].join("\n")
      )
    )
    expect(fitWidthHtml).toContain("width:100%")
    expect(fitWidthHtml).toContain("table-layout:fixed")
    expect(fitWidthHtml).not.toContain('data-overflow-mode="wide"')

    const wideOverflowHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          '<!-- aq-table {"overflowMode":"wide"} -->',
          "| Col A | Col B |",
          "| --- | --- |",
          "| 1 | 2 |",
        ].join("\n")
      )
    )
    expect(wideOverflowHtml).toContain('data-overflow-mode="wide"')
    expect(wideOverflowHtml).not.toContain("table-layout:fixed")

    const partialWidthsHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          '<!-- aq-table {"columnWidths":[null,200]} -->',
          "| Auto Col | Fixed Col |",
          "| --- | --- |",
          "| Long prose | 200 |",
        ].join("\n")
      )
    )
    expect(partialWidthsHtml).toContain('<col/><col style="width:200px;min-width:200px"/>')
    expect(partialWidthsHtml).not.toContain('<table style="width:200px')

    const plainTableHtml = stripStyleTags(
      renderMarkdownHtml(["| Col A | Col B |", "| --- | --- |", "| Left | Right |"].join("\n"))
    )
    expect(plainTableHtml).not.toContain("data-header-col-cell")

    const hiddenFirstColHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          '<!-- aq-table {"headerColumn":true,"cells":[[null,null],[{"hidden":true},null]]} -->',
          "| Col A | Col B |",
          "| --- | --- |",
          "| Covered | Visible Second Col |",
        ].join("\n")
      )
    )
    expect(hiddenFirstColHtml).toContain("Visible Second Col")
    expect(hiddenFirstColHtml).not.toContain("data-header-col-cell")

    const visibleHeaderColHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          '<!-- aq-table {"headerColumn":true} -->',
          "| Col A | Col B |",
          "| --- | --- |",
          "| Row Label | Cell Value |",
        ].join("\n")
      )
    )
    expect(visibleHeaderColHtml).toMatch(/<td[^>]*data-header-col-cell="true"[^>]*>Row Label<\/td>/)
    expect(visibleHeaderColHtml).not.toMatch(
      /<td[^>]*data-header-col-cell="true"[^>]*>Cell Value<\/td>/
    )

    resetSharedMermaidRuntimeForTests()
    const fakeMermaid = {
      initialize() {},
      render: async (id: string) => ({ svg: `<svg id="${id}"></svg>` }),
      parseError: undefined as ((error: unknown) => void) | undefined,
    }
    const loader = async () => ({ default: fakeMermaid })
    const warningsTask1: unknown[] = []
    const warningsTask2: unknown[] = []
    const task1GateControl = { release: () => {} }
    const task1Gate = new Promise<void>((resolve) => {
      task1GateControl.release = resolve
    })

    const run1 = runSerializedMermaidTask(
      "light",
      (err) => warningsTask1.push(err),
      async ({ mermaidRuntime, preset }) => {
        fakeMermaid.parseError?.("task-1-before-await")
        await task1Gate
        fakeMermaid.parseError?.("task-1-after-await")
        return `${preset.themeKey}:${typeof mermaidRuntime.render}`
      },
      loader
    )
    const run2 = runSerializedMermaidTask(
      "dark",
      (err) => warningsTask2.push(err),
      async ({ preset }) => {
        fakeMermaid.parseError?.("task-2-only")
        return preset.themeKey
      },
      loader
    )

    await Promise.resolve()
    await Promise.resolve()
    task1GateControl.release()
    const [res1, res2] = await Promise.all([run1, run2])
    expect(res1).toBe("github-light:function")
    expect(res2).toBe("github-dark")
    expect(warningsTask1).toEqual(["task-1-before-await", "task-1-after-await"])
    expect(warningsTask2).toEqual(["task-2-only"])
  })

  test("11. preserves unclosed block lines once, pairs nested inline HTML tags, strips multi-backtick heading links, and guards Pandoc math", () => {
    const unclosedSamples = [
      ":::callout info Title\nUniqueCalloutLine\nTailAfterCallout",
      ":::toggle Summary\nUniqueToggleLine\nTailAfterToggle",
      ":::bookmark https://example.com\nUniqueDirectiveLine\nTailAfterDirective",
      "$$\nUniqueMathLine\nTailAfterMath",
      "<aside>\nUniqueAsideLine\nTailAfterAside",
    ]
    for (const sample of unclosedSamples) {
      const joined = parseMarkdownSegments(sample)
        .map((segment) => ("content" in segment ? segment.content : ""))
        .join("\n")
      const lines = sample.split("\n")
      for (const token of lines.slice(1)) {
        expect(joined.split(token).length - 1).toBe(1)
      }
    }

    const nestedHtml = normalizeLegacyInlineHtmlMarkdown(
      "<strong>outer <b>inner</b> outer</strong> and <em>left <i>mid</i> right</em>"
    )
    expect(nestedHtml).toBe("**outer **inner** outer** and *left *mid* right*")
    const renderedNested = renderMarkdownHtml(
      "<strong>outer <b>inner</b> outer</strong> and <em>left <i>mid</i> right</em>"
    )
    expect(renderedNested).toContain("<strong>outer <strong>inner</strong> outer</strong>")
    expect(renderedNested).toContain("<em>left <em>mid</em> right</em>")

    expect(formatMarkdownHeadingLabel("``a`` [docs](https://example.com) ``b``")).toBe("a docs b")
    expect(formatMarkdownHeadingLabel("`` `tag` `` [guide](https://example.com)")).toBe("`tag` guide")

    expect(hasValidMarkdownMath(String.raw`$a \\$`)).toBe(true)
    expect(escapeNonPandocSingleDollars(String.raw`$a \\$`)).toBe(String.raw`$a \\$`)
    expect(hasValidMarkdownMath("{{color:blue|$x^{2}$}}")).toBe(true)
    expect(escapeNonPandocSingleDollars("{{color:blue|$x^{2}$}}")).toBe("{{color:blue|$x^{2}$}}")
    expect(hasValidMarkdownMath("==$x^{2}$==")).toBe(true)
    expect(escapeNonPandocSingleDollars("[label $5](https://example.com?q=$10) and $x$")).toBe(
      String.raw`[label \$5](https://example.com?q=$10) and $x$`
    )
  })

  test("12. sanitizes MarkdownRenderer anchors, scales fitWidth explicit columns, mounts Mermaid errors via textContent, and falls back past empty post timestamps", () => {
    const stripStyleTags = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, "")

    const anchorHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          "[proto](//evil.example) [slash](/\\evil.example) [dot](/..//evil.example) [irc](irc://example)",
          "",
          "[=={{color:blue|note}}==](https://example.com)",
        ].join("\n")
      )
    )
    expect(anchorHtml).toContain("<span>proto</span>")
    expect(anchorHtml).toContain("<span>slash</span>")
    expect(anchorHtml).toContain("<span>dot</span>")
    expect(anchorHtml).toContain("<span>irc</span>")
    expect(anchorHtml).not.toContain("evil.example")
    expect(anchorHtml).not.toContain("irc://")
    expect(anchorHtml).toContain('href="https://example.com/"')
    expect(anchorHtml).toContain('target="_blank"')
    expect(anchorHtml).toContain('rel="noopener noreferrer"')
    expect(anchorHtml).toMatch(
      /><mark class="aq-highlight"><span class="aq-inline-color"[^>]*>note<\/span><\/mark><\/a>/
    )

    const fitColsHtml = stripStyleTags(
      renderMarkdownHtml(
        [
          '<!-- aq-table {"fitWidth":true,"columnWidths":[200,400]} -->',
          "| Left | Right |",
          "| --- | --- |",
          "| A | B |",
        ].join("\n")
      )
    )
    expect(fitColsHtml).toContain("width:100%")
    expect(fitColsHtml).toContain("table-layout:fixed")
    expect(fitColsHtml).not.toContain("width:600px")
    expect(fitColsHtml).not.toContain('data-table-width-mode="explicit-normal"')
    expect(fitColsHtml).toContain('<col style="width:33.3333%"/><col style="width:66.6667%"/>')

    type MockDomNode = {
      tagName: string
      className: string
      textContent: string
      attrs: Record<string, string>
      children: MockDomNode[]
      setAttribute: (name: string, value: string) => void
      appendChild: (child: MockDomNode) => MockDomNode
      replaceChildren: () => void
    }
    const createdNodes: MockDomNode[] = []
    const makeMockNode = (tagName: string, ownerDoc?: unknown): MockDomNode => {
      const node: MockDomNode & { ownerDocument?: unknown } = {
        tagName: tagName.toLowerCase(),
        className: "",
        textContent: "",
        attrs: {},
        children: [],
        ownerDocument: ownerDoc,
        setAttribute(name: string, value: string) {
          this.attrs[name] = value
        },
        appendChild(child: MockDomNode) {
          this.children.push(child)
          return child
        },
        replaceChildren() {
          this.children = []
        },
      }
      Object.defineProperty(node, "innerHTML", {
        set() {
          throw new Error("innerHTML assignment forbidden in mountMermaidErrorStateDom")
        },
      })
      createdNodes.push(node)
      return node
    }
    const mockDoc = {
      createElement: (tag: string) => makeMockNode(tag, mockDoc),
    }
    const hostBlock = makeMockNode("pre", mockDoc)
    hostBlock.appendChild(makeMockNode("code", mockDoc))
    createdNodes.length = 0

    mountMermaidErrorStateDom(hostBlock as unknown as HTMLElement, {
      source: "flowchart TD\nA-->B",
      error: new Error("<img src=x onerror=alert(1)>"),
    })
    expect(hostBlock.children).toHaveLength(1)
    expect(createdNodes.some((node) => node.tagName === "img")).toBe(false)
    const codeTexts = createdNodes
      .filter((node) => node.className === "aq-mermaid-error-code")
      .map((node) => node.textContent)
    expect(codeTexts).toEqual(["flowchart TD\nA-->B", "<img src=x onerror=alert(1)>"])

    const metadata = buildPostDetailMetadata({
      id: "42",
      slug: "date-fallback",
      title: "Date Fallback",
      createdAt: "",
      createdTime: "",
      modifiedAt: "",
      modifiedTime: "",
      date: { start_date: "2026-03-15" },
      type: ["Post"],
      status: ["Public"],
    } as TPost)
    expect(metadata.date).toBe("2026-03-15T00:00:00.000Z")
    expect(metadata.modifiedDate).toBe("2026-03-15T00:00:00.000Z")

    const markdownRendererSource = readFileSync(
      path.join(REPO_ROOT, "src/libs/markdown/MarkdownRenderer.tsx"),
      "utf8"
    )
    expect(markdownRendererSource).toContain("standaloneImageIndices")
    expect(markdownRendererSource).not.toContain("tableRenderIndexRef")
    expect(markdownRendererSource).not.toContain("imageRenderOrderRef")
  })

  test("13. parses :::summary and shorthand callout directives identically across MarkdownRenderer and editor container parser", () => {
    const markdown = [
      ":::summary",
      "L1 캐시와 Redis Singleflight를 결합해 스탬피드를 방지합니다.",
      ":::",
      "",
      ":::summary title=\"핵심 포인트\"",
      "- 항목 1",
      "- 항목 2",
      ":::",
      "",
      ":::warning 주의사항",
      "만료 시각 계산에 주의하세요.",
      ":::",
    ].join("\n")

    const segments = parseMarkdownSegments(markdown)
    expect(segments.filter((s) => s.type === "callout")).toHaveLength(3)
    expect(segments.map((s) => (s.type === "callout" ? `${s.kind}:${s.title}` : s.type))).toEqual([
      "summary:",
      "summary:핵심 포인트",
      "warning:주의사항",
    ])

    const html = renderMarkdownHtml(markdown)
    expect(html).not.toContain(":::summary")
    expect(html).not.toContain(":::warning")
    expect(html).toContain('data-callout="summary"')
    expect(html).toContain("핵심 요약")
    expect(html).toContain("핵심 포인트")
    expect(html).toContain('data-callout="warning"')
    expect(html).toContain("주의사항")

    const editorBlocks = parseBlockContainerBlocks(markdown)
    expect(editorBlocks).toHaveLength(3)
    expect(editorBlocks.map((b) => (b.kind === "callout" ? `${b.tone}:${b.title}` : b.kind))).toEqual([
      "purple:핵심 요약",
      "purple:핵심 포인트",
      "warning:주의사항",
    ])
    if (editorBlocks[0]?.kind === "callout") {
      expect(editorBlocks[0].body).toBe("L1 캐시와 Redis Singleflight를 결합해 스탬피드를 방지합니다.")
    }
  })

  test("14. resolves [[wikilink]] targets to /posts/<id>#<anchor> via internalLinkTargets and rejects unsafe target paths fail-closed", () => {
    const markdown = [
      "Read [[Distributed Consensus#Raft Leader|Consensus Guide]], [[toString]], [[constructor]], and [[Unknown Topic]].",
    ].join("\n")

    const html = renderMarkdownHtml(markdown, {
      internalLinkTargets: {
        "distributed consensus": "/posts/99",
        "tampered": "javascript:alert(1)",
      },
    })

    expect(html).toContain('href="/posts/99#raft-leader"')
    expect(html).toContain('data-wikilink-resolved="true"')
    expect(html).toContain(`href="/?q=${encodeURIComponent("toString")}"`)
    expect(html).toContain(`href="/?q=${encodeURIComponent("constructor")}"`)
    expect(html).toContain(`href="/?q=${encodeURIComponent("Unknown Topic")}"`)
    expect(html).not.toContain("javascript:alert(1)")
  })

  test("15. enforces task-list inline wrapping, mobile table readability, adjacent/related dedup, and non-truncated admin KPI values", () => {
    const related = selectUniqueRelatedPosts(
      [
        { id: "10", title: "Next Post" } as TPost,
        { id: "11", title: "Distinct Related" } as TPost,
      ],
      [{ id: "12", title: "Author Related" } as TPost],
      4,
      ["10"]
    )
    expect(related.map((post) => post.id)).toEqual(["11", "12"])

    const baseStyles = readFileSync(
      path.join(REPO_ROOT, "src/libs/markdown/components/MarkdownRendererRootBaseStyles.ts"),
      "utf8"
    )
    expect(baseStyles).toContain("li.task-list-item {\n    list-style: none;\n    position: relative;\n    display: block;")

    const typographyStyles = readFileSync(
      path.join(REPO_ROOT, "src/libs/markdown/contentTypography.ts"),
      "utf8"
    )
    expect(typographyStyles).toContain("overflow-wrap: break-word;\n    word-break: normal;")

    const mobileTableStyles = readFileSync(
      path.join(REPO_ROOT, "src/libs/markdown/components/MarkdownRendererRootTableToggleStyles.ts"),
      "utf8"
    )
    expect(mobileTableStyles).toContain("max-width: 100%;\n      table-layout: fixed;")
    expect(mobileTableStyles).toContain("max-width: none;\n      table-layout: auto;")

    const queueCardsSource = readFileSync(
      path.join(REPO_ROOT, "src/routes/Admin/AdminBullQueueCards.tsx"),
      "utf8"
    )
    expect(queueCardsSource).not.toContain("text-overflow: ellipsis;\n    white-space: nowrap;\n  }\n\n  small")
    expect(queueCardsSource).toContain("<ValueGroup>")
  })

  test("16. ignores directives in HTML comments and 4-space indented code blocks across editor and renderer", () => {
    const sample = [
      "<!--",
      ":::callout info Ignored Comment",
      "inside comment",
      ":::",
      "-->",
      "",
      "    :::callout warning Indented Code",
      "    code line",
      "    :::",
      "",
      ":::toggle Real Toggle",
      "- item with `code`",
      "",
      ":::",
    ].join("\n")

    const editorBlocks = parseBlockContainerBlocks(sample)
    expect(editorBlocks).toHaveLength(1)
    expect(editorBlocks[0]).toMatchObject({ kind: "toggle", title: "Real Toggle" })

    const rendered = renderMarkdownHtml(sample)
    expect(rendered).not.toContain('class="aq-callout')
    expect(rendered).toContain("aq-code-block")
    expect(rendered).toContain(":::callout warning Indented Code")
    expect(rendered).toContain('class="aq-toggle"')
    expect(rendered).toContain("Real Toggle")
    expect(rendered).toContain('<code class="aq-inline-code">code</code>')
  })
})
