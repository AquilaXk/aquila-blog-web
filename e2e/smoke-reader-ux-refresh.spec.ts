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
  test("홈 피드 PostCard 위계(제목→요약→시리즈/태그)와 ISR 영문 쿠키 새로고침·og:locale 연동을 검증한다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSeriesFeed(page)

    await page.goto("/")
    const card = page.locator('[data-ui="feed-post-card"]').filter({
      hasText: "JVM 메모리 모델과 힙 영역 이해",
    })
    await expect(card).toBeVisible()
    await expect(card.locator(".seriesBadge")).toContainText("JVM 심화 시리즈")
    await expect(card.locator(".seriesBadge")).toHaveAttribute("href", "/series#JVM%20%EC%8B%AC%ED%99%94%20%EC%8B%9C%EB%A6%AC%EC%A6%88")

    // 제목 -> 요약 -> 푸터 메타(시리즈 배지 + 태그 칩) 수직 순서 보장
    const order = await card.evaluate((el) => {
      const title = el.querySelector("h2")?.getBoundingClientRect()
      const summary = el.querySelector(".summary")?.getBoundingClientRect()
      const footer = el.querySelector(".cardFooterMeta")?.getBoundingClientRect()
      if (!title || !summary || !footer) return null
      return {
        titleTop: Math.round(title.top),
        summaryTop: Math.round(summary.top),
        footerTop: Math.round(footer.top),
      }
    })
    expect(order).not.toBeNull()
    if (order) {
      expect(order.titleTop).toBeLessThan(order.summaryTop)
      expect(order.summaryTop).toBeLessThan(order.footerTop)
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

  test("공개 /series 아카이브 페이지가 연재 순서대로 묶어 렌더링되고 모바일에서도 overflow가 없다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockSeriesFeed(page)

    await page.goto("/series")
    await expect(page.locator('[data-ui="series-archive-shell"]')).toBeVisible()
    await expect(page.getByRole("heading", { level: 1, name: "연재 시리즈" })).toBeVisible()
    const seriesCards = page.locator('[data-ui="series-archive-card"]')
    await expect(seriesCards).toHaveCount(1)
    await expect(seriesCards.first().getByRole("heading", { level: 2, name: "JVM 심화 시리즈" })).toBeVisible()
    await expect(seriesCards.first().locator(".seriesEpisodeLink .episodeTitle")).toHaveText([
      "JVM 메모리 모델과 힙 영역 이해",
      "G1GC Pause Time 튜닝 실전",
    ])
    await expect(seriesCards.first().locator(".seriesStartLink")).toHaveAttribute("href", "/posts/9501")
    await expect(page.getByText("단편 글: Caddy TLS 설정 메모")).toHaveCount(0)

    await page.setViewportSize({ width: 390, height: 844 })
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1)

    // 클라이언트 페치(/series shell) 완료 후에도 URL 해시 대상 시리즈 카드로 자동 스크롤된다
    await page.setViewportSize({ width: 1440, height: 700 })
    const multiSeriesPosts = Array.from({ length: 10 }, (_, idx) =>
      createExplorePost({
        id: 9700 + idx,
        title: `연재 글 ${idx + 1}`,
        summary: `요약 ${idx + 1}`,
        tags: ["Backend"],
        category: ["Backend"],
        seriesName:
          idx < 2
            ? "최신 시리즈 A"
            : idx < 4
              ? "시리즈 B"
              : idx < 6
                ? "시리즈 C"
                : idx < 8
                  ? "시리즈 D"
                  : "목표 시리즈 & 해시",
        seriesOrder: (idx % 2) + 1,
        createdAt: `2026-06-${String(20 - idx).padStart(2, "0")}T00:00:00Z`,
        modifiedAt: `2026-06-${String(20 - idx).padStart(2, "0")}T00:00:00Z`,
      })
    )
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

  test("포스트 상세는 전용 커버 설정 시 16:9 썸네일과 상단 시리즈 배지를 노출하고, 커버 미설정 시 숨긴다", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await mockAvatarAsset(page)
    await mockPublicAdminProfile(page)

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
          authorProfileImageDirectUrl: "/avatar.png",
          title: "전용 커버와 시리즈가 있는 글",
          content: "## 개요\n\n전용 커버와 연재 시리즈 배지를 함께 검증합니다.",
          thumbnail: "/post/api/v1/images/mock-dedicated-cover.png",
          seriesName: "JVM 심화 시리즈",
          seriesOrder: 1,
          summary: "전용 커버 16:9 비율과 상단 시리즈 배지 검증",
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

    const headerSeries = page.locator('[data-ui="post-header-series"]')
    await expect(headerSeries).toBeVisible()
    await expect(headerSeries.locator(".headerSeriesJump")).toHaveAttribute("href", "#post-series-card")
    await expect(headerSeries.locator(".headerSeriesArchiveLink")).toHaveAttribute(
      "href",
      "/series#JVM%20%EC%8B%AC%ED%99%94%20%EC%8B%9C%EB%A6%AC%EC%A6%88"
    )
    await expect(page.locator("#post-series-card")).toBeVisible()

    const thumbBox = await page.locator(".thumbnailTrigger").boundingBox()
    expect(thumbBox).not.toBeNull()
    if (thumbBox) {
      const ratio = thumbBox.width / thumbBox.height
      expect(Math.abs(ratio - 16 / 9)).toBeLessThan(0.08)
    }

    // 커버가 없는 글은 타이포 중심 헤더를 유지하며 thumbnailTrigger를 렌더하지 않는다
    await page.route("**/post/api/v1/posts/9602/hit", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ resultCode: "200-1", msg: "ok", data: { hitCount: 2 } }),
      })
    })
    await page.route("**/post/api/v1/posts/9602", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          id: 9602,
          createdAt: "2026-06-16T00:00:00Z",
          modifiedAt: "2026-06-16T00:00:00Z",
          authorId: 1,
          authorName: "Aquila",
          authorUsername: "aquila",
          authorProfileImageDirectUrl: "/avatar.png",
          title: "커버 없는 타이포 헤더 글",
          content: "## 본문\n\n커버 이미지가 없는 일반 기술 글입니다.",
          thumbnail: "",
          summary: "",
          summarySource: "NONE",
          tags: ["Infra"],
          category: [],
          published: true,
          listed: true,
          likesCount: 0,
          hitCount: 2,
          actorCanModify: false,
          actorCanDelete: false,
        }),
      })
    })

    await page.goto("/posts/9602")
    await expect(page.getByRole("heading", { level: 1, name: "커버 없는 타이포 헤더 글" })).toBeVisible()
    await expect(page.locator(".thumbnailTrigger")).toHaveCount(0)
    await expect(page.locator('[data-ui="post-header-series"]')).toHaveCount(0)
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
