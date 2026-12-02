import { expect, test } from "@playwright/test"
import type { GetServerSidePropsContext } from "next"
import { CONFIG } from "../site.config"
import summaryFixtures from "../contracts/platform/summary-fixtures.json"
import type { ExplorePostsPage } from "../src/apis/backend/posts"
import { createFeedServerSideProps } from "../src/pages/feed"
import {
  buildRssFeedXml,
  collectRssFeedPosts,
  RSS_FEED_CONTENT_TYPE,
} from "../src/libs/rssFeed"
import type { TPost, TPostStatus } from "../src/types"

const makePost = (
  id: number,
  status: TPostStatus[] = ["Public"],
  timestamps: { createdTime?: string; modifiedTime?: string } = {}
): TPost => ({
  id: String(id),
  date: { start_date: `2026-06-${String((id % 28) + 1).padStart(2, "0")}` },
  type: ["Post"],
  slug: `rss-post-${id}`,
  title: `RSS Post ${id}`,
  status,
  createdTime: timestamps.createdTime ?? `2026-06-${String((id % 28) + 1).padStart(2, "0")}T00:00:00.000Z`,
  ...(timestamps.modifiedTime ? { modifiedTime: timestamps.modifiedTime } : {}),
  summary: `RSS summary ${id}`,
  fullWidth: false,
})

const noneSummaryFixture = summaryFixtures.fixtures.find((fixture) => fixture.id === "none-no-fallback")
if (!noneSummaryFixture) throw new Error("missing imported summary fixture: none-no-fallback")

const createPagedLoader =
  (posts: TPost[], requestedPages: number[]) =>
  async ({ page, pageSize }: { page?: number; pageSize?: number }): Promise<ExplorePostsPage> => {
    const safePage = page ?? 1
    const safePageSize = pageSize ?? 30
    requestedPages.push(safePage)
    const start = (safePage - 1) * safePageSize

    return {
      posts: posts.slice(start, start + safePageSize),
      totalCount: posts.length,
      pageNumber: safePage,
      pageSize: safePageSize,
      paginationMode: "page",
    }
  }

test.describe("RSS feed contract", () => {
  test("collects only public feed posts and sorts newest first", async () => {
    const newestPublicPost = makePost(1, ["Public"], {
      createdTime: "2026-06-20T00:00:00.000Z",
      modifiedTime: "2026-06-21T00:00:00.000Z",
    })
    const olderPublicPost = makePost(2, ["Public"], {
      createdTime: "2026-06-10T00:00:00.000Z",
    })
    const privatePost = makePost(3, ["Private"], {
      createdTime: "2026-06-22T00:00:00.000Z",
    })
    const detailOnlyPost = makePost(4, ["PublicOnDetail"], {
      createdTime: "2026-06-23T00:00:00.000Z",
    })
    const requestedPages: number[] = []

    const posts = await collectRssFeedPosts(
      createPagedLoader([olderPublicPost, privatePost, detailOnlyPost, newestPublicPost], requestedPages),
      { pageSize: 2 }
    )

    expect(requestedPages).toEqual([1, 2])
    expect(posts.map((post) => post.id)).toEqual(["1", "2"])
  })

  test("builds valid RSS XML with canonical item URLs", () => {
    const xml = buildRssFeedXml(
      [
        makePost(1, ["Public"], {
          createdTime: "2026-06-20T00:00:00.000Z",
          modifiedTime: "2026-06-21T00:00:00.000Z",
        }),
      ],
      {
        siteUrl: "https://example.com/",
        title: "AquilaLog",
        description: "RSS contract",
        lang: "ko-KR",
      }
    )

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(xml).toContain(
      '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">'
    )
    expect(xml).toContain("<link>https://example.com</link>")
    expect(xml).toContain(
      '<atom:link href="https://example.com/feed" rel="self" type="application/rss+xml; charset=utf-8" />'
    )
    expect(xml).toContain('<guid isPermaLink="true">https://example.com/posts/rss-post-1</guid>')
    expect(xml).toContain("<pubDate>Sat, 20 Jun 2026 00:00:00 GMT</pubDate>")
  })

  test("caps RSS collection to recent bounded items without scanning hundreds of pages", async () => {
    const requestedPages: number[] = []
    const posts = Array.from({ length: 120 }, (_, index) =>
      makePost(index + 1, ["Public"], {
        createdTime: `2026-06-${String(28 - Math.floor(index / 5)).padStart(2, "0")}T${String(23 - (index % 24)).padStart(2, "0")}:00:00.000Z`,
      })
    )

    const collected = await collectRssFeedPosts(createPagedLoader(posts, requestedPages), {
      pageSize: 20,
    })

    expect(requestedPages).toEqual([1, 2, 3])
    expect(collected).toHaveLength(50)
  })

  test("includes dc:creator and escaped category tags in RSS items", () => {
    const postWithMeta = {
      ...makePost(2),
      author: [{ id: "1", name: "Aquila <Dev>" }],
      tags: ["Next.js & React", "TypeScript", "  "],
    }
    const xml = buildRssFeedXml([postWithMeta], {
      siteUrl: "https://example.com",
      title: "AquilaLog",
      description: "RSS contract",
      lang: "ko-KR",
    })

    expect(xml).toContain("<dc:creator>Aquila &lt;Dev&gt;</dc:creator>")
    expect(xml).toContain("<category>Next.js &amp; React</category>")
    expect(xml).toContain("<category>TypeScript</category>")
  })

  test("NONE canonical summary는 RSS item description을 title이나 placeholder로 대체하지 않는다", () => {
    const xml = buildRssFeedXml(
      [
        {
          ...makePost(35),
          title: noneSummaryFixture.title,
          summary: noneSummaryFixture.expected?.summary,
        },
      ],
      {
        siteUrl: "https://example.com",
        title: "AquilaLog",
        description: "RSS contract",
        lang: "ko-KR",
      }
    )
    const item = xml.slice(xml.indexOf("<item>"), xml.indexOf("</item>") + "</item>".length)

    expect(item).not.toContain("<description>")
  })

  test("feed route writes 200 RSS response headers and XML body", async () => {
    const chunks: string[] = []
    const headers = new Map<string, string>()
    const res = {
      statusCode: 0,
      setHeader: (name: string, value: string) => headers.set(name.toLowerCase(), value),
      write: (chunk: string) => chunks.push(chunk),
      end: () => undefined,
    }

    const getServerSideProps = createFeedServerSideProps(
      createPagedLoader([makePost(1), makePost(2, ["Private"])], [])
    )

    await getServerSideProps({ res } as unknown as GetServerSidePropsContext)

    expect(res.statusCode).toBe(200)
    expect(headers.get("content-type")).toBe(RSS_FEED_CONTENT_TYPE)
    expect(headers.get("cache-control")).toBe(
      "public, s-maxage=600, stale-while-revalidate=3600, stale-if-error=86400"
    )
    expect(chunks.join("")).toContain("<title>RSS Post 1</title>")
    expect(chunks.join("")).not.toContain("RSS Post 2")
  })

  test("feed route returns 503 with Retry-After when collection fails", async () => {
    const chunks: string[] = []
    const headers = new Map<string, string>()
    const res = {
      statusCode: 0,
      setHeader: (name: string, value: string) => headers.set(name.toLowerCase(), value),
      write: (chunk: string) => chunks.push(chunk),
      end: () => undefined,
    }
    const originalError = console.error
    console.error = () => undefined

    try {
      const getServerSideProps = createFeedServerSideProps(async () => {
        throw new Error("backend unavailable")
      })

      await getServerSideProps({ res } as unknown as GetServerSidePropsContext)

      expect(res.statusCode).toBe(503)
      expect(headers.get("retry-after")).toBe("300")
      expect(headers.get("cache-control")).toBe("no-store")
      expect(chunks.join("")).toBe("Service Unavailable")
      expect(chunks.join("")).not.toContain("<rss")
    } finally {
      console.error = originalError
    }
  })

  test("feed route returns 404 without calling backend on company and product hosts", async () => {
    const companyHost = CONFIG.surfaces.company.url.replace(/^https?:\/\//, "")
    const productHost = CONFIG.surfaces.product.url.replace(/^https?:\/\//, "")

    for (const host of [
      companyHost,
      `${companyHost}:443`,
      `${companyHost}.`,
      `${companyHost}.:443`,
      productHost,
      `${productHost}:443`,
      `${productHost}.`,
      `${companyHost.toUpperCase()}, proxy.internal`,
    ]) {
      let loaderCalled = false
      const getServerSideProps = createFeedServerSideProps(async () => {
        loaderCalled = true
        return { posts: [], totalCount: 0, pageNumber: 1, pageSize: 50, hasMore: false }
      })
      const res = {
        statusCode: 0,
        setHeader: () => undefined,
        write: () => undefined,
        end: () => undefined,
      }

      const result = await getServerSideProps({
        req: { headers: { host } },
        res,
      } as unknown as GetServerSidePropsContext)

      expect(result).toEqual({ notFound: true })
      expect(loaderCalled).toBe(false)
      expect(res.statusCode).toBe(0)
    }
  })
})
