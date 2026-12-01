import { expect, test } from "@playwright/test"
import crypto from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import React from "react"
import type { NextApiRequest, NextApiResponse } from "next"
import { mapPostDetail } from "src/apis/backend/posts/PostApiMappers"
import MetaConfig, { resolveOpenGraphLocale } from "src/components/MetaConfig"
import {
  buildOgCardSvg,
  getOgCardCacheStatsForTest,
  renderOgCardPngBuffer,
  resetOgCardCacheForTest,
} from "src/libs/og/ogCardRenderer.server"
import {
  MAX_OG_RAW_CATEGORY_PARAM_LENGTH,
  MAX_OG_RAW_QUERY_LENGTH,
  MAX_OG_RAW_TAGS_PARAM_LENGTH,
  MAX_OG_RAW_TITLE_PARAM_LENGTH,
  validateOgQueryAbuse,
} from "src/libs/og/ogUrl"
import { buildContentSecurityPolicy } from "src/libs/security/contentSecurityPolicy"
import { AQUILA_LANGUAGE_BOOTSTRAP_SCRIPT } from "src/libs/security/documentInlineScripts"
import { resolvePublicAdminProfileCacheControl } from "src/libs/server/adminProfile"
import ogHandler, { resetOgRateLimiterForTest } from "src/pages/api/og"
import { RIGHT_RAIL_HYBRID_MIN_VIEWPORT_PX } from "src/routes/Detail/PostDetail/PostDetailRailModel"
import { resolveHomeHeroDescription } from "src/routes/Feed/FeedExplorerHero"
import { resolvePostCardReadingMinutes } from "src/routes/Feed/PostList/PostCard"
import { toRepresentativeTagEntries } from "src/routes/Feed/TagList"
import {
  buildSeriesArchiveGroups,
  collectPublicSeriesPosts,
  SERIES_ARCHIVE_MAX_PAGES,
} from "src/routes/Series/SeriesArchiveModel"
import { SERIES_ARCHIVE_COPY } from "src/routes/Series/SeriesArchivePageView"
import type { TPost } from "src/types"

const makePost = (overrides: Partial<TPost> & { content?: string } = {}): TPost => ({
  id: "101",
  title: "테스트 게시글",
  slug: "101",
  date: { start_date: "2026-06-01T00:00:00Z" },
  createdTime: "2026-06-01T00:00:00Z",
  createdAt: "2026-06-01T00:00:00Z",
  modifiedAt: "2026-06-02T00:00:00Z",
  type: ["Post"],
  status: ["Public"],
  published: true,
  listed: true,
  tags: ["Backend"],
  category: ["Backend"],
  summary: "요약 텍스트입니다.",
  ...overrides,
})

const createMockRes = () => {
  const headers = new Map<string, string>()
  let statusCode = 200
  let jsonBody: unknown = undefined
  let sentBody: unknown = undefined
  let ended = false

  const res = {
    setHeader(name: string, value: string) {
      headers.set(name.toLowerCase(), String(value))
      return res
    },
    status(code: number) {
      statusCode = code
      return res
    },
    json(payload: unknown) {
      jsonBody = payload
      ended = true
      return res
    },
    send(payload: unknown) {
      sentBody = payload
      ended = true
      return res
    },
    end() {
      ended = true
      return res
    },
  } as unknown as NextApiResponse

  return {
    res,
    getState: () => ({ statusCode, headers, jsonBody, sentBody, ended }),
  }
}

const collectSourceFiles = (dir: string, acc: string[] = []): string[] => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectSourceFiles(full, acc)
    } else if (/\.(?:ts|tsx|js|jsx|css)$/.test(entry.name)) {
      acc.push(full)
    }
  }
  return acc
}

test.describe("P1 reader UX refresh unit regressions", () => {
  test("1. TagList folds single-use (1) tags when multi-post tags exist, preserves active tag, and falls back when all are 1", () => {
    const mixed: Array<[string, number]> = [
      ["JVM", 6],
      ["Spring", 4],
      ["Kafka", 2],
      ["OneOffA", 1],
      ["OneOffB", 1],
    ]
    expect(toRepresentativeTagEntries(mixed, undefined, 20, false)).toEqual([
      ["JVM", 6],
      ["Spring", 4],
      ["Kafka", 2],
    ])
    expect(toRepresentativeTagEntries(mixed, "OneOffB", 20, false)).toEqual([
      ["JVM", 6],
      ["Spring", 4],
      ["Kafka", 2],
      ["OneOffB", 1],
    ])
    expect(toRepresentativeTagEntries(mixed, undefined, 20, true)).toEqual(mixed)
    expect(toRepresentativeTagEntries(mixed, undefined, 0, false)).toEqual([])

    const onlySingleUse: Array<[string, number]> = [
      ["Alpha", 1],
      ["Beta", 1],
    ]
    expect(toRepresentativeTagEntries(onlySingleUse, undefined, 20, false)).toEqual(onlySingleUse)
  })

  test("1. resolveHomeHeroDescription respects homeIntroDescription, explicit empty string, and profileBio fallback", () => {
    const baseProfile = {
      username: "aquila",
      name: "Aquila",
      nickname: "Aquila",
      profileImageUrl: "/avatar.png",
    }
    expect(resolveHomeHeroDescription(null)).toBe("")
    expect(resolveHomeHeroDescription(undefined)).toBe("")
    expect(
      resolveHomeHeroDescription({
        ...baseProfile,
        homeIntroDescription: "  백엔드 아키텍처와 운영 노트를 기록합니다.  ",
        profileBio: "fallback bio",
      })
    ).toBe("백엔드 아키텍처와 운영 노트를 기록합니다.")
    // Explicit empty string must not revive fallback copy
    expect(
      resolveHomeHeroDescription({
        ...baseProfile,
        homeIntroDescription: "   ",
        profileBio: "fallback bio",
      })
    ).toBe("")
    expect(
      resolveHomeHeroDescription({
        ...baseProfile,
        profileBio: "  시스템 설계 엔지니어링 노트  ",
      })
    ).toBe("시스템 설계 엔지니어링 노트")
  })

  test("2. resolvePostCardReadingMinutes uses readingMinutes or content, never fabricates from summary", () => {
    expect(resolvePostCardReadingMinutes(makePost({ readingMinutes: 7.8 }))).toBe(7)
    expect(resolvePostCardReadingMinutes(makePost({ readingMinutes: 0 }))).toBeNull()
    expect(resolvePostCardReadingMinutes(makePost({ readingMinutes: -3 }))).toBeNull()
    expect(resolvePostCardReadingMinutes(makePost({ readingMinutes: Number.NaN }))).toBeNull()
    expect(
      resolvePostCardReadingMinutes(
        makePost({
          summary: "매우 긴 요약이 있더라도 본문이 없으면 읽기 시간을 지어내지 않는다.".repeat(20),
        })
      )
    ).toBeNull()
    expect(
      resolvePostCardReadingMinutes(
        makePost({
          content: "가".repeat(1200),
        })
      )
    ).toBe(3)
  })

  test("3. PostDetail 1280px+ 3-column and 1024px 2-column TOC-first layout contracts", () => {
    expect(RIGHT_RAIL_HYBRID_MIN_VIEWPORT_PX).toBe(1280)
    const detailStyles = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/PostDetail.styles.ts"),
      "utf8"
    )
    expect(detailStyles).toContain("@media (min-width: ${breakpoint.xl}px)")
    expect(detailStyles).toContain("minmax(0, var(--article-readable-width, 46.5rem))")
    expect(detailStyles).toContain("grid-column: 3;")
    expect(detailStyles).toContain("grid-row: 1;")
    expect(detailStyles).toContain("grid-row: 2;")
    expect(detailStyles).toContain("min-height: 28px;")
    expect(detailStyles).toContain("@media (pointer: coarse)")
  })

  test("4. mapPostDetail distinguishes dedicated cover thumbnail from body fallback and duplicated body diagram", async () => {
    const baseDto = {
      id: 42,
      title: "커버 테스트",
      content: "본문 시작\n\n![diagram](https://cdn.aquilaxk.site/body-diagram.png)\n\n끝",
      summary: "요약",
      summarySource: "MANUAL" as const,
      tags: ["Architecture"],
      category: ["Architecture"],
      createdAt: "2026-06-10T00:00:00Z",
      modifiedAt: "2026-06-10T00:00:00Z",
      published: true,
      listed: true,
    }

    const withDedicatedCover = await mapPostDetail(
      {
        ...baseDto,
        thumbnail: "https://cdn.aquilaxk.site/dedicated-cover.webp",
      },
      { allowTrustedContentHtml: false }
    )
    expect(withDedicatedCover.hasExplicitThumbnail).toBe(true)
    expect(withDedicatedCover.thumbnail).toBe("https://cdn.aquilaxk.site/dedicated-cover.webp")

    const withNoCover = await mapPostDetail(
      {
        ...baseDto,
        thumbnail: "",
      },
      { allowTrustedContentHtml: false }
    )
    expect(withNoCover.hasExplicitThumbnail).toBe(false)
    // OG fallback may still extract inline image, but PostHeaderThumbnail must not show it
    expect(withNoCover.thumbnail).toBe("https://cdn.aquilaxk.site/body-diagram.png")

    const withDuplicatedBodyImage = await mapPostDetail(
      {
        ...baseDto,
        thumbnail: "https://cdn.aquilaxk.site/body-diagram.png",
      },
      { allowTrustedContentHtml: false }
    )
    expect(withDuplicatedBodyImage.hasExplicitThumbnail).toBe(false)

    const withOriginPrefixedDuplicatedImage = await mapPostDetail(
      {
        ...baseDto,
        content: "본문\n\n![diagram](/post/api/v1/images/diagram.webp)",
        thumbnail: "https://api.aquilaxk.site/post/api/v1/images/diagram.webp#focusX=50&focusY=50",
      },
      { allowTrustedContentHtml: false }
    )
    expect(withOriginPrefixedDuplicatedImage.hasExplicitThumbnail).toBe(false)

    const thumbSource = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/PostHeaderThumbnail.tsx"),
      "utf8"
    )
    expect(thumbSource).toContain("aspect-ratio: 16 / 9;")
    expect(thumbSource).not.toContain("padding-bottom: 52%")
  })

  test("5. buildSeriesArchiveGroups orders episodes, excludes non-public posts, and collectPublicSeriesPosts enforces page cap", async () => {
    const groups = buildSeriesArchiveGroups([
      makePost({
        id: "20",
        title: "2편: GC 튜닝",
        seriesName: "  JVM 심화  ",
        seriesOrder: 2,
        modifiedAt: "2026-06-20T00:00:00Z",
        tags: ["Pinned", "backend::JVM", "GC"],
      }),
      makePost({
        id: "10",
        title: "1편: 메모리 구조",
        seriesName: "JVM 심화",
        seriesOrder: 1,
        modifiedAt: "2026-06-10T00:00:00Z",
        tags: ["JVM"],
      }),
      makePost({
        id: "10",
        title: "1편 중복",
        seriesName: "JVM 심화",
        seriesOrder: 1,
      }),
      makePost({
        id: "30",
        title: "비공개 초안",
        seriesName: "JVM 심화",
        seriesOrder: 3,
        published: false,
      }),
      makePost({
        id: "31",
        title: "비노출 글",
        seriesName: "JVM 심화",
        seriesOrder: 4,
        listed: false,
      }),
      makePost({
        id: "40",
        title: "단편 글",
        seriesName: null,
      }),
      makePost({
        id: "50",
        title: "오래된 시리즈",
        seriesName: "네트워크 기초",
        seriesOrder: null,
        createdAt: "2026-05-01T00:00:00Z",
        modifiedAt: "2026-05-01T00:00:00Z",
      }),
    ])

    expect(groups).toHaveLength(2)
    expect(groups[0].name).toBe("JVM 심화")
    expect(groups[0].postCount).toBe(2)
    expect(groups[0].items.map((item) => item.id)).toEqual(["10", "20"])
    expect(groups[0].tags).toEqual(["JVM", "GC"])
    expect(groups[1].name).toBe("네트워크 기초")

    // Infinite-looping loader must stop at SERIES_ARCHIVE_MAX_PAGES
    let calls = 0
    const capped = await collectPublicSeriesPosts(async ({ page = 1 }) => {
      calls += 1
      return {
        posts: [makePost({ id: String(page), seriesName: "무한시리즈", seriesOrder: page })],
        totalCount: 9999,
        pageNumber: page,
        pageSize: 1,
        hasNext: true,
      }
    })
    expect(calls).toBe(SERIES_ARCHIVE_MAX_PAGES)
    expect(capped).toHaveLength(SERIES_ARCHIVE_MAX_PAGES)

    // Verify SSR prefetch wiring & removal of ssr: false for PostDetailSeriesLookupCard
    const detailPageSource = readFileSync(
      path.resolve(__dirname, "../../src/libs/server/postDetailPage.ts"),
      "utf8"
    )
    const detailIndexSource = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/index.tsx"),
      "utf8"
    )
    expect(detailPageSource).toContain("queryKey.postSeries(postDetail.id, postDetail.seriesName)")
    expect(detailIndexSource).not.toMatch(/PostDetailSeriesLookupCard[\s\S]{0,160}ssr:\s*false/)
  })

  test("6. Font strategy removes unloaded Pretendard and non-standard font-weight across src/", () => {
    const srcRoot = path.resolve(__dirname, "../../src")
    const files = collectSourceFiles(srcRoot)
    const pretendardHits: string[] = []
    const nonStandardWeightHits: string[] = []
    const nonStandardWeightPattern =
      /(?:font-weight|fontWeight)[^;\n]*\b(?:450|520|540|550|560|580|620|640|650|660|680|720|740|750|760|780|820|850)\b/

    for (const file of files) {
      const content = readFileSync(file, "utf8")
      const rel = path.relative(srcRoot, file)
      if (/["']Pretendard["']/.test(content)) {
        pretendardHits.push(rel)
      }
      if (nonStandardWeightPattern.test(content)) {
        nonStandardWeightHits.push(rel)
      }
    }

    expect(pretendardHits).toEqual([])
    expect(nonStandardWeightHits).toEqual([])
  })

  test("7. MetaConfig emits og:locale and og:image dimensions, and CSP hashes language bootstrap script", () => {
    expect(resolveOpenGraphLocale("ko")).toBe("ko_KR")
    expect(resolveOpenGraphLocale("ko-KR")).toBe("ko_KR")
    expect(resolveOpenGraphLocale("en")).toBe("en_US")
    expect(resolveOpenGraphLocale("en-GB")).toBe("en_US")
    expect(resolveOpenGraphLocale("ja-JP")).toBe("ja_JP")

    const element = MetaConfig({
      title: "AquilaLog",
      description: "Engineering notes",
      type: "Website",
      locale: "en",
      image: "https://blog.aquilaxk.site/api/og?title=AquilaLog",
      url: "https://blog.aquilaxk.site/",
    }) as React.ReactElement<{ children?: React.ReactNode }>
    const collectMetaTags = (node: unknown, acc: Array<Record<string, unknown>> = []) => {
      if (!node) return acc
      if (Array.isArray(node)) {
        for (const item of node) collectMetaTags(item, acc)
        return acc
      }
      if (typeof node === "object" && "type" in node && "props" in node) {
        const el = node as { type: unknown; props?: Record<string, unknown> }
        if (el.type === "meta" && el.props) {
          acc.push(el.props)
        }
        if (el.props?.children) {
          collectMetaTags(el.props.children, acc)
        }
      }
      return acc
    }
    const metaTags = collectMetaTags(element)
    expect(metaTags).toContainEqual({ property: "og:locale", content: "en_US" })
    expect(metaTags).toContainEqual({
      property: "og:image",
      content: "https://blog.aquilaxk.site/api/og?title=AquilaLog",
    })
    expect(metaTags).toContainEqual({ property: "og:image:width", content: "1200" })
    expect(metaTags).toContainEqual({ property: "og:image:height", content: "630" })

    const expectedHash = `'sha256-${crypto
      .createHash("sha256")
      .update(AQUILA_LANGUAGE_BOOTSTRAP_SCRIPT, "utf8")
      .digest("base64")}'`
    const csp = buildContentSecurityPolicy({ includeUnsafeEval: false })
    expect(csp).toContain(expectedHash)
    const scriptDirective = csp.split(";").find((part) => part.trim().startsWith("script-src ")) ?? ""
    expect(scriptDirective).not.toContain("'unsafe-inline'")

    // Non-default language SSR responses must never emit public s-maxage Cache-Control (CDN cache poisoning prevention)
    expect(
      resolvePublicAdminProfileCacheControl({
        debugSsr: false,
        hasAuthCookie: false,
        hasNonDefaultLanguage: true,
        source: "published",
      })
    ).toBe("private, no-store")
    expect(
      resolvePublicAdminProfileCacheControl({
        debugSsr: false,
        hasAuthCookie: false,
        hasNonDefaultLanguage: false,
        source: "published",
      })
    ).toContain("public,")

    const seriesPageSource = readFileSync(
      path.resolve(__dirname, "../../src/pages/series.tsx"),
      "utf8"
    )
    expect(seriesPageSource).toContain('initialLanguage !== "en"')

    // _document.tsx must derive data-ssr-lang from actual pageProps.initialLanguage, not raw request cookie
    const documentSource = readFileSync(
      path.resolve(__dirname, "../../src/pages/_document.tsx"),
      "utf8"
    )
    expect(documentSource).toContain("pageProps?.initialLanguage")
    expect(documentSource).not.toContain("ctx.req?.headers?.cookie")
  })

  test("8. /api/og enforces editorial 1px hairline SVG, query abuse rejection, SLRU scan resistance, and per-IP miss rate limit", async () => {
    resetOgCardCacheForTest()
    resetOgRateLimiterForTest()

    const svg = buildOgCardSvg({
      title: "JVM 메모리 모델과 G1GC 튜닝",
      category: "Backend",
      tags: ["JVM", "GC"],
    })
    expect(svg).toContain('stroke-width="1"')
    expect(svg).toContain('height="3"')
    expect(svg).toContain('<clipPath id="og-card-clip">')
    expect(svg).not.toContain('stroke-width="3"')

    // Query abuse validation
    expect(validateOgQueryAbuse({ title: "OK", category: "Backend", tags: "JVM,GC" })).toBeNull()
    expect(validateOgQueryAbuse({ title: "OK", utm_source: "spam" })).toMatch(/Unsupported query parameter/)
    expect(validateOgQueryAbuse({ title: "x".repeat(MAX_OG_RAW_TITLE_PARAM_LENGTH + 1) })).toMatch(/exceeds maximum length/)
    expect(validateOgQueryAbuse({ category: "x".repeat(MAX_OG_RAW_CATEGORY_PARAM_LENGTH + 1) })).toMatch(/exceeds maximum length/)
    expect(validateOgQueryAbuse({ tags: "x".repeat(MAX_OG_RAW_TAGS_PARAM_LENGTH + 1) })).toMatch(/exceeds maximum length/)
    expect(validateOgQueryAbuse({ title: ["a", "b", "c", "d", "e"] })).toMatch(/Too many values/)

    // SLRU scan-resistance: 2 hits promote to Protected; 20 one-hit spam queries cannot evict Protected
    const hotParams = { title: "Hot Article", category: "Backend", tags: ["Core"] }
    const firstHot = await renderOgCardPngBuffer(hotParams)
    const secondHot = await renderOgCardPngBuffer(hotParams)
    expect(secondHot).toBe(firstHot)
    expect(getOgCardCacheStatsForTest().protectedSize).toBe(1)

    for (let i = 0; i < 20; i += 1) {
      await renderOgCardPngBuffer({ title: `One-hit Spam ${i}`, category: "Spam", tags: [] })
    }
    const statsAfterScan = getOgCardCacheStatsForTest()
    expect(statsAfterScan.protectedSize).toBe(1)
    expect(statsAfterScan.probationSize).toBe(16)
    const thirdHot = await renderOgCardPngBuffer(hotParams)
    expect(thirdHot).toBe(firstHot)

    // API handler: rejects unsupported query param & raw query > MAX_OG_RAW_QUERY_LENGTH with 400
    {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: "/api/og?title=ok&evil=1",
          query: { title: "ok", evil: "1" },
          headers: {},
          socket: { remoteAddress: "203.0.113.10" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(400)
      expect(getState().headers.get("cache-control")).toBe("no-store")
    }

    {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: `/api/og?title=${"a".repeat(MAX_OG_RAW_QUERY_LENGTH + 10)}`,
          query: { title: "a" },
          headers: {},
          socket: { remoteAddress: "203.0.113.10" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(400)
    }

    // API handler: per-IP cache-miss rate limit blocks 13th miss with 429, while cached hit still succeeds (200)
    resetOgRateLimiterForTest()
    for (let i = 0; i < 12; i += 1) {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: `/api/og?title=RateMiss${i}`,
          query: { title: `RateMiss${i}` },
          headers: {},
          socket: { remoteAddress: "203.0.113.77" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(200)
    }

    {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: "/api/og?title=RateMiss12OverBudget",
          query: { title: "RateMiss12OverBudget" },
          headers: {},
          socket: { remoteAddress: "203.0.113.77" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(429)
      expect(Number(getState().headers.get("retry-after"))).toBeGreaterThanOrEqual(1)
    }

    // Cached hot card must still serve 200 even after miss budget is exhausted
    {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: "/api/og?title=Hot+Article&category=Backend&tags=Core",
          query: { title: "Hot Article", category: "Backend", tags: "Core" },
          headers: {},
          socket: { remoteAddress: "203.0.113.77" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(200)
      expect(getState().headers.get("content-type")).toBe("image/png")
    }

    // IPv6 canonicalization: alternate textual representations of the same IPv6 share one miss budget
    resetOgCardCacheForTest()
    resetOgRateLimiterForTest()
    const ipv6Forms = [
      "2001:db8::1",
      "2001:DB8::1",
      "2001:0db8:0000:0000:0000:0000:0000:0001",
    ]
    for (let i = 0; i < 12; i += 1) {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: `/api/og?title=Ipv6Miss${i}`,
          query: { title: `Ipv6Miss${i}` },
          headers: {},
          socket: { remoteAddress: ipv6Forms[i % ipv6Forms.length] },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(200)
    }
    {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: "/api/og?title=Ipv6MissOverBudget",
          query: { title: "Ipv6MissOverBudget" },
          headers: {},
          socket: { remoteAddress: "2001:db8:0:0:0:0:0:1" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(429)
    }

    // Concurrency cap: >4 concurrent uncached renders shed excess load with 503 + Retry-After: 5
    resetOgCardCacheForTest()
    resetOgRateLimiterForTest()
    const concurrentRuns = await Promise.all(
      Array.from({ length: 8 }, (_, idx) => {
        const mock = createMockRes()
        return ogHandler(
          {
            method: "GET",
            url: `/api/og?title=ConcurrentBurst${idx}`,
            query: { title: `ConcurrentBurst${idx}` },
            headers: {},
            socket: { remoteAddress: `203.0.113.${100 + idx}` },
          } as unknown as NextApiRequest,
          mock.res
        ).then(() => mock.getState())
      })
    )
    const okCount = concurrentRuns.filter((state) => state.statusCode === 200).length
    const busyStates = concurrentRuns.filter((state) => state.statusCode === 503)
    expect(okCount).toBe(4)
    expect(busyStates).toHaveLength(4)
    for (const state of busyStates) {
      expect(state.headers.get("retry-after")).toBe("5")
      expect(state.headers.get("cache-control")).toBe("no-store")
    }

    // Inflight coalescing: 4 concurrent requests for the SAME uncached key consume only 1 miss budget token
    resetOgCardCacheForTest()
    resetOgRateLimiterForTest()
    const coalescedRuns = await Promise.all(
      Array.from({ length: 4 }, () => {
        const mock = createMockRes()
        return ogHandler(
          {
            method: "GET",
            url: "/api/og?title=CoalescedCard",
            query: { title: "CoalescedCard" },
            headers: {},
            socket: { remoteAddress: "203.0.113.200" },
          } as unknown as NextApiRequest,
          mock.res
        ).then(() => mock.getState())
      })
    )
    expect(coalescedRuns.every((state) => state.statusCode === 200)).toBe(true)
    // Remaining budget should still allow 11 more unique misses (total 12), blocking only the 13th
    for (let i = 0; i < 11; i += 1) {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: `/api/og?title=PostCoalesce${i}`,
          query: { title: `PostCoalesce${i}` },
          headers: {},
          socket: { remoteAddress: "203.0.113.200" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(200)
    }
    {
      const { res, getState } = createMockRes()
      await ogHandler(
        {
          method: "GET",
          url: "/api/og?title=PostCoalesceOver",
          query: { title: "PostCoalesceOver" },
          headers: {},
          socket: { remoteAddress: "203.0.113.200" },
        } as unknown as NextApiRequest,
        res
      )
      expect(getState().statusCode).toBe(429)
    }

    resetOgCardCacheForTest()
    resetOgRateLimiterForTest()
  })

  test("9. Editorial benchmark refinements: non-duplicate series kicker, article-column cover placement, wide detail header alignment, and OG vector tag chips / multi-line wrapping", () => {
    // Series archive kicker must never duplicate the H1 heading in either locale
    expect(SERIES_ARCHIVE_COPY.ko.kicker).not.toBe(SERIES_ARCHIVE_COPY.ko.title)
    expect(SERIES_ARCHIVE_COPY.en.kicker.toLowerCase()).not.toBe(SERIES_ARCHIVE_COPY.en.title.toLowerCase())

    // Detail page places dedicated cover inside <article> (keeping 3-column sidebar & TOC above the fold)
    // and aligns sticky Header outer width to the 80rem 3-column grid on /posts/[id]
    const postDetailSrc = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/index.tsx"),
      "utf8"
    )
    expect(postDetailSrc).toContain('placement="article"')
    expect(postDetailSrc).toContain("showThumbnail={false}")
    const rootLayoutSrc = readFileSync(
      path.resolve(__dirname, "../../src/layouts/RootLayout/index.tsx"),
      "utf8"
    )
    expect(rootLayoutSrc).toContain("<Header fullWidth={isPostDetailRoute}")
    const headerSrc = readFileSync(
      path.resolve(__dirname, "../../src/layouts/RootLayout/Header/index.tsx"),
      "utf8"
    )
    expect(headerSrc).toContain('&[data-full-width="true"]')
    expect(headerSrc).toContain("max-width: 80rem;")

    // Symmetric 3-column desktop grid aligned to 80rem header, WCAG >=24px sidebar tags,
    // mobile series card flex-wrap overflow guard, focus-visible series tags, and min-height sort controls
    const detailStylesSrc = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/PostDetail.styles.ts"),
      "utf8"
    )
    expect(detailStylesSrc).toContain("minmax(184px, 208px)")
    expect(detailStylesSrc).toContain("min-height: 24px;")

    const seriesCardSrc = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/PostDetailSeriesCard.tsx"),
      "utf8"
    )
    expect(seriesCardSrc).toContain("flex-wrap: wrap;")
    expect(seriesCardSrc).toContain("grid-template-columns: minmax(0, 1fr);")
    expect(seriesCardSrc).toContain("className=\"seriesHeaderMain\"")
    expect(seriesCardSrc).toContain("min-width: 0;")

    const seriesBadgeSrc = readFileSync(
      path.resolve(__dirname, "../../src/routes/Detail/PostDetail/PostHeaderSeriesBadge.tsx"),
      "utf8"
    )
    expect(seriesBadgeSrc).toContain("@media (hover: hover)")
    expect(seriesBadgeSrc).not.toContain("headerSeriesSep")

    const seriesArchiveStylesSrc = readFileSync(
      path.resolve(__dirname, "../../src/routes/Series/SeriesArchive.styles.ts"),
      "utf8"
    )
    expect(seriesArchiveStylesSrc).toContain(".seriesTagVisual")
    expect(seriesArchiveStylesSrc).toMatch(/\.seriesTagChip\s*\{[\s\S]*&:focus-visible/)

    const feedStylesSrc = readFileSync(
      path.resolve(__dirname, "../../src/routes/Feed/FeedExplorer.styles.ts"),
      "utf8"
    )
    expect(feedStylesSrc).not.toMatch(/(?<![-\w])height:\s*(?:32|44)px;/)
    expect(feedStylesSrc).toContain("margin-left: -0.625rem;")

    // OG SVG renders optically grouped vector tag chip <rect>s, suppresses duplicate edition label,
    // skips overflowing tags cleanly, and handles 0-tag & long 3-line titles without overlap
    const chipRectPattern = /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="36" rx="4" ry="4"/g

    const singleLineWithTags = buildOgCardSvg({
      title: "JVM 메모리 모델과 G1GC 튜닝 실전",
      category: "Performance",
      tags: ["JVM", "GC", "Performance"],
    })
    const singleLineChips = Array.from(singleLineWithTags.matchAll(chipRectPattern))
    expect(singleLineChips).toHaveLength(3)
    const singleLineChipY = Number(singleLineChips[0]?.[2])
    expect(singleLineChipY).toBeGreaterThanOrEqual(290)
    expect(singleLineChipY).toBeLessThanOrEqual(365)

    const zeroTagCard = buildOgCardSvg({
      title: "단편 기술 노트",
      category: "Backend",
      tags: [],
    })
    expect(Array.from(zeroTagCard.matchAll(chipRectPattern))).toHaveLength(0)
    expect(zeroTagCard).not.toContain("<text")

    // Duplicate "ENGINEERING NOTE" category must suppress the right-hand edition label
    const duplicateEditionCard = buildOgCardSvg({
      title: "단편 기술 노트",
      category: "Engineering Note",
      tags: [],
    })
    const nonDuplicateEditionCard = buildOgCardSvg({
      title: "단편 기술 노트",
      category: "Backend",
      tags: [],
    })
    const countPaths = (svg: string) => (svg.match(/<path d="/g) ?? []).length
    expect(countPaths(duplicateEditionCard)).toBe(countPaths(nonDuplicateEditionCard) - 1)

    const longCategoryAndOverflowTags = buildOgCardSvg({
      title: "분산 시스템 장애 격리와 서킷 브레이커 백프레셔 설계 전략을 프로덕션 트래픽에서 실측하고 검증한 기록 정리",
      category: "VERY LONG CATEGORY NAME THAT REACHES NEAR THE RIGHT SIDE",
      tags: ["ExtremelyLongTagAlphaBetaGammaDelta", "ExtremelyLongTagEpsilonZetaEtaTheta", "ExtremelyLongTagIotaKappaLambdaMu"],
    })
    expect(longCategoryAndOverflowTags).toContain('<clipPath id="og-card-clip">')
    expect(longCategoryAndOverflowTags).not.toContain("<text")
    const overflowChips = Array.from(longCategoryAndOverflowTags.matchAll(chipRectPattern))
    for (const match of overflowChips) {
      const rightEdge = Number(match[1]) + Number(match[3])
      const chipBottom = Number(match[2]) + 36
      expect(rightEdge).toBeLessThanOrEqual(1096)
      expect(chipBottom).toBeLessThanOrEqual(454)
    }
  })
})
