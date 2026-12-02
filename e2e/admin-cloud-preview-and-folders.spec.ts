import { expect, test } from "@playwright/test"
import {
  MAX_SVG_MARKUP_BYTES,
  parseSvgDimensionsFromMarkup,
} from "../src/routes/Admin/AdminCloudWorkspaceModel"
import {
  CLOUD_FILES,
  type CloudFileFixture,
  pixelPng,
  setupAdminCloudMocks,
  switchToCloudListView,
} from "./helpers/adminCloudFixtures"

test.describe("관리자 클라우드 미리보기·공유·폴더", () => {
  test("viewBox 전용 SVG 벡터 치수(640 × 400)·SVG 코드 토글·YARL 라이트박스 확대/축소/이동/Escape 닫기가 동작한다", async ({ page }) => {
    const viewBoxOnlySvg = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400">',
      '  <rect width="640" height="400" fill="#18181b" />',
      '  <circle cx="320" cy="200" r="96" fill="#fafafa" />',
      "</svg>",
    ].join("\n")

    expect(parseSvgDimensionsFromMarkup(viewBoxOnlySvg)).toEqual({ width: 640, height: 400 })
    expect(
      parseSvgDimensionsFromMarkup('<svg width="100%" height="100%" viewBox="0 0 640 400"><path d="M0 0"/></svg>')
    ).toEqual({ width: 640, height: 400 })
    expect(parseSvgDimensionsFromMarkup('<svg width="320px" height="180px"></svg>')).toEqual({
      width: 320,
      height: 180,
    })
    expect(parseSvgDimensionsFromMarkup(`<svg viewBox="0 0 10 10">${"a".repeat(MAX_SVG_MARKUP_BYTES)}</svg>`)).toBeNull()
    expect(parseSvgDimensionsFromMarkup('<svg viewBox="0 0 10 10">\0</svg>')).toBeNull()

    const svgFixture: CloudFileFixture = {
      id: 191,
      ownerMemberId: 1,
      originalFilename: "architecture-diagram.svg",
      contentType: "image/svg+xml",
      byteSize: Buffer.byteLength(viewBoxOnlySvg, "utf8"),
      mediaKind: "PHOTO",
      folderPath: "/diagrams",
      createdAt: "2026-06-14T10:00:00Z",
      modifiedAt: "2026-06-14T10:00:00Z",
    }
    const secondFixture: CloudFileFixture = {
      id: 192,
      ownerMemberId: 1,
      originalFilename: "server-topology.png",
      contentType: "image/png",
      byteSize: pixelPng.byteLength,
      mediaKind: "PHOTO",
      folderPath: "/diagrams",
      createdAt: "2026-06-14T09:00:00Z",
      modifiedAt: "2026-06-14T09:00:00Z",
    }

    await setupAdminCloudMocks(page, {
      initialFiles: [svgFixture, secondFixture],
      svgBodiesById: { "191": viewBoxOnlySvg },
    })

    await page.goto("/admin/cloud")

    const svgCardImg = page.getByTestId("assets-grid").getByAltText("architecture-diagram.svg")
    await expect(svgCardImg).toBeVisible()
    await expect(svgCardImg).toHaveCSS("object-fit", "contain")
    const svgCardImgBox = await svgCardImg.boundingBox()
    expect(svgCardImgBox?.height ?? 0).toBeGreaterThanOrEqual(80)

    await page.locator('button[title="architecture-diagram.svg"]').click()
    const detailPanel = page.getByLabel("클라우드 상세정보")
    await expect(detailPanel.getByRole("heading", { name: "architecture-diagram.svg" })).toBeVisible()
    await expect(detailPanel.getByText("해상도")).toBeVisible()
    await expect(detailPanel.getByText("640 × 400")).toBeVisible()

    await detailPanel.getByRole("button", { name: "SVG 코드 보기" }).click()
    await expect(detailPanel.getByText(/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 640 400">/)).toBeVisible()
    await detailPanel.getByRole("button", { name: "SVG 렌더링 보기" }).click()
    await expect(detailPanel.getByAltText("architecture-diagram.svg")).toBeVisible()

    await detailPanel.getByRole("button", { name: "전체화면 미리보기" }).click()
    const lightbox = page.getByRole("dialog", { name: "architecture-diagram.svg 미리보기" })
    await expect(lightbox).toBeVisible()
    await expect(lightbox.getByText("1 / 2")).toBeVisible()
    await expect(lightbox.getByText(/640 × 400/)).toBeVisible()

    const slideImage = lightbox.getByAltText("architecture-diagram.svg")
    await expect(slideImage).toHaveAttribute("data-zoom", "1")
    const svgBox = await slideImage.boundingBox()
    expect(svgBox?.width ?? 0).toBeGreaterThanOrEqual(400)
    expect(svgBox?.height ?? 0).toBeGreaterThanOrEqual(250)
    await lightbox.getByRole("button", { name: "확대" }).click()
    await expect(slideImage).toHaveAttribute("data-zoom", "1.5")
    await lightbox.getByRole("button", { name: "축소" }).click()
    await expect(slideImage).toHaveAttribute("data-zoom", "1")

    await lightbox.getByRole("button", { name: "다음 파일 보기" }).click()
    const nextLightbox = page.getByRole("dialog", { name: "server-topology.png 미리보기" })
    await expect(nextLightbox).toBeVisible()
    await expect(nextLightbox.getByText("2 / 2")).toBeVisible()

    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog", { name: /미리보기$/ })).toHaveCount(0)
    await expect(detailPanel).toBeVisible()
  })

  test("만료 기한 선택형 공유 링크 발급/회수, 4개 이상 대기열 완주, 플로팅 벌크 이동·컨텍스트 이름 변경이 동작한다", async ({
    page,
  }) => {
    const mocks = await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })
    await page.addInitScript(() => {
      Object.assign(window, { __adminCloudCopiedText: "" })
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async (text: string) => {
            Object.assign(window, { __adminCloudCopiedText: text })
          },
        },
      })
    })

    await page.goto("/admin/cloud")

    // 1. Custom-Expiry Signed Share Link Modal (7일 / 1시간 발급, 조회, 회수)
    await page.locator('button[title="home-server-rack.png"]').click()
    const detailPanel = page.getByLabel("클라우드 상세정보")
    await detailPanel.getByRole("button", { name: "공유 링크" }).click()

    const shareDialog = page.getByRole("dialog", { name: "공유 링크 관리" })
    await expect(shareDialog).toBeVisible()
    await shareDialog.getByRole("button", { name: "7일" }).click()
    await shareDialog.getByRole("button", { name: "공유 링크 발급" }).click()
    await expect.poll(() => mocks.shareLinkRequests).toEqual([{ fileId: "102", ttlSeconds: 604800 }])
    await expect(shareDialog.getByLabel("외부 공유 링크")).toHaveValue(
      /\/system\/api\/v1\/public\/cloud\/files\/102\/share\?token=share-token-102-604800/
    )
    await shareDialog.getByRole("tab", { name: "관리자 전용 링크" }).click()
    await expect(shareDialog.getByLabel("관리자 전용 링크")).toHaveValue(/\/system\/api\/v1\/adm\/cloud\/files\/102\/content/)
    await shareDialog.getByRole("tab", { name: "외부 공유 링크" }).click()
    await expect(shareDialog.getByRole("button", { name: "해제" }).first()).toBeVisible()
    await shareDialog.getByRole("button", { name: "모두 해제" }).click()
    await expect.poll(() => mocks.revokedShareLinkIds.length).toBeGreaterThan(0)
    await shareDialog.getByRole("button", { name: "닫기" }).click()
    await expect(shareDialog).toHaveCount(0)

    // 2. Upload 4+ files simultaneously to verify scheduler re-entry finishes every queued item
    await page.getByLabel("클라우드 파일 업로드").setInputFiles([
      { name: "batch-1.txt", mimeType: "text/plain", buffer: Buffer.from("one") },
      { name: "batch-2.txt", mimeType: "text/plain", buffer: Buffer.from("two") },
      { name: "batch-3.txt", mimeType: "text/plain", buffer: Buffer.from("three") },
      { name: "batch-4.txt", mimeType: "text/plain", buffer: Buffer.from("four") },
    ])
    await expect.poll(() => mocks.uploadedNames, { timeout: 10_000 }).toEqual(
      expect.arrayContaining(["batch-1.txt", "batch-2.txt", "batch-3.txt", "batch-4.txt"])
    )

    // 3. List view: sortable column header + context menu rename + FloatingBulkBar MoveItemsModal
    await switchToCloudListView(page)
    await page.getByRole("button", { name: "이름" }).click()
    await page.getByRole("checkbox", { name: "batch-1.txt 선택" }).check()
    await page.getByRole("checkbox", { name: "batch-2.txt 선택" }).check()
    const bulkBar = page.getByRole("region", { name: "2개 선택됨" })
    await expect(bulkBar).toBeVisible()
    await bulkBar.getByRole("button", { name: "폴더 이동" }).click()

    const moveDialog = page.getByRole("dialog", { name: "선택한 2개 파일 이동" })
    await expect(moveDialog).toBeVisible()
    await moveDialog.getByRole("textbox", { name: "이동할 폴더" }).fill("2026 세미나/자료")
    await moveDialog.getByRole("button", { name: "이동" }).click()
    await expect(moveDialog).toHaveCount(0)
    await expect(page.getByRole("status").filter({ hasText: "2개 파일을 이동했습니다." })).toBeVisible()

    await page.locator('button[title="batch-3.txt"]').click({ button: "right" })
    const contextMenu = page.getByRole("menu", { name: "batch-3.txt 더 보기" })
    await expect(contextMenu).toBeVisible()
    await contextMenu.getByRole("menuitem", { name: /이름 변경/ }).click()

    const renameDialog = page.getByRole("dialog", { name: "파일 이름 변경" })
    await expect(renameDialog).toBeVisible()
    await renameDialog.getByRole("textbox", { name: "새 파일 이름" }).fill("batch-3-renamed.txt")
    await renameDialog.getByRole("button", { name: "저장" }).click()
    await expect(renameDialog).toHaveCount(0)
    await expect(page.getByRole("row", { name: /batch-3-renamed\.txt/ })).toBeVisible()

    // 4. Keyboard F2 shortcut opens rename dialog for active file
    await page.locator('button[title="batch-3-renamed.txt"]').click()
    await page.locator("body").press("F2")
    await expect(page.getByRole("dialog", { name: "파일 이름 변경" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog", { name: "파일 이름 변경" })).toHaveCount(0)
  })

  test("CloudShareLinkModal은 navigator.clipboard 미지원 시 거짓 복사 토스트 없이 에러 토스트를 표시한다", async ({
    page,
  }) => {
    const mocks = await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: undefined,
      })
    })

    await page.goto("/admin/cloud")
    await page.locator('button[title="home-server-rack.png"]').click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()

    const shareDialog = page.getByRole("dialog", { name: "공유 링크 관리" })
    await expect(shareDialog).toBeVisible()
    await shareDialog.getByRole("button", { name: "공유 링크 발급" }).click()
    await expect.poll(() => mocks.shareLinkRequests.length).toBe(1)

    const shareErrorToast = page.getByRole("status").filter({ hasText: "클립보드 접근 권한이 없습니다" })
    await expect(shareErrorToast).toBeVisible()
    await expect(page.getByText(/복사됨/)).toHaveCount(0)
    const toastZOrder = await shareErrorToast.evaluate((toastEl) => {
      const dialog = document.querySelector('[role="dialog"]')
      const backdrop = dialog?.parentElement
      const rect = toastEl.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
      return {
        toastZ: Number.parseInt(window.getComputedStyle(toastEl).zIndex || "0", 10),
        backdropZ: Number.parseInt(backdrop ? window.getComputedStyle(backdrop).zIndex || "0" : "0", 10),
        hitsToast: hit !== null && (hit === toastEl || toastEl.contains(hit)),
      }
    })
    expect(toastZOrder.toastZ).toBeGreaterThan(toastZOrder.backdropZ)
    expect(toastZOrder.hitsToast).toBe(true)
    await shareErrorToast.getByRole("button", { name: "닫기" }).click()
    await expect(shareErrorToast).toHaveCount(0)
    await expect(shareDialog.getByLabel("외부 공유 링크")).toHaveValue(
      /\/system\/api\/v1\/public\/cloud\/files\/102\/share\?token=/
    )

    await shareDialog.getByRole("tab", { name: "관리자 전용 링크" }).click()
    const copyInternalBtn = shareDialog.getByRole("button", { name: "관리자 전용 링크 복사" })
    await copyInternalBtn.click()
    await expect(
      page.getByRole("status").filter({ hasText: "클립보드 접근 권한이 없습니다" })
    ).toBeVisible()
    await expect(copyInternalBtn).toHaveText("관리자 전용 링크 복사")
    await expect(page.getByText(/복사됨/)).toHaveCount(0)
  })

  test("(pointer: coarse) 환경에서 그리드·테이블 체크박스 >=44x44px 터치 영역과 CloudModalBackdrop z-index(210 > 160)가 충족된다", async ({
    browser,
  }) => {
    const context = await browser.newContext({
      hasTouch: true,
      isMobile: true,
      viewport: { width: 390, height: 844 },
    })
    const page = await context.newPage()
    try {
      await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })
      await page.goto("/admin/cloud")

      const pointerCoarse = await page.evaluate(() => window.matchMedia("(pointer: coarse)").matches)
      expect(pointerCoarse).toBe(true)

      const gridCheckbox = page.getByRole("checkbox", { name: "home-server-rack.png 선택" })
      const gridHitArea = gridCheckbox.locator("..")
      await expect(gridHitArea).toBeVisible()
      const gridBox = await gridHitArea.boundingBox()
      expect(gridBox?.width ?? 0).toBeGreaterThanOrEqual(44)
      expect(gridBox?.height ?? 0).toBeGreaterThanOrEqual(44)
      await gridHitArea.click({ position: { x: 4, y: 4 } })
      await expect(gridCheckbox).toBeChecked()

      await switchToCloudListView(page)
      const tableCheckbox = page.getByRole("checkbox", { name: "home-server-rack.png 선택" })
      const tableHitArea = tableCheckbox.locator("..")
      await expect(tableHitArea).toBeVisible()
      const tableBox = await tableHitArea.boundingBox()
      expect(tableBox?.width ?? 0).toBeGreaterThanOrEqual(44)
      expect(tableBox?.height ?? 0).toBeGreaterThanOrEqual(44)
      await expect(tableCheckbox).toBeChecked()
      await tableHitArea.click({ position: { x: 4, y: 4 } })
      await expect(tableCheckbox).not.toBeChecked()
      await tableHitArea.click({ position: { x: 4, y: 4 } })
      await expect(tableCheckbox).toBeChecked()
      await tableHitArea.click({ position: { x: 4, y: 4 } })
      await expect(tableCheckbox).not.toBeChecked()

      await page.getByRole("button", { name: /새 폴더/ }).click()
      const newFolderDialog = page.getByRole("dialog", { name: "새 폴더 만들기" })
      await expect(newFolderDialog).toBeVisible()
      const backdropZIndex = await newFolderDialog
        .locator("..")
        .evaluate((el) => Number(window.getComputedStyle(el).zIndex))
      expect(backdropZIndex).toBe(210)
      expect(backdropZIndex).toBeGreaterThan(160)
    } finally {
      await context.close()
    }
  })

  test("?folder=docs 직접 진입 시 facets.folders 기반 하위 폴더 브레드크럼 탐색과 OLDEST 정렬 URL 동기화가 동작한다", async ({
    page,
  }) => {
    const folderFiles: CloudFileFixture[] = [
      {
        id: 201,
        ownerMemberId: 1,
        originalFilename: "docs-older.pdf",
        contentType: "application/pdf",
        byteSize: 1024,
        mediaKind: "DOCUMENT",
        folderPath: "docs",
        createdAt: "2026-06-08T09:00:00Z",
        modifiedAt: "2026-06-08T09:00:00Z",
      },
      {
        id: 202,
        ownerMemberId: 1,
        originalFilename: "docs-root.pdf",
        contentType: "application/pdf",
        byteSize: 2048,
        mediaKind: "DOCUMENT",
        folderPath: "docs",
        createdAt: "2026-06-10T09:00:00Z",
        modifiedAt: "2026-06-10T09:00:00Z",
      },
      {
        id: 203,
        ownerMemberId: 1,
        originalFilename: "docs-2026.pdf",
        contentType: "application/pdf",
        byteSize: 3072,
        mediaKind: "DOCUMENT",
        folderPath: "docs/2026",
        createdAt: "2026-06-12T09:00:00Z",
        modifiedAt: "2026-06-12T09:00:00Z",
      },
      {
        id: 204,
        ownerMemberId: 1,
        originalFilename: "docs-2026-q1.pdf",
        contentType: "application/pdf",
        byteSize: 4096,
        mediaKind: "DOCUMENT",
        folderPath: "docs/2026/q1",
        createdAt: "2026-06-14T09:00:00Z",
        modifiedAt: "2026-06-14T09:00:00Z",
      },
      {
        id: 205,
        ownerMemberId: 1,
        originalFilename: "photos-unrelated.png",
        contentType: "image/png",
        byteSize: 512,
        mediaKind: "PHOTO",
        folderPath: "photos",
        createdAt: "2026-06-15T09:00:00Z",
        modifiedAt: "2026-06-15T09:00:00Z",
      },
    ]

    await setupAdminCloudMocks(page, { initialFiles: folderFiles })
    await page.goto("/admin/cloud?folder=docs")
    await switchToCloudListView(page)

    await expect(page.getByRole("row", { name: /docs-root\.pdf/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /docs-older\.pdf/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /docs-2026\.pdf/ })).toHaveCount(0)

    const subfolder2026 = page.locator('button[title="/docs/2026"]')
    await expect(subfolder2026).toBeVisible()
    await subfolder2026.click()

    await expect.poll(() => new URL(page.url()).searchParams.get("folder")).toBe("docs/2026")
    await expect(page.getByRole("row", { name: /docs-2026\.pdf/ })).toBeVisible()
    await expect(page.locator('button[title="/docs/2026/q1"]')).toBeVisible()

    await page.locator('nav[aria-label="폴더 경로 탐색"] button[title="/docs"]').click()
    await expect.poll(() => new URL(page.url()).searchParams.get("folder")).toBe("docs")
    await expect(page.getByRole("row", { name: /docs-root\.pdf/ })).toBeVisible()

    await page.getByLabel("파일 정렬").selectOption("OLDEST")
    await expect.poll(() => new URL(page.url()).searchParams.get("sort")).toBe("OLDEST")
    expect(new URL(page.url()).searchParams.get("dir")).toBeNull()
    await expect(page.locator("tbody tr").first()).toContainText("docs-older.pdf")

    await page.goto("/admin/cloud?folder=docs&sort=OLDEST&dir=desc")
    await expect(page.getByRole("row", { name: /docs-root\.pdf/ })).toBeVisible()
    await page.waitForTimeout(200)
    expect(new URL(page.url()).searchParams.get("sort")).toBe("OLDEST")
    expect(new URL(page.url()).searchParams.get("dir")).toBe("desc")
    await expect(page.locator("tbody tr").first()).toContainText("docs-root.pdf")

    const savedPrefsJson = await page.evaluate(() =>
      window.localStorage.getItem("admin.cloud.viewPreferences.v1")
    )
    expect(savedPrefsJson).not.toBeNull()
    expect(JSON.parse(savedPrefsJson ?? "{}").viewMode).toBe("list")

    await page.goto("/admin/cloud?folder=docs&dir=asc")
    await expect(page.getByRole("row", { name: /docs-root\.pdf/ })).toBeVisible()
    await page.waitForTimeout(200)
    expect(new URL(page.url()).searchParams.get("sort")).toBeNull()
    expect(new URL(page.url()).searchParams.get("dir")).toBe("asc")
    await expect(page.locator("tbody tr").first()).toContainText("docs-older.pdf")

    const prefsAfterUrlHydration = await page.evaluate(() =>
      window.localStorage.getItem("admin.cloud.viewPreferences.v1")
    )
    expect(JSON.parse(prefsAfterUrlHydration ?? "{}")).toMatchObject({
      viewMode: "list",
      sortMode: "OLDEST",
    })

    const pushedSpaRoute = await page.evaluate(async () => {
      const nextWin = window as Window & {
        next?: { router?: { push: (url: string) => Promise<boolean> } }
      }
      if (!nextWin.next?.router) return false
      await nextWin.next.router.push("/admin/cloud")
      return true
    })
    expect(pushedSpaRoute).toBe(true)
    await expect.poll(() => new URL(page.url()).search).toBe("")
    await expect(page.locator('button[title="/docs"]')).toBeVisible()
    await expect(page.locator('button[title="/photos"]')).toBeVisible()
    await expect(page.getByRole("row", { name: /photos-unrelated\.png/ })).toBeVisible()

    await page.goBack()
    await expect.poll(() => new URL(page.url()).searchParams.get("folder")).toBe("docs")
    await expect.poll(() => new URL(page.url()).searchParams.get("dir")).toBe("asc")
    await expect(page.getByRole("row", { name: /docs-root\.pdf/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /photos-unrelated\.png/ })).toHaveCount(0)
    await expect(page.locator('button[title="/photos"]')).toHaveCount(0)
    await expect(page.locator("tbody tr").first()).toContainText("docs-older.pdf")
  })

  test("CloudShareLinkModal과 CloudInspectorVideoSection은 파일 전환 시 이전 토큰을 즉시 비우고 지연 응답 덮어쓰기를 차단하며 .sh 업로드를 허용한다", async ({
    page,
  }) => {
    const secondVideo: CloudFileFixture = {
      id: 105,
      ownerMemberId: 1,
      originalFilename: "release-demo.mp4",
      contentType: "video/mp4",
      byteSize: 4_194_304,
      mediaKind: "VIDEO",
      folderPath: "/video",
      createdAt: "2026-06-12T12:00:00Z",
      modifiedAt: "2026-06-12T12:00:00Z",
    }
    const mocks = await setupAdminCloudMocks(page, {
      initialFiles: [...CLOUD_FILES, secondVideo],
      initialShareTokensByFileId: {
        "102": [
          {
            id: 9501,
            fileId: 102,
            purpose: "SHARE_LINK",
            createdAt: "2026-06-26T00:00:00Z",
            expiresAt: "2026-06-27T00:00:00Z",
          },
        ],
        "101": [],
      },
      shareLinksDelayMsByFileId: {
        "102": 350,
      },
      initialPlaybackTokensByFileId: {
        "103": [
          {
            id: 9601,
            fileId: 103,
            purpose: "EXTERNAL_PLAYBACK",
            createdAt: "2026-06-26T00:00:00Z",
            expiresAt: "2026-06-27T00:00:00Z",
          },
        ],
        "105": [
          {
            id: 9602,
            fileId: 105,
            purpose: "EXTERNAL_PLAYBACK",
            createdAt: "2026-06-26T00:00:00Z",
            expiresAt: "2026-06-27T00:00:00Z",
          },
        ],
      },
      externalPlaybackTokenDelayMs: 400,
      externalPlaybackTokensListDelayMsByFileId: {
        "103": 400,
      },
      shareIssueDelayMsByFileId: {
        "102": 400,
      },
    })

    await page.goto("/admin/cloud")

    // 1) CloudShareLinkModal: 102 지연 응답 중 닫고 101로 열면 9501이 남지 않고 지연 응답도 덮어쓰지 않음
    await page.locator('button[title="home-server-rack.png"]').click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()
    const shareDialog = page.getByRole("dialog", { name: "공유 링크 관리" })
    await expect(shareDialog.getByText(/#9501/)).toBeVisible()
    await shareDialog.getByRole("button", { name: "닫기" }).click()
    await expect(shareDialog).toHaveCount(0)

    await page.locator('button[title="운영 점검 리포트.pdf"]').click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()
    await expect(shareDialog).toBeVisible()
    await expect(shareDialog.getByText(/#9501/)).toHaveCount(0)
    await expect(shareDialog.getByText("발급된 링크가 없습니다.")).toBeVisible()
    await shareDialog.getByRole("button", { name: "닫기" }).click()

    // 102 지연 요청 발생 -> 완료 전 닫기 -> 101 즉시 열기 -> 102 응답 도착 후에도 9501 미노출
    await page.locator('button[title="home-server-rack.png"]').click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()
    await shareDialog.getByRole("button", { name: "닫기" }).click()
    await page.locator('button[title="운영 점검 리포트.pdf"]').click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()
    await page.waitForTimeout(450)
    await expect(shareDialog.getByText(/#9501/)).toHaveCount(0)
    await expect(shareDialog.getByText("발급된 링크가 없습니다.")).toBeVisible()
    await shareDialog.getByRole("button", { name: "닫기" }).click()

    // 1b) 동일 파일 모달 닫기 -> 즉시 재오픈 시 이전 발급 세션 응답 덮어쓰기 차단
    await page.locator('button[title="home-server-rack.png"]').click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()
    await shareDialog.getByRole("button", { name: "공유 링크 발급" }).click()
    await shareDialog.getByRole("button", { name: "닫기" }).click()
    await page.getByLabel("클라우드 상세정보").getByRole("button", { name: "공유 링크" }).click()
    await page.waitForTimeout(500)
    await expect(shareDialog.getByLabel("외부 공유 링크")).toHaveCount(0)
    await expect(page.getByText(/외부 공유 링크 — 복사됨/)).toHaveCount(0)
    await shareDialog.getByRole("button", { name: "닫기" }).click()

    // 2) CloudInspectorVideoSection: 103 지연 조회 중 105로 전환하면 9602만 표시되고 9601로 덮어쓰지 않음
    await page.locator('button[title="deploy-walkthrough.mp4"]').click()
    await page.locator('button[title="release-demo.mp4"]').click()
    const detailPanel = page.getByLabel("클라우드 상세정보")
    await expect(detailPanel.getByText(/#9602/)).toBeVisible()
    await page.waitForTimeout(500)
    await expect(detailPanel.getByText(/#9602/)).toBeVisible()
    await expect(detailPanel.getByText(/#9601/)).toHaveCount(0)

    // 2b) 동일 동영상 103 -> 명령 발급 중 105 -> 즉시 103 복귀 시 이전 세션 명령 결과 차단
    await page.locator('button[title="deploy-walkthrough.mp4"]').click()
    await detailPanel.getByRole("button", { name: "IINA 명령 복사" }).click()
    await page.locator('button[title="release-demo.mp4"]').click()
    await page.locator('button[title="deploy-walkthrough.mp4"]').click()
    await page.waitForTimeout(500)
    await expect(detailPanel.getByLabel("직접 복사할 명령")).toHaveCount(0)
    await expect(detailPanel.getByText(/IINA 명령을/)).toHaveCount(0)

    // 3) .sh 텍스트 스크립트 업로드 허용 확인
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "deploy.sh",
      mimeType: "application/x-sh",
      buffer: Buffer.from("#!/usr/bin/env bash\necho deploy\n"),
    })
    await expect.poll(() => mocks.uploadedNames).toContain("deploy.sh")
  })
})
