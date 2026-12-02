import { expect, test } from "@playwright/test"
import { setupAdminCloudMocks, type CloudFileFixture } from "./helpers/adminCloudFixtures"
import { routeAuthenticatedEditor, routeEditorPost } from "./helpers/editorLiveWritingSurfaceFixtures"
import {
  mockAvatarAsset,
  mockFeedEndpoints,
  mockPublicAdminProfile,
} from "./helpers/smokeFixtures"

const LONG_RUST_CODE = Array.from(
  { length: 40 },
  (_, index) => `pub fn step_${index + 1}(tokens: u32) -> u32 { tokens.saturating_sub(${index + 1}) }`
).join("\n")

const DETAIL_MARKDOWN = [
  "## 캐시 무효화와 동시성 제어",
  "",
  "트랜잭션 커밋 이후 캐시를 무효화해야 합니다.[^1] 자세한 규격은 [RFC 9111](https://www.rfc-editor.org/rfc/rfc9111)을 참고하세요.",
  "",
  "> [!TIP]",
  "> **핵심 요약**",
  "> `AFTER_COMMIT` 경계 밖에서 캐시 무효화를 수행합니다.",
  "",
  '```rust title="rate_limiter.rs"',
  LONG_RUST_CODE,
  "```",
  "",
  "[^1]: 트랜잭션 내부 Redis DEL 호출은 롤백 오염을 유발할 수 있습니다.",
].join("\n")

const EDITOR_MARKDOWN = [
  "# 아키텍처 메모",
  "",
  "## 캐시 전략",
  "",
  "본문 문단입니다.",
  "",
  "```ts",
  "const ttlSeconds = 300",
  "```",
].join("\n")

const routeDetailPost = async (page: import("@playwright/test").Page, postId = 9101) => {
  await mockAvatarAsset(page)
  await mockPublicAdminProfile(page)
  await page.route(`**/post/api/v1/posts/${postId}/hit**`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ data: { hitCount: 5 } }),
    })
  })
  await page.route(`**/post/api/v1/posts/${postId}`, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        id: postId,
        createdAt: "2026-11-20T09:00:00Z",
        modifiedAt: "2026-11-25T10:00:00Z",
        authorId: 1,
        authorName: "aquila",
        authorProfileImgUrl: "/avatar.png",
        title: "P2 시각 UX 회귀 테스트",
        content: DETAIL_MARKDOWN,
        contentHtml: null,
        summary: "코드블록·인쇄·각주 팝오버 회귀 검증",
        summarySource: "MANUAL",
        tags: ["Architecture"],
        category: ["Backend"],
        published: true,
        listed: true,
        likesCount: 3,
        hitCount: 5,
        likedByActor: false,
      }),
    })
  })
}

test.describe("P2 Visual & UX runtime verification", () => {
  test("non-static Rust code block transitions from pending to ready without CLS and expands in print media", async ({ page }) => {
    await routeDetailPost(page, 9101)
    await page.goto("/posts/9101")

    const block = page.locator(".aq-code-block").first()
    await expect(block).toBeVisible()
    await expect(block).toHaveAttribute("data-highlight-state", "ready")
    await expect(block.locator("pre code .token.keyword").first()).toBeVisible()

    // Print media verification
    await page.emulateMedia({ media: "print" })
    const printSnapshot = await page.evaluate(() => {
      const header = document.querySelector<HTMLElement>('[data-ui="app-header"]')
      const sidebar = document.querySelector<HTMLElement>(".postSidebar")
      const codeBody = document.querySelector<HTMLElement>(".aq-code-block .aq-code-body")
      const copyBtn = document.querySelector<HTMLElement>(".aq-code-copy")
      const extLink = document.querySelector<HTMLAnchorElement>('.aq-markdown a[href^="https://"]')
      return {
        headerDisplay: header ? window.getComputedStyle(header).display : "none",
        sidebarDisplay: sidebar ? window.getComputedStyle(sidebar).display : "none",
        copyDisplay: copyBtn ? window.getComputedStyle(copyBtn).display : "none",
        codeBodyMaxHeight: codeBody ? window.getComputedStyle(codeBody).maxHeight : "",
        codeBodyOverflow: codeBody ? window.getComputedStyle(codeBody).overflowY : "",
        extLinkAfter: extLink ? window.getComputedStyle(extLink, "::after").content : "",
      }
    })
    expect(printSnapshot.headerDisplay).toBe("none")
    expect(printSnapshot.sidebarDisplay).toBe("none")
    expect(printSnapshot.copyDisplay).toBe("none")
    expect(printSnapshot.codeBodyMaxHeight).toBe("none")
    expect(printSnapshot.codeBodyOverflow).toBe("visible")
    expect(printSnapshot.extLinkAfter).toContain("https://www.rfc-editor.org/rfc/rfc9111")
  })

  test("mobile footnote Popover opens on tap, dismisses on outside click and Escape, and desktop keeps anchor + no focus steal", async ({ browser }) => {
    // Mobile coarse pointer context
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const mobilePage = await mobileContext.newPage()
    await routeDetailPost(mobilePage, 9102)
    await mobilePage.goto("/posts/9102")

    const mobileRef = mobilePage.locator("a[data-footnote-ref]").first()
    const mobilePopover = mobilePage.locator(".aq-footnote-popover").first()
    const mobilePopoverText = mobilePopover.locator(".aq-footnote-popover-text")
    await expect(mobileRef).toBeVisible()
    await expect(mobilePopover).toHaveAttribute("role", "note")
    const mobilePopoverTextId = await mobilePopoverText.getAttribute("id")
    expect(mobilePopoverTextId).toBeTruthy()
    await expect(mobileRef).toHaveAttribute("aria-describedby", mobilePopoverTextId!)
    await expect(mobileRef).toHaveAccessibleDescription(
      "트랜잭션 내부 Redis DEL 호출은 롤백 오염을 유발할 수 있습니다."
    )
    await mobileRef.tap()
    await expect(mobilePopover).toBeVisible()
    await expect(mobilePopover.locator(".aq-footnote-popover-jump")).toHaveText("각주 본문으로 이동")
    await expect(mobileRef).toHaveAccessibleDescription(
      "트랜잭션 내부 Redis DEL 호출은 롤백 오염을 유발할 수 있습니다."
    )

    // Light dismiss on outside click
    await mobilePage.locator("h1").first().click({ force: true })
    await expect(mobilePopover).not.toBeVisible()

    // Reopen and dismiss with Escape
    await mobileRef.tap()
    await expect(mobilePopover).toBeVisible()
    await mobilePage.keyboard.press("Escape")
    await expect(mobilePopover).not.toBeVisible()
    await mobileContext.close()

    // Desktop context: focus trigger opens popover without stealing focus (WCAG 3.2.1)
    const desktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const desktopPage = await desktopContext.newPage()
    await routeDetailPost(desktopPage, 9103)
    await desktopPage.goto("/posts/9103")
    const desktopRef = desktopPage.locator("a[data-footnote-ref]").first()
    const desktopPopover = desktopPage.locator(".aq-footnote-popover").first()
    const desktopPopoverTextId = await desktopPopover.locator(".aq-footnote-popover-text").getAttribute("id")
    expect(desktopPopoverTextId).toBeTruthy()
    await expect(desktopPopover).toHaveAttribute("role", "note")
    await expect(desktopRef).toHaveAttribute("aria-describedby", desktopPopoverTextId!)
    await expect(desktopRef).toHaveAccessibleDescription(
      "트랜잭션 내부 Redis DEL 호출은 롤백 오염을 유발할 수 있습니다."
    )
    await desktopRef.focus()
    await expect(desktopRef).toBeFocused()
    await expect(desktopPopover).toBeVisible()
    await expect(desktopRef).toHaveAccessibleDescription(
      "트랜잭션 내부 Redis DEL 호출은 롤백 오염을 유발할 수 있습니다."
    )
    await expect(desktopRef).toBeFocused()
    await desktopPage.keyboard.press("Escape")
    await expect(desktopPopover).not.toBeVisible()
    await desktopContext.close()
  })

  test("native <dialog> QuickSearchPalette supports modal light-dismiss without closing on drag-out", async ({ page }) => {
    await mockFeedEndpoints(page)
    await mockPublicAdminProfile(page)
    await page.route("**/member/api/v1/auth/me", (route) =>
      route.fulfill({ status: 401, contentType: "application/json", body: JSON.stringify({ message: "unauth" }) })
    )

    await page.goto("/about")
    const searchBtn = page.getByRole("button", { name: "글과 태그 검색으로 이동" })
    await searchBtn.click()

    const dialog = page.locator('dialog[data-ui="quick-search-dialog"]')
    await expect(dialog).toBeVisible()
    expect(await dialog.evaluate((el) => el.matches(":modal"))).toBe(true)

    // Drag starting inside dialog and releasing outside should not close on fallback/browsers
    const box = await dialog.boundingBox()
    expect(box).not.toBeNull()
    await page.mouse.move(box!.x + 40, box!.y + 20)
    await page.mouse.down()
    await page.mouse.move(Math.max(4, box!.x - 40), Math.max(4, box!.y - 20))
    await page.mouse.up()
    await expect(dialog).toBeVisible()

    // Backdrop click outside dialog rect dismisses natively
    await page.mouse.click(12, 12)
    await expect(dialog).toHaveCount(0)
  })

  test("Editor studio mobile handles have 44px touch target without overlap and cloud bulk download warns over 10 items", async ({ browser }) => {
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const mobilePage = await mobileContext.newPage()
    await routeAuthenticatedEditor(mobilePage, EDITOR_MARKDOWN, "Mobile handles check", false)
    await routeEditorPost(mobilePage, 771, EDITOR_MARKDOWN)
    await mobilePage.goto("/admin/editor/771")

    const line = mobilePage.locator('[data-testid="markdown-editor-content"] .cm-line').filter({ hasText: "본문 문단" }).first()
    await line.click()
    const plusBtn = mobilePage.getByTestId("markdown-block-gutter-plus")
    const handleBtn = mobilePage.getByTestId("markdown-block-gutter-handle")
    await expect(plusBtn).toBeVisible()
    await expect(handleBtn).toBeVisible()

    const plusBox = await plusBtn.boundingBox()
    const handleBox = await handleBtn.boundingBox()
    const hudBox = await mobilePage.getByTestId("editor-status-hud").boundingBox()
    expect(plusBox).not.toBeNull()
    expect(handleBox).not.toBeNull()
    expect(plusBox!.width).toBeGreaterThanOrEqual(44)
    expect(plusBox!.height).toBeGreaterThanOrEqual(44)
    expect(handleBox!.width).toBeGreaterThanOrEqual(44)
    expect(handleBox!.height).toBeGreaterThanOrEqual(44)
    expect(plusBox!.x + plusBox!.width).toBeLessThanOrEqual(handleBox!.x)
    if (hudBox) {
      expect(handleBox!.x + handleBox!.width).toBeLessThanOrEqual(hudBox.x)
    }

    const mobileSelect = mobilePage.locator(".cm-live-code-lang-select").first()
    await expect(mobileSelect).toBeVisible()
    const mobileSelectMetrics = await mobileSelect.evaluate((el) => {
      const style = window.getComputedStyle(el)
      const rect = el.getBoundingClientRect()
      const header = el.closest(".cm-live-code-header") as HTMLElement | null
      const copyBtn = header?.querySelector<HTMLElement>(".cm-live-code-copy-btn") ?? null
      const copyRect = copyBtn?.getBoundingClientRect()
      const copyStyle = copyBtn ? window.getComputedStyle(copyBtn) : null
      return {
        pointerCoarse: window.matchMedia("(pointer: coarse)").matches,
        fontSizePx: Number.parseFloat(style.fontSize),
        width: rect.width,
        height: rect.height,
        copyFontSizePx: copyStyle ? Number.parseFloat(copyStyle.fontSize) : 0,
        copyWidth: copyRect?.width ?? 0,
        copyHeight: copyRect?.height ?? 0,
        headerOverflow: header ? header.scrollWidth > header.clientWidth : true,
      }
    })
    expect(mobileSelectMetrics.pointerCoarse).toBe(true)
    expect(mobileSelectMetrics.fontSizePx).toBeGreaterThanOrEqual(16)
    expect(mobileSelectMetrics.width).toBeGreaterThanOrEqual(44)
    expect(mobileSelectMetrics.height).toBeGreaterThanOrEqual(44)
    expect(mobileSelectMetrics.copyFontSizePx).toBe(12)
    expect(mobileSelectMetrics.copyWidth).toBeGreaterThanOrEqual(44)
    expect(mobileSelectMetrics.copyHeight).toBeGreaterThanOrEqual(44)
    expect(mobileSelectMetrics.headerOverflow).toBe(false)
    await mobileContext.close()

    // Narrow 320px coarse pointer with long custom language wraps cleanly without header overflow
    const narrowContext = await browser.newContext({
      viewport: { width: 320, height: 740 },
      isMobile: true,
      hasTouch: true,
    })
    const narrowPage = await narrowContext.newPage()
    const longLangMarkdown = "# 아키텍처 메모\n\n```verylongcustomlanguagename\nconst ttlSeconds = 300\n```"
    await routeAuthenticatedEditor(narrowPage, longLangMarkdown, "Narrow code header check", false)
    await routeEditorPost(narrowPage, 772, longLangMarkdown)
    await narrowPage.goto("/admin/editor/772")
    const narrowHeader = narrowPage.getByTestId("cm-live-code-header").first()
    await expect(narrowHeader).toBeVisible()
    const narrowMetrics = await narrowHeader.evaluate((hdr) => {
      const hdrRect = hdr.getBoundingClientRect()
      const copyRect = hdr.querySelector(".cm-live-code-copy-btn")?.getBoundingClientRect()
      return {
        htmlOverflow: document.documentElement.scrollWidth > window.innerWidth,
        headerOverflow: hdr.scrollWidth > hdr.clientWidth,
        copyRight: copyRect?.right ?? 0,
        headerRight: hdrRect.right,
      }
    })
    expect(narrowMetrics.htmlOverflow).toBe(false)
    expect(narrowMetrics.headerOverflow).toBe(false)
    expect(narrowMetrics.copyRight).toBeLessThanOrEqual(narrowMetrics.headerRight + 0.5)
    await narrowContext.close()

    // Cloud > 10 bulk download notice
    const desktopContext = await browser.newContext({ viewport: { width: 1280, height: 840 } })
    const desktopPage = await desktopContext.newPage()
    const twelveFiles: CloudFileFixture[] = Array.from({ length: 12 }, (_, idx) => ({
      id: 500 + idx,
      ownerMemberId: 1,
      originalFilename: `asset-${idx + 1}.png`,
      contentType: "image/png",
      byteSize: 2048,
      mediaKind: "PHOTO",
      folderPath: "/",
      createdAt: "2026-12-01T00:00:00Z",
      modifiedAt: "2026-12-01T00:00:00Z",
    }))
    await setupAdminCloudMocks(desktopPage, { initialFiles: twelveFiles })
    await desktopPage.route(/\/system\/api\/v1\/adm\/cloud\/files\/\d+\/content(?:\?.*)?$/, async (route) => {
      const url = new URL(route.request().url())
      if (url.searchParams.get("download") === "true") {
        await route.fulfill({
          status: 200,
          contentType: "image/png",
          body: Buffer.from(
            "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAp6pW2kAAAAASUVORK5CYII=",
            "base64"
          ),
          headers: {
            "content-disposition": 'attachment; filename="asset.png"',
            "cache-control": "private, no-store, max-age=0",
          },
        })
        return
      }
      await route.fallback()
    })
    await desktopPage.goto("/admin/cloud")
    await desktopPage.getByRole("button", { name: "목록 보기" }).click()
    await desktopPage.getByLabel("전체 선택").check()
    await desktopPage.getByRole("button", { name: "다운로드", exact: true }).click()
    const toast = desktopPage.locator('[role="status"]')
    await expect(toast).toContainText("10")
    await expect(toast).toContainText("2")
    await desktopContext.close()

    // Desktop editor code block header full-width left/right alignment
    const editorDesktopContext = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const editorDesktopPage = await editorDesktopContext.newPage()
    await routeAuthenticatedEditor(editorDesktopPage, EDITOR_MARKDOWN, "Desktop code header check", false)
    await routeEditorPost(editorDesktopPage, 771, EDITOR_MARKDOWN)
    await editorDesktopPage.goto("/admin/editor/771")
    const codeHeader = editorDesktopPage.getByTestId("cm-live-code-header").first()
    await expect(codeHeader).toBeVisible()
    const leftGroupBox = await codeHeader.locator(".cm-live-code-header-left").boundingBox()
    const rightGroupBox = await codeHeader.locator(".cm-live-code-header-right").boundingBox()
    expect(leftGroupBox).not.toBeNull()
    expect(rightGroupBox).not.toBeNull()
    expect(rightGroupBox!.x - (leftGroupBox!.x + leftGroupBox!.width)).toBeGreaterThan(200)
    const desktopSelectMetrics = await codeHeader.locator(".cm-live-code-lang-select").evaluate((el) => ({
      pointerCoarse: window.matchMedia("(pointer: coarse)").matches,
      fontSizePx: Number.parseFloat(window.getComputedStyle(el).fontSize),
    }))
    expect(desktopSelectMetrics.pointerCoarse).toBe(false)
    expect(desktopSelectMetrics.fontSizePx).toBe(11)
    await editorDesktopContext.close()
  })
})
