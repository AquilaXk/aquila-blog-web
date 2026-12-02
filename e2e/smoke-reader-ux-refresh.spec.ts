import { expect, test, type Page } from "@playwright/test"
import {
  createExplorePost,
  mockAvatarAsset,
  mockPublicAdminProfile,
} from "./helpers/smokeFixtures"

const COVER_PNG_BYTES = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAHklEQVR42mP8z8BQz0AEYBxVSF+FJA1Gg0YDowEA6x0BA0+84xUAAAAASUVORK5CYII=",
  "base64"
)

const mockSeriesFeed = async (page: Page) => {
  await mockAvatarAsset(page)
  await mockPublicAdminProfile(page)
  const posts = [
    createExplorePost({
      id: 9501,
      title: "JVM 메모리 모델과 힙 영역 이해",
      summary: "JVM 힙 구조와 TLAB 할당 경로를 프로덕션 관점에서 정리합니다.",
      tags: ["JVM", "Performance"],
      category: ["Backend"],
      seriesName: "JVM 심화 시리즈",
      seriesOrder: 1,
      createdAt: "2026-06-01T00:00:00Z",
      modifiedAt: "2026-06-05T00:00:00Z",
    }),
    createExplorePost({
      id: 9502,
      title: "G1GC Pause Time 튜닝 실전",
      summary: "Humongous 할당과 Mixed GC 주기를 실측 데이터로 분석합니다.",
      tags: ["JVM", "GC"],
      category: ["Backend"],
      seriesName: "JVM 심화 시리즈",
      seriesOrder: 2,
      createdAt: "2026-06-10T00:00:00Z",
      modifiedAt: "2026-06-12T00:00:00Z",
    }),
    createExplorePost({
      id: 9503,
      title: "단편 글: Caddy TLS 설정 메모",
      summary: "시리즈에 속하지 않는 단편 노트입니다.",
      tags: ["Infra"],
      category: ["Infra"],
      seriesName: null,
      seriesOrder: null,
      createdAt: "2026-06-08T00:00:00Z",
      modifiedAt: "2026-06-08T00:00:00Z",
    }),
  ]

  await page.route("**/post/api/v1/posts/feed**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        content: posts,
        pageSize: 30,
        hasNext: false,
        nextCursor: null,
        pageable: {
          pageNumber: 0,
          pageSize: 30,
          totalElements: posts.length,
          totalPages: 1,
        },
      }),
    })
  })

  await page.route("**/post/api/v1/posts/series", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        series: [
          {
            seriesName: "JVM 심화 시리즈",
            postCount: 2,
            latestUpdatedAt: "2026-06-12T00:00:00Z",
            tags: ["JVM", "Performance", "GC"],
            items: [
              {
                id: 9501,
                title: "JVM 메모리 모델과 힙 영역 이해",
                summary: "JVM 힙 구조와 TLAB 할당 경로를 프로덕션 관점에서 정리합니다.",
                seriesOrder: 1,
                createdAt: "2026-06-01T00:00:00Z",
                modifiedAt: "2026-06-05T00:00:00Z",
              },
              {
                id: 9502,
                title: "G1GC Pause Time 튜닝 실전",
                summary: "Humongous 할당과 Mixed GC 주기를 실측 데이터로 분석합니다.",
                seriesOrder: 2,
                createdAt: "2026-06-10T00:00:00Z",
                modifiedAt: "2026-06-12T00:00:00Z",
              },
            ],
          },
        ],
        totalSeriesCount: 1,
        totalPostCount: 2,
      }),
    })
  })

  await page.route("**/post/api/v1/posts/tags", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([
        { tag: "JVM", count: 2 },
        { tag: "Performance", count: 1 },
        { tag: "GC", count: 1 },
        { tag: "Infra", count: 1 },
      ]),
    })
  })
}

test.describe("P1 reader UX refresh E2E smoke", () => {
  test("홈 피드 단일 OSS(timlrx) 카드 위계와 ISR 영문 쿠키 새로고침·og:locale 연동을 검증한다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSeriesFeed(page)

    await page.goto("/")
    const card = page.locator('[data-ui="feed-post-card"]').filter({
      hasText: "JVM 메모리 모델과 힙 영역 이해",
    })
    await expect(card).toBeVisible()
    // 단일 OSS(timlrx) 리스트 카드: 점 배지·칩 박스 없이 날짜 -> 제목 -> 텍스트 태그 -> 요약 순서를 유지
    await expect(card.locator(".seriesBadge")).toHaveCount(0)
    await expect(card.locator(".tagRow .tagLink")).toHaveText(["JVM", "Performance"])

    const order = await card.evaluate((el) => {
      const title = el.querySelector("h2")?.getBoundingClientRect()
      const tags = el.querySelector(".tagRow")?.getBoundingClientRect()
      const summary = el.querySelector(".summary")?.getBoundingClientRect()
      if (!title || !tags || !summary) return null
      return {
        titleTop: Math.round(title.top),
        tagsTop: Math.round(tags.top),
        summaryTop: Math.round(summary.top),
      }
    })
    expect(order).not.toBeNull()
    if (order) {
      expect(order.titleTop).toBeLessThan(order.tagsTop)
      expect(order.tagsTop).toBeLessThan(order.summaryTop)
    }

    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "ko_KR")

    // 영문 전환 후 새로고침 시 head 부트스트랩 스크립트가 body 페인트 전 data-aquila-lang-pending을 걸었다가
    // 하이드레이션 직후 해제하며 en-US / og:locale=en_US로 정착한다
    await page.getByRole("button", { name: "Switch to English" }).click()
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "en_US")
    await page.addInitScript(() => {
      const win = window as Window & { __langBootstrapLog?: Array<{ op: string; value: string | null }> }
      win.__langBootstrapLog = []
      const origSet = Element.prototype.setAttribute
      const origRemove = Element.prototype.removeAttribute
      Element.prototype.setAttribute = function (name: string, value: string) {
        if (name === "data-aquila-lang-pending") {
          win.__langBootstrapLog?.push({ op: "set", value })
        }
        return origSet.apply(this, [name, value])
      }
      Element.prototype.removeAttribute = function (name: string) {
        if (name === "data-aquila-lang-pending") {
          win.__langBootstrapLog?.push({ op: "remove", value: null })
        }
        return origRemove.apply(this, [name])
      }
    })
    await page.reload()
    await expect(page.getByRole("heading", { level: 1, name: "Recent Posts" })).toBeVisible()
    await expect(page.locator("html")).toHaveAttribute("lang", "en-US")
    await expect(page.locator("html")).toHaveAttribute("data-ssr-lang", "ko")
    await expect(page.locator("html")).not.toHaveAttribute("data-aquila-lang-pending")
    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "en_US")
    const bootstrapLog = await page.evaluate(
      () => (window as Window & { __langBootstrapLog?: Array<{ op: string; value: string | null }> }).__langBootstrapLog ?? []
    )
    expect(bootstrapLog[0]).toEqual({ op: "set", value: "en" })
    expect(bootstrapLog.some((entry) => entry.op === "remove")).toBe(true)
  })

  test("공개 /series 아카이브 페이지가 헤어라인 목록으로 렌더링되고 모바일(390px/320px)에서도 overflow가 없다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSeriesFeed(page)

    await page.goto("/series")
    await expect(page.locator('[data-ui="series-archive-shell"]')).toBeVisible()
    await expect(page.getByRole("heading", { level: 1, name: "연재 시리즈" })).toBeVisible()
    await expect(page.locator(".seriesPageKicker")).toHaveCount(0)
    await expect(page.locator(".seriesCardIndex")).toHaveCount(0)
    const seriesSections = page.locator('[data-ui="series-archive-card"]')
    await expect(seriesSections).toHaveCount(1)
    await expect(seriesSections.first().getByRole("heading", { level: 2, name: "JVM 심화 시리즈" })).toBeVisible()
    await expect(seriesSections.first().locator(".seriesEpisodeLink .episodeTitle")).toHaveText([
      "JVM 메모리 모델과 힙 영역 이해",
      "G1GC Pause Time 튜닝 실전",
    ])
    await expect(seriesSections.first().locator(".seriesStartLink")).toHaveAttribute("href", "/posts/9501")
    await expect(page.getByText("단편 글: Caddy TLS 설정 메모")).toHaveCount(0)

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
    }

    // 클라이언트 페치(/series shell) 완료 후에도 URL 해시 대상 시리즈 섹션으로 자동 스크롤된다
    await page.setViewportSize({ width: 1440, height: 700 })
    const seriesNames = ["최신 시리즈 A", "시리즈 B", "시리즈 C", "시리즈 D", "목표 시리즈 & 해시"]
    const multiSeriesGroups = seriesNames.map((seriesName, groupIdx) => {
      const items = [0, 1].map((itemIdx) => {
        const idx = groupIdx * 2 + itemIdx
        const dateIso = `2026-06-${String(20 - idx).padStart(2, "0")}T00:00:00Z`
        return {
          id: 9700 + idx,
          title: `연재 글 ${idx + 1}`,
          summary: `요약 ${idx + 1}`,
          seriesOrder: itemIdx + 1,
          createdAt: dateIso,
          modifiedAt: dateIso,
        }
      })
      return {
        seriesName,
        postCount: items.length,
        latestUpdatedAt: items[0].modifiedAt,
        tags: ["Backend"],
        items,
      }
    })
    const multiSeriesPosts = multiSeriesGroups.flatMap((group) =>
      group.items.map((item) =>
        createExplorePost({
          ...item,
          tags: group.tags,
          category: ["Backend"],
          seriesName: group.seriesName,
        })
      )
    )
    await page.unroute("**/post/api/v1/posts/series")
    await page.route("**/post/api/v1/posts/series", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          series: multiSeriesGroups,
          totalSeriesCount: multiSeriesGroups.length,
          totalPostCount: multiSeriesPosts.length,
        }),
      })
    })
    await page.unroute("**/post/api/v1/posts/feed**")
    await page.route("**/post/api/v1/posts/feed**", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          content: multiSeriesPosts,
          pageSize: 30,
          hasNext: false,
          nextCursor: null,
          pageable: { pageNumber: 0, pageSize: 30, totalElements: multiSeriesPosts.length, totalPages: 1 },
        }),
      })
    })
    const targetAnchor = encodeURIComponent("목표 시리즈 & 해시")
    await page.goto("about:blank")
    await page.goto(`/series#${targetAnchor}`)
    await expect(page.locator('[data-ui="series-archive-card"]')).toHaveCount(5)
    await expect
      .poll(async () =>
        page.evaluate((id) => {
          const el = document.getElementById(id)
          if (!el) return -1
          return Math.round(window.scrollY)
        }, targetAnchor)
      )
      .toBeGreaterThan(200)
    const anchorPos = await page.evaluate((id) => {
      const el = document.getElementById(id)
      return {
        scrollY: Math.round(window.scrollY),
        top: el ? Math.round(el.getBoundingClientRect().top) : 9999,
      }
    }, targetAnchor)
    expect(anchorPos.scrollY).toBeGreaterThan(200)
    expect(anchorPos.top).toBeLessThan(700)
  })

  test("포스트 상세는 단일 OSS 2열(1024px)과 cover.hiddenInSingle을 유지하고 헤더 폭 점프 없이 하단 시리즈 목록을 렌더링한다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSeriesFeed(page)

    await page.goto("/")
    const homeHeaderWidth = await page
      .locator('[data-ui="app-header"] .container')
      .evaluate((el) => Math.round(el.getBoundingClientRect().width))

    await page.route("**/post/api/v1/images/mock-dedicated-cover.png", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "image/png",
        body: COVER_PNG_BYTES,
      })
    })
    await page.route("**/post/api/v1/posts/9601/hit", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ resultCode: "200-1", msg: "ok", data: { hitCount: 12 } }),
      })
    })
    await page.route("**/post/api/v1/posts/9601/series", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          seriesName: "JVM 심화 시리즈",
          items: [
            { id: 9601, title: "전용 커버와 시리즈가 있는 글", seriesOrder: 1 },
            { id: 9602, title: "다음 연재 글", seriesOrder: 2 },
          ],
        }),
      })
    })
    await page.route("**/post/api/v1/posts/9601", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 9601,
          createdAt: "2026-06-15T00:00:00Z",
          modifiedAt: "2026-06-15T00:00:00Z",
          authorId: 1,
          authorName: "Aquila",
          authorUsername: "aquila",
          authorProfileImageUrl: "/avatar.png",
          title: "전용 커버와 시리즈가 있는 글",
          content: "## 개요\n\n전용 커버가 있어도 단일 글 화면에서는 본문이 첫 화면에 바로 시작됩니다.",
          thumbnail: "/post/api/v1/images/mock-dedicated-cover.png",
          seriesName: "JVM 심화 시리즈",
          seriesOrder: 1,
          summary: "타이포그래피 중심 단일 글 헤더와 하단 연재 목록 검증",
          summarySource: "MANUAL",
          tags: ["JVM"],
          category: ["Backend"],
          published: true,
          listed: true,
          likesCount: 3,
          hitCount: 12,
          actorCanModify: false,
          actorCanDelete: false,
        }),
      })
    })

    await page.goto("/posts/9601")
    await expect(page.getByRole("heading", { level: 1, name: "전용 커버와 시리즈가 있는 글" })).toBeVisible()

    // 홈과 글 상세의 헤더 컨테이너 폭이 1024px(64rem)로 정확히 일치한다 (폭 점프 금지)
    const detailHeaderWidth = await page
      .locator('[data-ui="app-header"] .container')
      .evaluate((el) => Math.round(el.getBoundingClientRect().width))
    expect(detailHeaderWidth).toBe(homeHeaderWidth)
    expect(detailHeaderWidth).toBe(1024)

    // cover.hiddenInSingle 유지 및 상단 시리즈 점 배지 미노출
    await expect(page.locator(".thumbnailTrigger")).toHaveCount(0)
    await expect(page.locator('[data-ui="post-header-series"]')).toHaveCount(0)
    await expect(page.locator("#post-series-card")).toBeVisible()
    await expect(page.locator("#post-series-card .seriesArchiveLink")).toHaveAttribute(
      "href",
      "/series#JVM%20%EC%8B%AC%ED%99%94%20%EC%8B%9C%EB%A6%AC%EC%A6%88"
    )

    // 320px/390px 모바일에서 긴 시리즈 제목이 가로 오버플로우를 만들지 않는다
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 })
      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)
    }
  })

  test("/api/og 엔드포인트는 정상 요청에 PNG를 반환하고 비허용 쿼리 남용은 400으로 차단한다", async ({ request }) => {
    const okRes = await request.get("/api/og?title=AquilaLog+Editorial&category=Backend&tags=JVM,GC")
    expect(okRes.status()).toBe(200)
    expect(okRes.headers()["content-type"]).toContain("image/png")
    const body = await okRes.body()
    expect(body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true)

    const abuseRes = await request.get("/api/og?title=OK&utm_source=spam")
    expect(abuseRes.status()).toBe(400)
    expect(abuseRes.headers()["cache-control"]).toBe("no-store")
  })
})
