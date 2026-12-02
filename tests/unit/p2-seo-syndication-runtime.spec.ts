import { readFileSync } from "node:fs"
import type { IncomingMessage, ServerResponse } from "node:http"
import path from "node:path"
import { expect, test } from "@playwright/test"
import { CONFIG } from "../../site.config"
import { ApiError } from "../../src/apis/backend/client"
import { mapPostDetail, mapPostDto } from "../../src/apis/backend/posts/PostApiMappers"
import { buildJsonFeed, buildJsonFeedObject, JSON_FEED_CONTENT_TYPE, JSON_FEED_VERSION_1_1 } from "../../src/libs/jsonFeed"
import { buildLlmsTxt, LLMS_TXT_CONTENT_TYPE } from "../../src/libs/llmsTxt"
import {
  buildPostMarkdownDocument,
  isPublicMarkdownPost,
  isValidPublicPostId,
  POST_MARKDOWN_CONTENT_TYPE,
} from "../../src/libs/postMarkdown"
import { buildRssFeedXml, getRssPostDate } from "../../src/libs/rssFeed"
import { buildAboutPageJsonLd, buildHomePageJsonLd, buildSeriesPageJsonLd } from "../../src/libs/seoJsonLd"
import { createPostMarkdownResponder } from "../../src/libs/server/postMarkdownResponse"
import { buildBlogSitemapFields, buildSitemapFields, getSitemapPostLastmod } from "../../src/libs/sitemapPosts"
import { createFeedServerSideProps } from "../../src/pages/feed"
import { createJsonFeedServerSideProps } from "../../src/pages/feed.json"
import { createLlmsTxtServerSideProps } from "../../src/pages/llms.txt"
import { buildPostDetailMetadata } from "../../src/routes/Detail/PostDetail/postDetailMetadataModel"
import type { PostDetail, TPost } from "../../src/types"

const ROOT_DIR = path.resolve(__dirname, "../..")
const readRepoFile = (relativePath: string) => readFileSync(path.join(ROOT_DIR, relativePath), "utf8")

const makePost = (overrides: Partial<TPost> = {}): TPost => ({
  id: "101",
  title: "Zero-Downtime Migrations",
  slug: "zero-downtime-migrations-101",
  createdAt: "2026-10-01T01:00:00.000Z",
  publishedAt: "2026-10-05T09:00:00.000Z",
  modifiedAt: "2026-10-06T12:00:00.000Z",
  published: true,
  listed: true,
  status: ["Public"],
  type: ["Post"],
  authorName: "Aquila",
  summary: "Expand, backfill, and contract safely.",
  summarySource: "MANUAL",
  tags: ["postgres", "flyway", "postgres"],
  category: ["Backend"],
  readingMinutes: 6,
  seriesName: "Deployments",
  seriesOrder: 2,
  ...overrides,
})

const makePostDetail = (overrides: Partial<PostDetail> = {}): PostDetail => ({
  ...makePost(),
  content: "## Expand Phase\n\nAdd nullable columns first.",
  ...overrides,
})

const createMockResponse = () => {
  const headers = new Map<string, string | string[]>()
  let body = ""
  const res = {
    statusCode: 200,
    setHeader(name: string, value: string | string[]) {
      headers.set(name.toLowerCase(), value)
    },
    getHeader(name: string) {
      return headers.get(name.toLowerCase())
    },
    write(chunk: string | Uint8Array) {
      body += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8")
      return true
    },
    end(chunk?: string | Uint8Array) {
      if (chunk !== undefined) {
        body += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8")
      }
      return this
    },
  }
  return {
    res: res as unknown as ServerResponse,
    headers,
    getStatus: () => res.statusCode,
    getBody: () => body,
  }
}

const createMockRequest = ({
  method = "GET",
  host = "blog.aquilaxk.site",
}: {
  method?: string
  host?: string
} = {}): IncomingMessage & { cookies: Partial<{ [key: string]: string }> } =>
  ({
    method,
    headers: { host },
    cookies: {},
    socket: { remoteAddress: "127.0.0.1" },
  }) as unknown as IncomingMessage & { cookies: Partial<{ [key: string]: string }> }

test.describe("P2 SEO, syndication, and publishedAt mapping", () => {
  test("mapPostDto and mapPostDetail preserve publishedAt and prioritize it for metadata, RSS, and sitemap", async () => {
    const dto = mapPostDto({
      id: 42,
      title: "Scheduled Post",
      createdAt: "2026-10-01T00:00:00.000Z",
      publishedAt: "2026-10-10T08:30:00.000Z",
      modifiedAt: "2026-10-12T10:00:00.000Z",
      published: true,
      listed: true,
      summary: "Published later than draft creation",
      summarySource: "MANUAL",
    })
    expect(dto.publishedAt).toBe("2026-10-10T08:30:00.000Z")
    expect(getRssPostDate(dto).toISOString()).toBe("2026-10-10T08:30:00.000Z")
    expect(getSitemapPostLastmod(makePost({ modifiedAt: undefined, modifiedTime: undefined, publishedAt: "2026-10-10T08:30:00.000Z" }))).toBe(
      "2026-10-10T08:30:00.000Z"
    )

    const detail = await mapPostDetail(
      {
        id: 42,
        title: "Scheduled Post",
        content: "Body",
        createdAt: "2026-10-01T00:00:00.000Z",
        publishedAt: "2026-10-10T08:30:00.000Z",
        modifiedAt: "2026-10-12T10:00:00.000Z",
        published: true,
        listed: true,
        tempDraft: true,
        summary: "Published later than draft creation",
        summarySource: "MANUAL",
      },
      { allowTrustedContentHtml: false }
    )
    expect(detail.publishedAt).toBe("2026-10-10T08:30:00.000Z")
    expect(detail.tempDraft).toBe(true)

    const meta = buildPostDetailMetadata(dto, { language: "en" })
    expect(meta.date).toBe("2026-10-10T08:30:00.000Z")
    expect(meta.jsonLd?.[0]).toMatchObject({
      "@type": "BlogPosting",
      datePublished: "2026-10-10T08:30:00.000Z",
      dateModified: "2026-10-12T10:00:00.000Z",
      inLanguage: "en-US",
    })

    const richMeta = buildPostDetailMetadata(makePost(), { language: "ko" })
    expect(richMeta.jsonLd?.[0]).toMatchObject({
      "@type": "BlogPosting",
      inLanguage: "ko-KR",
      keywords: ["postgres", "flyway", "postgres"],
      articleSection: "Backend",
      timeRequired: "PT6M",
      isPartOf: { "@type": "CreativeWorkSeries", name: "Deployments" },
    })
  })

  test("buildRssFeedXml supports /rss.xml and /feed.xml selfPath aliases", () => {
    const rssXml = buildRssFeedXml([makePost()], {
      siteUrl: "https://blog.aquilaxk.site",
      title: "AquilaLog",
      description: "Notes",
      lang: "ko-KR",
      selfPath: "/rss.xml",
    })
    expect(rssXml).toContain('<atom:link href="https://blog.aquilaxk.site/rss.xml" rel="self"')

    const feedXml = buildRssFeedXml([makePost()], {
      siteUrl: "https://blog.aquilaxk.site",
      title: "AquilaLog",
      description: "Notes",
      lang: "ko-KR",
      selfPath: "/feed.xml",
    })
    expect(feedXml).toContain('<atom:link href="https://blog.aquilaxk.site/feed.xml" rel="self"')
  })

  test("buildJsonFeed generates valid JSON Feed 1.1 and excludes private/unlisted/unsafe images", () => {
    const doc = buildJsonFeedObject(
      [
        makePost({ thumbnail: "/post/api/v1/images/cover.webp" }),
        makePost({ id: "102", slug: "", summary: "", summarySource: "NONE", thumbnail: "javascript:alert(1)" }),
        makePost({ id: "103", published: false, listed: false, status: ["Private"] }),
        makePost({ id: "104", published: true, listed: false, status: ["PublicOnDetail"] }),
      ],
      {
        siteUrl: "https://blog.aquilaxk.site/",
        title: "AquilaLog",
        description: "Engineering notes",
        lang: "ko-KR",
        authorName: "aquilaXk",
        authorUrl: "https://blog.aquilaxk.site/about",
      }
    )

    expect(doc.version).toBe(JSON_FEED_VERSION_1_1)
    expect(doc.feed_url).toBe("https://blog.aquilaxk.site/feed.json")
    expect(doc.items).toHaveLength(2)
    expect(doc.items[0]).toEqual({
      id: "https://blog.aquilaxk.site/posts/zero-downtime-migrations-101",
      url: "https://blog.aquilaxk.site/posts/zero-downtime-migrations-101",
      title: "Zero-Downtime Migrations",
      content_text: "Expand, backfill, and contract safely.",
      summary: "Expand, backfill, and contract safely.",
      image: "https://blog.aquilaxk.site/post/api/v1/images/cover.webp",
      date_published: "2026-10-05T09:00:00.000Z",
      date_modified: "2026-10-06T12:00:00.000Z",
      authors: [{ name: "Aquila" }],
      tags: ["postgres", "flyway"],
    })
    expect(doc.items[1]?.url).toBe("https://blog.aquilaxk.site/posts/102")
    expect(doc.items[1]?.summary).toBeUndefined()
    expect(doc.items[1]?.image).toBeUndefined()
    expect(doc.items[1]?.content_text).toBe("Zero-Downtime Migrations")
    expect(() => JSON.parse(buildJsonFeed([makePost()], { siteUrl: "https://blog.aquilaxk.site", title: "AquilaLog" }))).not.toThrow()
  })

  test("buildLlmsTxt escapes untrusted markdown characters and lists only public listed posts", () => {
    const llms = buildLlmsTxt(
      [
        makePost({
          id: "11",
          slug: "escape-check-11",
          title: "Attack [Spoof](https://evil.test)\nNext line",
          summary: "Line1\r\nLine2",
        }),
        makePost({ id: "14", slug: "", title: "Fallback Slugless", summary: "Numeric fallback" }),
        makePost({ id: "12", published: false, listed: false, status: ["Private"], title: "Secret Draft" }),
        makePost({ id: "13", published: true, listed: false, status: ["PublicOnDetail"], title: "Unlisted" }),
      ],
      {
        siteUrl: "https://blog.aquilaxk.site/",
        title: "AquilaLog",
        description: "Engineering notes",
      }
    )

    expect(llms).toContain("# AquilaLog")
    expect(llms).toContain("[About](https://blog.aquilaxk.site/about)")
    expect(llms).toContain("[Series](https://blog.aquilaxk.site/series)")
    expect(llms).toContain("[JSON Feed](https://blog.aquilaxk.site/feed.json)")
    expect(llms).toContain("[Attack \\[Spoof\\](https://evil.test) Next line](https://blog.aquilaxk.site/posts/escape-check-11.md)")
    expect(llms).toContain("[Fallback Slugless](https://blog.aquilaxk.site/posts/14.md)")
    expect(llms).toContain("Line1 Line2")
    expect(llms).not.toContain("Secret Draft")
    expect(llms).not.toContain("Unlisted")
  })

  test("post markdown endpoint validates IDs, blocks company/product hosts, and fails closed on private/draft/scheduled posts", async () => {
    expect(isValidPublicPostId("123")).toBe(true)
    expect(isValidPublicPostId("0")).toBe(false)
    expect(isValidPublicPostId("01")).toBe(false)
    expect(isValidPublicPostId("-1")).toBe(false)
    expect(isValidPublicPostId("12.md")).toBe(false)
    expect(isValidPublicPostId("../1")).toBe(false)

    const nowMs = Date.parse("2026-10-05T00:00:00.000Z")
    expect(isPublicMarkdownPost(makePostDetail(), nowMs)).toBe(true)
    expect(isPublicMarkdownPost(makePostDetail({ published: false, status: ["Private"] }), nowMs)).toBe(false)
    expect(isPublicMarkdownPost(makePostDetail({ tempDraft: true }), nowMs)).toBe(false)
    expect(
      isPublicMarkdownPost(
        makePostDetail({ publishedAt: null, scheduledAt: "2026-10-06T00:00:00.000Z" }),
        nowMs
      )
    ).toBe(false)

    let loaderCalls = 0
    const handler = createPostMarkdownResponder({
      now: () => nowMs,
      siteUrl: "https://blog.aquilaxk.site",
      loadPostById: async (id) => {
        loaderCalls += 1
        if (id === "200") return makePostDetail({ id: "200", slug: "" })
        if (id === "201") return makePostDetail({ id: "201", slug: "", listed: false, status: ["PublicOnDetail"] })
        if (id === "202") return makePostDetail({ id: "202", published: false, status: ["Private"] })
        if (id === "205") return makePostDetail({ id: "205", slug: "canonical-slug-205" })
        if (id === "403") throw new ApiError(403, "/post/api/v1/posts/403", '{"msg":"Forbidden"}')
        if (id === "500") throw new Error("backend down")
        return null
      },
      resolvePostBySlug: async (slug) => {
        loaderCalls += 1
        if (slug === "canonical-slug-205") {
          return { kind: "found", post: makePostDetail({ id: "205", slug: "canonical-slug-205" }) }
        }
        if (slug === "old-slug-205") {
          return { kind: "redirect", targetSlug: "canonical-slug-205" }
        }
        if (slug === "한글-슬러그") {
          return { kind: "found", post: makePostDetail({ id: "206", slug: "한글-슬러그" }) }
        }
        return { kind: "not_found" }
      },
    })

    const companyRes = createMockResponse()
    await handler("200", createMockRequest({ host: "www.aquilaxk.site" }), companyRes.res)
    expect(companyRes.getStatus()).toBe(404)
    expect(loaderCalls).toBe(0)

    const invalidRes = createMockResponse()
    await handler("../1", createMockRequest(), invalidRes.res)
    expect(invalidRes.getStatus()).toBe(404)
    expect(loaderCalls).toBe(0)

    const reservedRes = createMockResponse()
    await handler("feed", createMockRequest(), reservedRes.res)
    expect(reservedRes.getStatus()).toBe(404)
    expect(loaderCalls).toBe(0)

    const numericRedirectRes = createMockResponse()
    await handler("205", createMockRequest(), numericRedirectRes.res)
    expect(numericRedirectRes.getStatus()).toBe(301)
    expect(numericRedirectRes.headers.get("location")).toBe("/posts/canonical-slug-205.md")

    const oldSlugRedirectRes = createMockResponse()
    await handler("old-slug-205", createMockRequest(), oldSlugRedirectRes.res)
    expect(oldSlugRedirectRes.getStatus()).toBe(301)
    expect(oldSlugRedirectRes.headers.get("location")).toBe("/posts/canonical-slug-205.md")

    const slugOkRes = createMockResponse()
    await handler("canonical-slug-205", createMockRequest(), slugOkRes.res)
    expect(slugOkRes.getStatus()).toBe(200)
    expect(slugOkRes.headers.get("link")).toBe(
      '<https://blog.aquilaxk.site/posts/canonical-slug-205>; rel="canonical"'
    )

    const hangulSlugOkRes = createMockResponse()
    await handler("한글-슬러그", createMockRequest(), hangulSlugOkRes.res)
    expect(hangulSlugOkRes.getStatus()).toBe(200)
    expect(hangulSlugOkRes.headers.get("link")).toBe(
      '<https://blog.aquilaxk.site/posts/%ED%95%9C%EA%B8%80-%EC%8A%AC%EB%9F%AC%EA%B7%B8>; rel="canonical"'
    )

    const methodRes = createMockResponse()
    await handler("200", createMockRequest({ method: "POST" }), methodRes.res)
    expect(methodRes.getStatus()).toBe(405)
    expect(methodRes.headers.get("allow")).toBe("GET, HEAD")

    const okRes = createMockResponse()
    await handler("200", createMockRequest(), okRes.res)
    expect(okRes.getStatus()).toBe(200)
    expect(okRes.headers.get("content-type")).toBe(POST_MARKDOWN_CONTENT_TYPE)
    expect(okRes.headers.get("cache-control")).toBe("private, no-store")
    expect(okRes.headers.get("x-content-type-options")).toBe("nosniff")
    expect(okRes.headers.get("link")).toBe('<https://blog.aquilaxk.site/posts/200>; rel="canonical"')
    expect(okRes.headers.has("x-robots-tag")).toBe(false)
    expect(okRes.getBody()).toContain('id: "200"')
    expect(okRes.getBody()).toContain("# Zero-Downtime Migrations")

    const headRes = createMockResponse()
    await handler("200", createMockRequest({ method: "HEAD" }), headRes.res)
    expect(headRes.getStatus()).toBe(200)
    expect(headRes.getBody()).toBe("")

    const unlistedRes = createMockResponse()
    await handler("201", createMockRequest(), unlistedRes.res)
    expect(unlistedRes.getStatus()).toBe(200)
    expect(unlistedRes.headers.get("x-robots-tag")).toBe("noindex, nofollow")

    const privateRes = createMockResponse()
    await handler("202", createMockRequest(), privateRes.res)
    expect(privateRes.getStatus()).toBe(404)
    expect(privateRes.headers.get("cache-control")).toBe("private, no-store")

    const forbiddenRes = createMockResponse()
    await handler("403", createMockRequest(), forbiddenRes.res)
    expect(forbiddenRes.getStatus()).toBe(404)

    const errRes = createMockResponse()
    await handler("500", createMockRequest(), errRes.res)
    expect(errRes.getStatus()).toBe(503)
    expect(errRes.headers.get("retry-after")).toBe("300")
    expect(errRes.headers.get("cache-control")).toBe("no-store")

    const frontmatterDoc = buildPostMarkdownDocument(
      makePostDetail({ title: 'Title: "quoted"\n# injected', summary: "Line1\nLine2" }),
      "https://blog.aquilaxk.site"
    )
    expect(frontmatterDoc).toContain('title: "Title: \\"quoted\\" # injected"')
  })

  test("feed, json feed, and llms.txt GSSPs enforce surface isolation, HEAD, 405, and 503", async () => {
    const loader = async () => ({
      posts: [makePost()],
      totalCount: 1,
      pageNumber: 1,
      pageSize: 30,
    })

    for (const [factory, contentType] of [
      [() => createFeedServerSideProps(loader, { selfPath: "/rss.xml" }), "application/rss+xml; charset=utf-8"],
      [() => createJsonFeedServerSideProps(loader), JSON_FEED_CONTENT_TYPE],
      [() => createLlmsTxtServerSideProps(loader), LLMS_TXT_CONTENT_TYPE],
    ] as const) {
      const gssp = factory()
      const blocked = await gssp({
        req: createMockRequest({ host: CONFIG.surfaces.company.url.replace(/^https?:\/\//, "") }),
        res: createMockResponse().res,
        query: {},
        resolvedUrl: "/",
      })
      expect(blocked).toEqual({ notFound: true })

      const headOut = createMockResponse()
      await gssp({
        req: createMockRequest({ method: "HEAD" }),
        res: headOut.res,
        query: {},
        resolvedUrl: "/",
      })
      expect(headOut.getStatus()).toBe(200)
      expect(headOut.headers.get("content-type")).toBe(contentType)
      expect(headOut.getBody()).toBe("")

      const postOut = createMockResponse()
      await gssp({
        req: createMockRequest({ method: "POST" }),
        res: postOut.res,
        query: {},
        resolvedUrl: "/",
      })
      expect(postOut.getStatus()).toBe(405)
    }
  })

  test("buildBlogSitemapFields includes /about and /series while buildSitemapFields retains base contract", () => {
    const baseFields = buildSitemapFields(
      [makePost(), makePost({ id: "102", slug: "" })],
      "https://blog.aquilaxk.site"
    )
    expect(baseFields.map((f) => f.loc)).toEqual([
      "https://blog.aquilaxk.site",
      "https://blog.aquilaxk.site/posts/zero-downtime-migrations-101",
      "https://blog.aquilaxk.site/posts/102",
    ])

    const fullFields = buildBlogSitemapFields(
      [makePost(), makePost({ id: "102", slug: "" })],
      "https://blog.aquilaxk.site"
    )
    expect(fullFields.map((f) => f.loc)).toEqual([
      "https://blog.aquilaxk.site",
      "https://blog.aquilaxk.site/about",
      "https://blog.aquilaxk.site/series",
      "https://blog.aquilaxk.site/posts/zero-downtime-migrations-101",
      "https://blog.aquilaxk.site/posts/102",
    ])
  })

  test("seoJsonLd generates WebSite, ProfilePage, and CollectionPage schemas and P2 runtime cleanups hold", () => {
    const homeLd = buildHomePageJsonLd({
      siteUrl: "https://blog.aquilaxk.site/",
      title: "AquilaLog",
      description: "Notes",
      authorName: "aquilaXk",
      authorUrl: "https://blog.aquilaxk.site/about",
      language: "ko",
    })
    expect(homeLd).toMatchObject({
      "@type": "WebSite",
      url: "https://blog.aquilaxk.site",
      inLanguage: "ko-KR",
    })

    const aboutLd = buildAboutPageJsonLd({
      siteUrl: "https://blog.aquilaxk.site/",
      title: "About - AquilaLog",
      description: "Bio",
      personName: "aquilaXk",
      sameAs: ["https://github.com/aquilaXk", "javascript:alert(1)"],
      language: "en",
    })
    expect(aboutLd).toMatchObject({
      "@type": "ProfilePage",
      inLanguage: "en-US",
      mainEntity: {
        "@type": "Person",
        name: "aquilaXk",
        sameAs: ["https://github.com/aquilaXk"],
      },
    })

    const seriesLd = buildSeriesPageJsonLd({
      siteUrl: "https://blog.aquilaxk.site",
      title: "Series - AquilaLog",
      description: "Series list",
      groups: [{ name: "Ops", anchorId: "series-ops" }],
      language: "ko",
    })
    expect(seriesLd).toMatchObject({
      "@type": "CollectionPage",
      mainEntity: {
        "@type": "ItemList",
        numberOfItems: 1,
        itemListElement: [{ "@type": "ListItem", position: 1, name: "Ops", url: "https://blog.aquilaxk.site/series#series-ops" }],
      },
    })

    const rootLayoutSource = readRepoFile("src/layouts/RootLayout/index.tsx")
    expect(rootLayoutSource).not.toContain("window.console.error =")
    expect(rootLayoutSource).not.toContain("filteredConsoleError")

    const markdownRendererSource = readRepoFile("src/libs/markdown/MarkdownRenderer.tsx")
    expect(markdownRendererSource).not.toContain('import "katex/dist/katex.min.css"')
    expect(markdownRendererSource).toContain("KatexStylesheet")

    const editorWidgetsSource = readRepoFile("src/components/markdown-editor/markdownEditorWidgets.ts")
    expect(editorWidgetsSource).not.toContain('import "katex/dist/katex.min.css"')

    const feedExplorerSource = readRepoFile("src/routes/Feed/FeedExplorer.tsx")
    expect(feedExplorerSource).not.toContain("skipUrlSyncUntilMatchedRef")
    expect(feedExplorerSource).not.toContain("lastSyncedAsPathRef")
    expect(feedExplorerSource).not.toContain("useState<FeedSortMode>")

    const adminPostsSource = readRepoFile("src/routes/Admin/AdminPostsWorkspacePage.tsx")
    expect(adminPostsSource).not.toContain("setListScope(")
    expect(adminPostsSource).not.toContain("setListStatus(")
    expect(adminPostsSource).toContain("parsePostsWorkspaceQueryParams(router.query)")

    const siteConfigObj = CONFIG as Record<string, unknown>
    expect(siteConfigObj.auth).toBeUndefined()
    expect(siteConfigObj.revalidateTime).toBeUndefined()
  })
})
