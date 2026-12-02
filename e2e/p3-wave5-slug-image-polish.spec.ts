import { deflateSync } from "node:zlib"
import type { Page, Route } from "./helpers/authoringPlaywright"
import { expect, test } from "./helpers/authoringPlaywright"
import {
  editorContent,
  fulfillJson,
  openEditorDraft,
  readMarkdown,
  routeAuthenticatedEditor,
  selectMarkdownRangeWithoutAssertion,
} from "./helpers/editorLiveWritingSurfaceFixtures"
import {
  createExplorePost,
  mockAvatarAsset,
  mockPublicAdminProfile,
} from "./helpers/smokeFixtures"

const buildCompressibleGradientPng = (width: number, height: number): Buffer => {
  const rowStride = 1 + width * 4
  const raw = Buffer.alloc(rowStride * height)
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * rowStride
    raw[rowStart] = 0
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 4
      raw[px] = Math.round((x * 255) / width)
      raw[px + 1] = Math.round((y * 255) / height)
      raw[px + 2] = ((x + y) * 3) & 0xff
      raw[px + 3] = 255
    }
  }
  const idatPayload = deflateSync(raw, { level: 0 })
  const crcTable = new Uint32Array(256)
  for (let i = 0; i < 256; i += 1) {
    let c = i
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crcTable[i] = c >>> 0
  }
  const crc32 = (buf: Buffer) => {
    let c = 0xffffffff
    for (let i = 0; i < buf.length; i += 1) c = crcTable[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8)
    return (c ^ 0xffffffff) >>> 0
  }
  const chunk = (type: string, data: Buffer) => {
    const out = Buffer.alloc(12 + data.length)
    out.writeUInt32BE(data.length, 0)
    out.write(type, 4, "ascii")
    data.copy(out, 8)
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length)
    return out
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idatPayload),
    chunk("IEND", Buffer.alloc(0)),
  ])
}

const routeSlugDetailApis = async (page: Page, slug: string, postPayload: Record<string, unknown>) => {
  await mockAvatarAsset(page)
  await mockPublicAdminProfile(page)
  const encoded = encodeURIComponent(slug)
  await page.route(`**/post/api/v1/posts/slug/${encoded}`, async (route) => {
    await fulfillJson(route, postPayload)
  })
  await page.route(`**/post/api/v1/posts/${String(postPayload.id)}/hit**`, async (route) => {
    await fulfillJson(route, { data: { hitCount: 7 } })
  })
  await page.route("**/post/api/v1/posts/explore**", async (route) => {
    await fulfillJson(route, {
      content: [
        createExplorePost({ id: 500, slug: "prev-post-slug", title: "이전 글" }),
        postPayload,
        createExplorePost({ id: 502, slug: "next-post-slug", title: "다음 글" }),
      ],
      pageable: { pageNumber: 0, pageSize: 30, totalElements: 3, totalPages: 1 },
    })
  })
}

test.describe("Wave 5 slug routing, WebP-first upload, and visual polish", () => {
  test("feed and detail pages resolve ASCII and Hangul canonical slug routes without numeric ID links", async ({
    page,
  }) => {
    await mockAvatarAsset(page)
    await mockPublicAdminProfile(page)
    const feedPosts = [
      createExplorePost({ id: 501, slug: "wave5-alpha", title: "Alpha Slug Post" }),
      createExplorePost({ id: 502, slug: "한글-슬러그", title: "Hangul Slug Post" }),
    ]
    await page.route("**/post/api/v1/posts/bootstrap**", async (route) => {
      await fulfillJson(route, {
        feed: {
          content: feedPosts,
          pageSize: 30,
          hasNext: false,
          nextCursor: null,
        },
        tags: [{ tag: "Architecture", count: 2 }],
      })
    })
    await page.route("**/post/api/v1/posts/feed**", async (route) => {
      await fulfillJson(route, {
        content: feedPosts,
        pageSize: 30,
        hasNext: false,
        nextCursor: null,
        pageable: { pageNumber: 0, pageSize: 30, totalElements: 2, totalPages: 1 },
      })
    })
    await page.route("**/post/api/v1/posts/tags**", async (route) => {
      await fulfillJson(route, [{ tag: "Architecture", count: 2 }])
    })
    await page.route("**/post/api/v1/posts/explore**", async (route) => {
      await fulfillJson(route, {
        content: feedPosts,
        pageable: { pageNumber: 0, pageSize: 30, totalElements: 2, totalPages: 1 },
      })
    })

    await page.goto("/")
    await expect(page.locator('a[href="/posts/wave5-alpha"]').first()).toBeVisible()
    await expect(
      page.locator('a[href="/posts/%ED%95%9C%EA%B8%80-%EC%8A%AC%EB%9F%AC%EA%B7%B8"]').first()
    ).toBeVisible()

    const hangulPost = {
      id: 502,
      slug: "배포-자동화",
      createdAt: "2026-11-28T09:00:00Z",
      modifiedAt: "2026-11-29T10:00:00Z",
      authorId: 1,
      authorName: "aquila",
      authorProfileImgUrl: "/avatar.png",
      title: "배포 자동화 파이프라인",
      content: "## 배포 절차\n\n자세한 내용은 [[이전 글|이전 포스트]]를 참고하세요.",
      contentHtml: null,
      summary: "배포 자동화 요약",
      summarySource: "MANUAL",
      tags: ["Architecture"],
      category: ["Backend"],
      published: true,
      listed: true,
      likesCount: 2,
      hitCount: 7,
      likedByActor: false,
    }
    await routeSlugDetailApis(page, "배포-자동화", hangulPost)
    await page.goto("/posts/%EB%B0%B0%ED%8F%AC-%EC%9E%90%EB%8F%99%ED%99%94")

    await expect(page.getByRole("heading", { name: "배포 자동화 파이프라인" })).toBeVisible()
    const canonicalHref = await page.locator('link[rel="canonical"]').getAttribute("href")
    expect(canonicalHref).toContain("/posts/%EB%B0%B0%ED%8F%AC-%EC%9E%90%EB%8F%99%ED%99%94")
  })

  test("publish modal validates custom slug on blur, updates preview, sends null when blank, and sends custom slug", async ({
    page,
  }) => {
    const postPayloads: Array<Record<string, unknown>> = []
    const putPayloads: Array<Record<string, unknown>> = []

    await routeAuthenticatedEditor(page, "Wave 5 manuscript body.", "Slug Publishing Test")
    await page.route("**/post/api/v1/adm/posts/series", async (route) => fulfillJson(route, []))
    await page.route("**/post/api/v1/adm/posts/temp", async (route) => fulfillJson(route, []))
    await page.route("**/api/revalidate", async (route) => fulfillJson(route, { revalidated: true }))
    await page.route("**/post/api/v1/posts", async (route: Route) => {
      if (route.request().method() === "POST") {
        const body = route.request().postDataJSON() as Record<string, unknown>
        postPayloads.push(body)
        await fulfillJson(route, {
          resultCode: "201-1",
          msg: "created",
          data: {
            id: 995,
            version: 1,
            slug: body.slug ?? "slug-publishing-test",
            title: body.title,
            content: body.content,
            summary: "Summary",
            summarySource: "MANUAL",
            published: body.published,
            listed: body.listed,
            tempDraft: false,
          },
        })
        return
      }
      await route.continue()
    })

    await openEditorDraft(page)
    await page.getByRole("button", { name: /^(발행 설정|발행하기|발행|새 글 작성)$/ }).first().click()

    const dialog = page.getByRole("dialog", { name: /^(발행 설정|새 글 작성|수정 설정)$/ })
    const slugInput = dialog.getByTestId("publish-slug-input")
    await expect(slugInput).toBeVisible()
    await expect(slugInput).toHaveAttribute("autocorrect", "off")
    await expect(slugInput).toHaveAttribute("autocapitalize", "none")
    await expect(slugInput).toHaveAttribute("spellcheck", "false")

    await slugInput.fill("42")
    await slugInput.blur()
    await expect(slugInput).toHaveAttribute("aria-invalid", "true")
    await expect(dialog.getByTestId("publish-slug-error")).toBeVisible()

    await slugInput.fill("Wave 5: 배포 테스트")
    await expect(dialog.getByTestId("publish-slug-error")).toHaveCount(0)
    await expect(slugInput).not.toHaveAttribute("aria-invalid", "true")
    await expect(dialog.getByTestId("publish-slug-preview")).toContainText(
      "/posts/wave-5-%EB%B0%B0%ED%8F%AC-%ED%85%8C%EC%8A%A4%ED%8A%B8"
    )

    // Blank slug submits null for backend auto-generation
    await slugInput.fill("")
    await dialog.getByRole("button", { name: /^(발행하기|새 글 작성|변경 반영)$/ }).click()
    await expect.poll(() => postPayloads.length).toBe(1)
    expect(postPayloads[0]?.slug ?? null).toBeNull()

    // Edit route preserves/modifies custom slug on PUT
    await page.route("**/post/api/v1/adm/posts/777", async (route) => {
      await fulfillJson(route, {
        id: 777,
        slug: "initial-slug-777",
        title: "Editable Slug Post",
        content: "Updated content",
        summary: "Updated summary",
        summarySource: "MANUAL",
        published: true,
        listed: true,
        tempDraft: false,
        version: 3,
      })
    })
    await page.route("**/post/api/v1/posts/slug/initial-slug-777", async (route) => {
      await fulfillJson(route, {
        id: 777,
        slug: "initial-slug-777",
        content: "Updated content",
        contentHtml: null,
      })
    })
    await page.route("**/post/api/v1/posts/777", async (route) => {
      if (route.request().method() === "PUT") {
        const body = route.request().postDataJSON() as Record<string, unknown>
        putPayloads.push(body)
        await fulfillJson(route, {
          resultCode: "200-1",
          msg: "updated",
          data: {
            id: 777,
            version: 4,
            slug: body.slug ?? "custom-wave5-slug",
            title: body.title,
            summary: "Updated summary",
            summarySource: "MANUAL",
            published: true,
            listed: true,
            tempDraft: false,
          },
        })
        return
      }
      await route.continue()
    })

    await page.goto("/admin/editor/777")
    await page.getByRole("button", { name: /^(발행 설정|발행하기|발행|수정 반영)$/ }).first().click()
    const editDialog = page.getByRole("dialog", { name: /^(발행 설정|새 글 작성|수정 설정)$/ })
    const editSlugInput = editDialog.getByTestId("publish-slug-input")
    await expect(editSlugInput).toHaveValue("initial-slug-777")
    await editSlugInput.fill("custom-wave5-slug")
    await editDialog.getByRole("button", { name: /^(발행하기|새 글 작성|변경 반영)$/ }).click()
    await expect.poll(() => putPayloads.length).toBe(1)
    expect(putPayloads[0]?.slug).toBe("custom-wave5-slug")
  })

  test("client upload converts compressible sub-8MB PNG to WebP and preserves ThumbHash response metadata", async ({
    page,
  }) => {
    const pngBuffer = buildCompressibleGradientPng(320, 240)
    let uploadedFilename = ""
    let uploadedContentType = ""

    await routeAuthenticatedEditor(page, "Start line\nEnd line")
    await page.route("**/post/api/v1/posts/images", async (route) => {
      const bodyBuffer = route.request().postDataBuffer()
      const rawText = bodyBuffer ? bodyBuffer.toString("latin1") : ""
      const nameMatch = rawText.match(/filename="([^"]+)"/)
      const typeMatch = rawText.match(/Content-Type:\s*([^\r\n]+)/i)
      uploadedFilename = nameMatch?.[1] ?? ""
      uploadedContentType = typeMatch?.[1]?.trim() ?? ""
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: {
          key: "posts/gradient.webp",
          url: "http://127.0.0.1:3000/post/api/v1/images/posts/gradient.webp",
          width: 320,
          height: 240,
          thumbHash: "IYSCAQYFh3d3d3d3d3d3d3d3d3c=",
        },
      })
    })

    await openEditorDraft(page)
    await selectMarkdownRangeWithoutAssertion(page, "Start line\nEnd line".length, "Start line\nEnd line".length)
    await page
      .getByTestId("markdown-editor")
      .locator("input[type='file'][accept='image/*']")
      .setInputFiles({
        name: "gradient-large.png",
        mimeType: "image/png",
        buffer: pngBuffer,
      })

    await expect.poll(() => readMarkdown(page)).toContain(
      "http://127.0.0.1:3000/post/api/v1/images/posts/gradient.webp?w=320&h=240"
    )
    expect(uploadedFilename.endsWith(".webp")).toBe(true)
    expect(uploadedContentType).toBe("image/webp")
  })

  test("mobile editor docks block trigger without overlapping body text and mobile footnote popover adds viewport margin", async ({
    browser,
  }) => {
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    })
    const mobilePage = await mobileContext.newPage()

    try {
      const longLines = Array.from({ length: 14 }, (_, i) => `모바일 본문 라인 ${i + 1}: 겹침 여부 점검용 긴 텍스트`).join("\n")
      await routeAuthenticatedEditor(mobilePage, longLines, "모바일 툴바 점검")
      await openEditorDraft(mobilePage)

      await editorContent(mobilePage).click()
      const bottomDock = mobilePage.getByTestId("editor-mobile-bottom-dock")
      const plusBtn = mobilePage.getByTestId("markdown-block-gutter-plus")
      const handleBtn = mobilePage.getByTestId("markdown-block-gutter-handle")
      const statusHud = mobilePage.getByTestId("editor-status-hud")

      await expect(bottomDock).toBeVisible()
      await expect(plusBtn).toBeVisible()
      await expect(handleBtn).toBeVisible()

      const geometry = await mobilePage.evaluate(() => {
        const dock = document.querySelector('[data-testid="editor-mobile-bottom-dock"]')?.getBoundingClientRect()
        const plus = document.querySelector('[data-testid="markdown-block-gutter-plus"]')?.getBoundingClientRect()
        const handle = document.querySelector('[data-testid="markdown-block-gutter-handle"]')?.getBoundingClientRect()
        const status = document.querySelector('[data-testid="editor-status-hud"]')?.getBoundingClientRect()
        const sheet = document.querySelector('[data-testid="editor-paper-scroll-sheet"]')?.getBoundingClientRect()
        const lines = Array.from(document.querySelectorAll(".cm-line")).map((el) => el.getBoundingClientRect())
        const intersects = (a: DOMRect | undefined, b: DOMRect | undefined) =>
          Boolean(
            a &&
              b &&
              a.width > 0 &&
              a.height > 0 &&
              b.width > 0 &&
              b.height > 0 &&
              a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom &&
              a.bottom > b.top
          )
        return {
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          dockTop: dock?.top ?? 0,
          sheetBottom: sheet?.bottom ?? 0,
          plusWidth: plus?.width ?? 0,
          plusHeight: plus?.height ?? 0,
          handleWidth: handle?.width ?? 0,
          handleHeight: handle?.height ?? 0,
          plusOverlapsStatus: intersects(plus, status),
          handleOverlapsStatus: intersects(handle, status),
          plusOverlapsText: lines.some((line) => intersects(plus, line)),
          handleOverlapsText: lines.some((line) => intersects(handle, line)),
        }
      })

      expect(geometry.overflowX).toBeLessThanOrEqual(0)
      expect(geometry.plusWidth).toBeGreaterThanOrEqual(44)
      expect(geometry.plusHeight).toBeGreaterThanOrEqual(44)
      expect(geometry.handleWidth).toBeGreaterThanOrEqual(44)
      expect(geometry.handleHeight).toBeGreaterThanOrEqual(44)
      expect(geometry.dockTop).toBeGreaterThanOrEqual(geometry.sheetBottom - 1)
      expect(geometry.plusOverlapsStatus).toBe(false)
      expect(geometry.handleOverlapsStatus).toBe(false)
      expect(geometry.plusOverlapsText).toBe(false)
      expect(geometry.handleOverlapsText).toBe(false)

      // Reading mode hides empty mobile action dock while preserving status HUD
      const readingToggle = mobilePage.locator("button").filter({ hasText: /^읽기$/ }).first()
      await readingToggle.click()
      await expect(bottomDock).toBeHidden()
      await expect(plusBtn).toHaveCount(0)
      await expect(statusHud).toBeVisible()

      // Mobile footnote popover viewport horizontal margin
      await routeSlugDetailApis(mobilePage, "footnote-margin-check", {
        id: 503,
        slug: "footnote-margin-check",
        createdAt: "2026-11-28T09:00:00Z",
        modifiedAt: "2026-11-29T10:00:00Z",
        authorId: 1,
        authorName: "aquila",
        authorProfileImgUrl: "/avatar.png",
        title: "모바일 각주 여백 점검",
        content: "가[^1] 첫 글자 바로 뒤에 각주 팝오버를 배치합니다.\n\n[^1]: 좌측 뷰포트 여백을 확보한 각주 팝오버 본문입니다.",
        contentHtml: null,
        summary: "각주 여백 점검",
        summarySource: "MANUAL",
        tags: ["UX"],
        category: ["Frontend"],
        published: true,
        listed: true,
        likesCount: 1,
        hitCount: 3,
        likedByActor: false,
      })

      await mobilePage.goto("/posts/footnote-margin-check")
      const mobileRef = mobilePage.locator("a[data-footnote-ref]").first()
      const mobilePopover = mobilePage.locator(".aq-footnote-popover").first()
      await mobileRef.tap()
      await expect(mobilePopover).toBeVisible()
      const popoverBox = await mobilePopover.boundingBox()
      expect(popoverBox).not.toBeNull()
      expect(popoverBox!.x).toBeGreaterThanOrEqual(11)
      expect(popoverBox!.x + popoverBox!.width).toBeLessThanOrEqual(390 - 11)
      await expect(statusHud).toHaveCount(0)
    } finally {
      await mobileContext.close()
    }
  })

  test("touch tablet editor with open inspector docks block triggers without overlap and enforces 1rem touch inputs", async ({
    browser,
  }) => {
    const tabletContext = await browser.newContext({
      viewport: { width: 834, height: 1024 },
      hasTouch: true,
    })
    const tabletPage = await tabletContext.newPage()

    try {
      const longLines = Array.from({ length: 12 }, (_, i) => `태블릿 본문 라인 ${i + 1}: 인스펙터 겹침 점검`).join("\n")
      await routeAuthenticatedEditor(tabletPage, longLines, "태블릿 도크 점검")
      await openEditorDraft(tabletPage)

      await editorContent(tabletPage).click()
      await tabletPage.getByTestId("editor-inspector-toggle").click()
      const inspector = tabletPage.getByTestId("editor-inspector-aside")
      await expect(inspector).toBeVisible()

      const plusBtn = tabletPage.getByTestId("markdown-block-gutter-plus")
      const handleBtn = tabletPage.getByTestId("markdown-block-gutter-handle")
      const dock = tabletPage.getByTestId("editor-mobile-bottom-dock")
      const statusHud = tabletPage.getByTestId("editor-status-hud")
      await expect(dock).toBeVisible()
      await expect(plusBtn).toBeVisible()
      await expect(handleBtn).toBeVisible()

      const tabletMetrics = await tabletPage.evaluate(() => {
        const rect = (sel: string) => document.querySelector(sel)?.getBoundingClientRect()
        const intersects = (a: DOMRect | undefined, b: DOMRect | undefined) =>
          Boolean(
            a &&
              b &&
              a.width > 0 &&
              a.height > 0 &&
              b.width > 0 &&
              b.height > 0 &&
              a.left < b.right &&
              a.right > b.left &&
              a.top < b.bottom &&
              a.bottom > b.top
          )
        const dockRect = rect('[data-testid="editor-mobile-bottom-dock"]')
        const plusRect = rect('[data-testid="markdown-block-gutter-plus"]')
        const handleRect = rect('[data-testid="markdown-block-gutter-handle"]')
        const statusRect = rect('[data-testid="editor-status-hud"]')
        const inspectorRect = rect('[data-testid="editor-inspector-aside"]')
        const slugInput = document.querySelector<HTMLInputElement>("[data-testid='editor-inspector-aside'] input[type='text'][maxlength='160']")
        const slugFontSizePx = slugInput ? Number.parseFloat(getComputedStyle(slugInput).fontSize) : 0
        return {
          plusInsideDock: Boolean(dockRect && plusRect && plusRect.top >= dockRect.top - 1 && plusRect.bottom <= dockRect.bottom + 1),
          handleInsideDock: Boolean(dockRect && handleRect && handleRect.top >= dockRect.top - 1 && handleRect.bottom <= dockRect.bottom + 1),
          statusInsideDock: Boolean(dockRect && statusRect && statusRect.top >= dockRect.top - 1 && statusRect.bottom <= dockRect.bottom + 1),
          plusOverlapsInspector: intersects(plusRect, inspectorRect),
          handleOverlapsInspector: intersects(handleRect, inspectorRect),
          plusOverlapsStatus: intersects(plusRect, statusRect),
          handleOverlapsStatus: intersects(handleRect, statusRect),
          slugFontSizePx,
          slugHeight: slugInput?.getBoundingClientRect().height ?? 0,
        }
      })

      expect(tabletMetrics.plusInsideDock).toBe(true)
      expect(tabletMetrics.handleInsideDock).toBe(true)
      expect(tabletMetrics.statusInsideDock).toBe(true)
      expect(tabletMetrics.plusOverlapsInspector).toBe(false)
      expect(tabletMetrics.handleOverlapsInspector).toBe(false)
      expect(tabletMetrics.plusOverlapsStatus).toBe(false)
      expect(tabletMetrics.handleOverlapsStatus).toBe(false)
      expect(tabletMetrics.slugFontSizePx).toBeGreaterThanOrEqual(16)
      expect(tabletMetrics.slugHeight).toBeGreaterThanOrEqual(44)
    } finally {
      await tabletContext.close()
    }
  })
})
