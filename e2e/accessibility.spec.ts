import { expect, test, type Page, type Route, type TestInfo } from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
import { mockAdminPostsWorkspaceEndpoints } from "./helpers/mobileLayoutFixtures"
import { mockPublicAdminProfile } from "./helpers/smokeFixtures"

const AVATAR_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9WlH0WkAAAAASUVORK5CYII="
const AVATAR_PNG = Buffer.from(AVATAR_PNG_BASE64, "base64")
const testBaseUrl = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000"
const localDraftStorageKey = "admin.editor.localDraft.create.v3"
const adminMember = {
  id: 1,
  username: "qa-admin",
  nickname: "aquila",
  isAdmin: true,
}

const mockAvatarAsset = async (page: Page) => {
  await page.route("**/avatar.png", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: AVATAR_PNG,
    })
  })
}

const mockAnonymousSession = async (page: Page) => {
  await page.route("**/member/api/v1/auth/me", async (route) => {
    await route.fulfill({
      status: 401,
      contentType: "application/json",
      body: JSON.stringify({ resultCode: "401-1", msg: "로그인 후 이용해주세요.", data: null }),
    })
  })
}

const fulfillJson = async (route: Route, data: unknown) => {
  await route.fulfill({
    contentType: "application/json",
    body: JSON.stringify(data),
  })
}

const setSchemeCookie = async (page: Page, scheme: "light" | "dark") => {
  await page.context().addCookies([
    {
      name: "scheme",
      value: scheme,
      url: testBaseUrl,
      sameSite: "Lax",
    },
  ])
}

const mockAuthenticatedEditor = async (page: Page) => {
  await page.route("**/member/api/v1/auth/me", async (route) => {
    await fulfillJson(route, adminMember)
  })
  await page.route("**/post/api/v1/posts/tags", async (route) => {
    await fulfillJson(route, [])
  })
  await page.route("**/post/api/v1/posts/temp", async (route) => {
    await fulfillJson(route, {
      resultCode: "200-1",
      msg: "temp draft",
      data: {
        id: 990,
        title: "임시글",
        content: "",
        summary: "",
        summarySource: "NONE",
        published: false,
        listed: false,
        tempDraft: true,
      },
    })
  })
  await page.addInitScript(
    ({ storageKey }) => {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          title: "접근성 launch gate 작성 테스트",
          content: "# 접근성 Editor\n\nkeyboard-only 점검용 본문입니다.",
          summary: "접근성 editor gate",
          summarySource: "MANUAL",
          summaryIntent: { kind: "manual", summary: "접근성 editor gate" },
          thumbnailUrl: "",
          thumbnailFocusX: 50,
          thumbnailFocusY: 50,
          thumbnailZoom: 1,
          tags: ["a11y"],
          category: "",
          visibility: "PUBLIC_UNLISTED",
          savedAt: new Date().toISOString(),
          source: { kind: "create" },
        })
      )
    },
    { storageKey: localDraftStorageKey }
  )
}

const mockFeedEndpoints = async (page: Page) => {
  await mockPublicAdminProfile(page)

  await page.route("**/post/api/v1/posts/feed**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        content: [
          {
            id: 1601,
            createdAt: "2026-03-22T00:00:00Z",
            modifiedAt: "2026-03-22T00:00:00Z",
            authorId: 1,
            authorName: "관리자",
            authorUsername: "aquila",
            authorProfileImgUrl: "/avatar.png",
            title: "접근성 점검용 피드 카드",
            summary: "A11y smoke",
            summarySource: "MANUAL",
            tags: ["a11y"],
            category: ["테스트"],
            published: true,
            listed: true,
            likesCount: 1,
            hitCount: 10,
          },
        ],
        pageable: {
          pageNumber: 0,
          pageSize: 30,
          totalElements: 1,
          totalPages: 1,
        },
      }),
    })
  })

  await page.route("**/post/api/v1/posts/search**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        content: [],
        pageable: {
          pageNumber: 0,
          pageSize: 30,
          totalElements: 0,
          totalPages: 0,
        },
      }),
    })
  })

  await page.route("**/post/api/v1/posts/explore**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        content: [],
        pageable: {
          pageNumber: 0,
          pageSize: 30,
          totalElements: 0,
          totalPages: 0,
        },
      }),
    })
  })

  await page.route("**/post/api/v1/posts/tags", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify([{ tag: "a11y", count: 1 }]),
    })
  })
}

const mockEmptyFeedEndpoints = async (page: Page) => {
  await mockPublicAdminProfile(page)

  const emptyPage = {
    content: [],
    pageable: {
      pageNumber: 0,
      pageSize: 30,
      totalElements: 0,
      totalPages: 0,
    },
  }

  await page.route("**/post/api/v1/posts/feed**", async (route) => {
    await fulfillJson(route, emptyPage)
  })
  await page.route("**/post/api/v1/posts/search**", async (route) => {
    await fulfillJson(route, emptyPage)
  })
  await page.route("**/post/api/v1/posts/explore**", async (route) => {
    await fulfillJson(route, emptyPage)
  })
  await page.route("**/post/api/v1/posts/tags", async (route) => {
    await fulfillJson(route, [])
  })
}

const mockDetailEndpoint = async (page: Page) => {
  await page.route("**/post/api/v1/posts/991", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: 991,
        createdAt: "2026-03-22T00:00:00Z",
        modifiedAt: "2026-03-22T00:00:00Z",
        authorId: 1,
        authorName: "관리자",
        authorUsername: "aquila",
        authorProfileImageUrl: "/avatar.png",
        title: "접근성 상세 점검",
        content: "## 본문 제목\n\n접근성 점검용 문단입니다.",
        summary: "접근성 상세 점검",
        summarySource: "MANUAL",
        tags: ["a11y"],
        category: ["테스트"],
        published: true,
        listed: true,
        likesCount: 1,
        hitCount: 10,
        actorCanModify: false,
        actorCanDelete: false,
      }),
    })
  })

  await page.route("**/post/api/v1/posts/991/hit", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        resultCode: "200-1",
        msg: "ok",
        data: { hitCount: 11 },
      }),
    })
  })

}

const expectLaunchGateAccessibility = async (page: Page, testInfo: TestInfo, label: string) => {
  await expect
    .poll(async () =>
      page.evaluate(() => ({
        bootstrap: document.documentElement.getAttribute("data-aquila-scheme-bootstrap"),
        bootstrapSource: document.documentElement.getAttribute("data-aquila-scheme-bootstrap-source"),
        styleCount: document.querySelectorAll('style[data-aquila-scheme-bootstrap-style="true"]').length,
      }))
    )
    .toEqual({ bootstrap: null, bootstrapSource: null, styleCount: 0 })

  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa"])
    .analyze()

  const criticalOrSerious = results.violations.filter((violation) =>
    ["critical", "serious"].includes(violation.impact || "")
  )
  const moderate = results.violations
    .filter((violation) => violation.impact === "moderate")
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      helpUrl: violation.helpUrl,
      nodes: violation.nodes.map((node) => ({
        target: node.target,
        failureSummary: node.failureSummary,
      })),
    }))

  await testInfo.attach(`${label}-axe-moderate-triage.json`, {
    body: JSON.stringify(moderate, null, 2),
    contentType: "application/json",
  })

  expect(criticalOrSerious).toEqual([])
}

const expectPrimaryLandmarks = async (page: Page) => {
  await expect(page.locator("main").first()).toBeVisible()
  await expect.poll(async () => page.locator("h1").count()).toBeGreaterThanOrEqual(1)
}

/**
 * 독립 표면은 자기 <main>·<header>·<footer>를 소유한다. RootLayout이 그 위에 <main>을 한 겹 더
 * 씌우면 main 랜드마크가 중첩되고, 표면의 header/footer는 main 자손이 되어 banner/contentinfo
 * 역할을 잃는다. 두 증상은 화면에 아무 흔적을 남기지 않으므로 개수로만 실측할 수 있다.
 */
const expectStandaloneSurfaceLandmarks = async (page: Page) => {
  await expect(page.locator("main")).toHaveCount(1)
  await expect(page.getByRole("banner")).toHaveCount(1)
  await expect(page.getByRole("contentinfo")).toHaveCount(1)
}

const expectNoHorizontalOverflow = async (page: Page) => {
  const snapshot = await page.evaluate(() => ({
    viewportWidth: window.innerWidth,
    htmlScrollWidth: document.documentElement.scrollWidth,
    bodyScrollWidth: document.body.scrollWidth,
    zoom: Number.parseFloat(window.getComputedStyle(document.documentElement).zoom || "1") || 1,
  }))
  const maxScrollWidth = Math.ceil(snapshot.viewportWidth * snapshot.zoom)

  expect(snapshot.htmlScrollWidth).toBeLessThanOrEqual(maxScrollWidth)
  expect(snapshot.bodyScrollWidth).toBeLessThanOrEqual(maxScrollWidth)
}

test.beforeEach(async ({ page }) => {
  await mockAvatarAsset(page)
  await mockAnonymousSession(page)
  await mockPublicAdminProfile(page)
})

test("홈 피드 주요 영역은 reduced motion과 landmark 계약에서 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await mockFeedEndpoints(page)
  await page.goto("/")
  await expect(page.locator("main")).toBeVisible()
  await expect(page.locator("h1").first()).toBeVisible()
  await expect(page.getByLabel(/Search posts by keyword|키워드로 게시글 검색/)).toBeVisible()
  await expectPrimaryLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "home-reduced-motion")
})

test("홈 피드 PostCard는 keyboard focus ring을 pointer capability와 무관하게 노출한다", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: testBaseUrl,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 393, height: 852 },
  })
  const page = await context.newPage()

  try {
    await mockAvatarAsset(page)
    await mockAnonymousSession(page)
    await mockFeedEndpoints(page)
    await page.goto("/")

    const firstCard = page.locator('[data-ui="feed-post-card"] a.postTitleLink').first()
    await expect(firstCard).toBeVisible()
    const coarsePointerState = await page.evaluate(() => ({
      hoverNone: window.matchMedia("(hover: none)").matches,
      pointerCoarse: window.matchMedia("(pointer: coarse)").matches,
    }))
    expect(coarsePointerState.hoverNone || coarsePointerState.pointerCoarse).toBe(true)

    for (let index = 0; index < 16; index += 1) {
      if (await firstCard.evaluate((node) => node === document.activeElement)) break
      await page.keyboard.press("Tab")
    }

    await expect(firstCard).toBeFocused()
    const focusRing = await firstCard.evaluate((node) => {
      const style = getComputedStyle(node)
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        outlineColor: style.outlineColor,
        outlineOffset: style.outlineOffset,
      }
    })

    expect(focusRing.outlineStyle).not.toBe("none")
    expect(Number.parseFloat(focusRing.outlineWidth)).toBeGreaterThanOrEqual(2)
    expect(focusRing.outlineColor).not.toBe("rgba(0, 0, 0, 0)")
    expect(Number.parseFloat(focusRing.outlineOffset)).toBeGreaterThanOrEqual(2)
  } finally {
    await context.close()
  }
})

test("상세 본문의 200% zoom 상태는 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  await mockDetailEndpoint(page)
  await page.goto("/posts/991")
  await expect(page.getByRole("heading", { name: "접근성 상세 점검" })).toBeVisible()
  await page.addStyleTag({ content: "html { zoom: 2; }" })
  await expectNoHorizontalOverflow(page)
  await expectPrimaryLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "detail-content-zoom")
})

test("모바일 header와 관리자 로그인은 keyboard-only 진입에서 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  await page.setViewportSize({ width: 393, height: 852 })
  await mockFeedEndpoints(page)
  await page.goto("/")

  const menuButton = page.getByRole("button", { name: "메뉴" })
  await expect(menuButton).toBeVisible()
  await expect(menuButton).toHaveAttribute("aria-expanded", "false")
  await menuButton.click()
  await expect(menuButton).toHaveAttribute("aria-expanded", "true")
  await expect(page.getByRole("link", { name: /(?:글|Notes|Posts)/ })).toBeVisible()
  await expect(page.getByRole("link", { name: /(?:소개|About)/ })).toBeVisible()
  await expect(page.getByRole("button", { name: "테마 전환" })).toHaveCount(0)
  await expectNoHorizontalOverflow(page)
  await expectLaunchGateAccessibility(page, testInfo, "mobile-header")

  await page.keyboard.press("Escape")
  await expect(menuButton).toHaveAttribute("aria-expanded", "false")

  await page.setViewportSize({ width: 1024, height: 768 })
  await page.route("**/member/api/v1/auth/admin-email/request", async (route) => {
    await fulfillJson(route, {
      data: {
        challengeId: "accessibility-challenge-1234567890",
        expiresInSeconds: 600,
      },
    })
  })
  await page.goto("/admin/login")

  const adminLoginHeading = page.getByRole("heading", { name: "관리자 로그인" })
  const emailField = page.getByLabel("이메일", { exact: true })
  const saveEmailCheckbox = page.getByLabel("이메일 저장")
  const keepSignedInCheckbox = page.getByLabel("로그인 유지")
  const requestCodeButton = page.getByRole("button", { name: "인증 코드 받기" })
  await expect(adminLoginHeading).toBeVisible()
  await expect(emailField).toBeVisible()
  await emailField.focus()
  await expect(emailField).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(saveEmailCheckbox).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(keepSignedInCheckbox).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(requestCodeButton).toBeFocused()

  await emailField.fill("admin@example.com")
  await requestCodeButton.click()

  const codeField = page.getByLabel("인증 코드")
  const resetEmailButton = page.getByRole("button", { name: "이메일 다시 입력" })
  const resendCodeButton = page.getByRole("button", { name: "인증 코드 재전송" })
  const loginButton = page.getByRole("button", { name: "로그인", exact: true })
  await expect(codeField).toBeVisible()
  await codeField.focus()
  await expect(codeField).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(resetEmailButton).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(resendCodeButton).toBeFocused()
  await page.keyboard.press("Tab")
  await expect(loginButton).toBeFocused()
  await expectPrimaryLandmarks(page)
  await expectNoHorizontalOverflow(page)
  await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)))
  await expectLaunchGateAccessibility(page, testInfo, "admin-login")
})

test("관리자 글 목록 surface는 심각도 높은 접근성 위반이 없다", async ({ page }, testInfo) => {
  await mockAdminPostsWorkspaceEndpoints(page)

  await page.goto("/admin/posts")
  await expect(page.getByRole("heading", { name: "글 관리" })).toBeVisible()
  await expect(page.getByRole("navigation").first()).toBeVisible()
  await expect(page.getByLabel("글 검색")).toBeVisible()
  const allScopeButton = page.getByRole("button", { name: "전체", exact: true })
  const deletedScopeButton = page.getByRole("button", { name: "삭제됨" })
  await expect(allScopeButton).toHaveAttribute("aria-pressed", "true")
  await expect(deletedScopeButton).toHaveAttribute("aria-pressed", "false")
  await deletedScopeButton.click()
  await expect(allScopeButton).toHaveAttribute("aria-pressed", "false")
  await expect(deletedScopeButton).toHaveAttribute("aria-pressed", "true")
  await expectPrimaryLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "admin-posts")
})

test("editor 작성 surface는 keyboard landmark와 심각도 높은 접근성 위반 gate를 통과한다", async ({
  page,
}, testInfo) => {
  await setSchemeCookie(page, "dark")
  await mockAuthenticatedEditor(page)

  await page.goto("/admin/editor/new?source=local-draft")
  await expect(page.locator("html")).toHaveAttribute("data-aquila-scheme", "light")
  await page.getByLabel("복구할 브라우저 초안").selectOption(localDraftStorageKey)
  await page.getByRole("button", { name: "복구", exact: true }).click()
  await expect(page.getByPlaceholder("제목을 입력하세요").first()).toHaveValue("접근성 launch gate 작성 테스트")
  await expect(page.getByRole("heading", { level: 1, name: "글 편집" })).toBeVisible()
  await expect(page.getByTestId("markdown-editor")).toBeVisible()
  await expect(page.getByLabel("Markdown 본문")).toBeVisible()
  await expect(page.locator(".cm-scroller")).toHaveAttribute("tabindex", "0")
  await page.getByLabel("Markdown 본문").focus()
  await expect(page.getByLabel("Markdown 본문")).toBeFocused()
  await expectPrimaryLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "editor-authoring")
})

test("피드 empty state는 keyboard와 screen-reader landmark gate를 통과한다", async ({ page }, testInfo) => {
  await mockEmptyFeedEndpoints(page)

  await page.goto("/")
  await expect(page.getByRole("heading", { name: "아직 게시글이 없습니다." })).toBeVisible()
  await page.getByLabel(/Search posts by keyword|키워드로 게시글 검색/).fill("없는검색어")
  await expect(page.getByRole("heading", { name: "검색 결과가 없습니다." })).toBeVisible()
  await expectPrimaryLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "feed-empty-state")
})

test("회사 소개 표면은 데스크톱·모바일 폭에서 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  // 브랜드 블루는 blue 스케일에서 대비를 넘기는 단계만 쓴다. 그 판정을 여기서 실측한다.
  await page.goto("/company")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "회사 소개 둘러보기" })).toBeVisible()
  await expectPrimaryLandmarks(page)
  await expectStandaloneSurfaceLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "company-surface-desktop")

  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalOverflow(page)
  await expectLaunchGateAccessibility(page, testInfo, "company-surface-phone")
})

test("EasySubway 제품 표면은 데스크톱·모바일 폭에서 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  // 이 표면은 방문자 테마 쿠키와 무관하게 에디토리얼 라이트 톤으로 고정된다. 다크 쿠키에서도 대비를 확인한다.
  await setSchemeCookie(page, "dark")
  await page.goto("/easysubway")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "제품 소개 둘러보기" })).toBeVisible()
  await expectPrimaryLandmarks(page)
  await expectStandaloneSurfaceLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "easysubway-surface-desktop")

  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalOverflow(page)
  await expectLaunchGateAccessibility(page, testInfo, "easysubway-surface-phone")
})

test("EasyOffice 다운로드 표면은 데스크톱·모바일 폭에서 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  await page.goto("/download?os=macos")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByRole("navigation", { name: "다운로드 둘러보기" })).toBeVisible()
  await expectPrimaryLandmarks(page)
  await expectStandaloneSurfaceLandmarks(page)
  await expectLaunchGateAccessibility(page, testInfo, "easyoffice-download-desktop")

  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalOverflow(page)
  await expectLaunchGateAccessibility(page, testInfo, "easyoffice-download-phone")
})

test("연재 시리즈 아카이브(/series)는 데스크톱·모바일 폭에서 심각도 높은 접근성 위반이 없다", async ({
  page,
}, testInfo) => {
  await page.route("**/post/api/v1/posts/series", async (route) => {
    await fulfillJson(route, {
      series: [
        {
          seriesName: "접근성 연재 시리즈",
          postCount: 2,
          latestUpdatedAt: "2026-06-06T00:00:00Z",
          tags: ["a11y", "JVM"],
          items: [
            {
              id: 1701,
              title: "접근성 연재 1편",
              summary: "연재 요약 1",
              seriesOrder: 1,
              createdAt: "2026-06-01T00:00:00Z",
              modifiedAt: "2026-06-05T00:00:00Z",
            },
            {
              id: 1702,
              title: "접근성 연재 2편",
              summary: "연재 요약 2",
              seriesOrder: 2,
              createdAt: "2026-06-03T00:00:00Z",
              modifiedAt: "2026-06-06T00:00:00Z",
            },
          ],
        },
      ],
      totalSeriesCount: 1,
      totalPostCount: 2,
    })
  })

  await page.route("**/post/api/v1/posts/feed**", async (route) => {
    await fulfillJson(route, {
      content: [
        {
          id: 1701,
          createdAt: "2026-06-01T00:00:00Z",
          modifiedAt: "2026-06-05T00:00:00Z",
          authorId: 1,
          authorName: "Aquila",
          authorUsername: "aquila",
          authorProfileImgUrl: "/avatar.png",
          title: "접근성 연재 1편",
          summary: "연재 요약 1",
          summarySource: "MANUAL",
          tags: ["a11y", "JVM"],
          category: ["Backend"],
          seriesName: "접근성 연재 시리즈",
          seriesOrder: 1,
          published: true,
          listed: true,
          likesCount: 2,
          hitCount: 20,
        },
        {
          id: 1702,
          createdAt: "2026-06-03T00:00:00Z",
          modifiedAt: "2026-06-06T00:00:00Z",
          authorId: 1,
          authorName: "Aquila",
          authorUsername: "aquila",
          authorProfileImgUrl: "/avatar.png",
          title: "접근성 연재 2편",
          summary: "연재 요약 2",
          summarySource: "MANUAL",
          tags: ["a11y"],
          category: ["Backend"],
          seriesName: "접근성 연재 시리즈",
          seriesOrder: 2,
          published: true,
          listed: true,
          likesCount: 4,
          hitCount: 35,
        },
      ],
      hasNext: false,
      nextCursor: null,
      pageable: {
        pageNumber: 0,
        pageSize: 30,
        totalElements: 2,
        totalPages: 1,
      },
    })
  })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto("/series")
  await expect(page.getByRole("heading", { level: 1, name: "연재 시리즈" })).toBeVisible()
  await expect(page.locator('[data-ui="series-archive-card"]')).toHaveCount(1)
  await expectPrimaryLandmarks(page)
  await expectNoHorizontalOverflow(page)
  await expectLaunchGateAccessibility(page, testInfo, "series-archive-desktop")

  await page.setViewportSize({ width: 390, height: 844 })
  await expectNoHorizontalOverflow(page)
  await expectLaunchGateAccessibility(page, testInfo, "series-archive-phone")
})
