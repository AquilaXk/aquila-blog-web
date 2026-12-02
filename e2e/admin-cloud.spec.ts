import { expect, test } from "@playwright/test"
import { writeFileSync } from "node:fs"
import {
  CLOUD_FILES,
  type CloudFileFixture,
  expectPdfPreviewFitsDetailPanel,
  pixelPng,
  setupAdminCloudMocks,
  switchToCloudListView,
} from "./helpers/adminCloudFixtures"

test.describe("관리자 클라우드", () => {
  test("Strapi형 비주얼 에셋 그리드·목록 전환, 다중 업로드 큐, 취소, 삭제와 owner 전용 preview drawer가 동작한다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page)
    const browserErrors: string[] = []

    page.on("pageerror", (error) => {
      browserErrors.push(error.message)
    })
    page.on("console", (message) => {
      if (message.type() === "error") browserErrors.push(message.text())
      if (
        message.type() === "warning" &&
        (message.text().includes("standardFontDataUrl") || message.text().includes("ZapfDingbats"))
      ) {
        browserErrors.push(message.text())
      }
    })
    await page.addInitScript(() => {
      Object.assign(window, { __adminCloudCopiedText: "", __adminCloudPromptText: "" })
      const clipboard = {
        writeText: async (text: string) => {
          Object.assign(window, { __adminCloudCopiedText: text })
        },
      }
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: clipboard,
      })
      Object.defineProperty(window, "prompt", {
        configurable: true,
        value: (_message: string, value?: string) => {
          Object.assign(window, { __adminCloudPromptText: value || "" })
          return value || ""
        },
      })
    })

    await page.goto("/admin/cloud")

    await expect(page.getByRole("heading", { name: "클라우드", level: 1 })).toBeVisible()
    const headerUploadButton = page.getByRole("button", {
      name: "파일 업로드",
      exact: true,
    })
    await expect(headerUploadButton).toBeVisible()
    await expect(headerUploadButton).toContainText("파일 업로드")
    const cloudDropSurface = page.locator("[data-drag-active]")
    await cloudDropSurface.dispatchEvent("dragover")
    await expect(cloudDropSurface).toHaveAttribute("data-drag-active", "true")
    await expect(page.getByText("파일을 놓아 클라우드에 업로드")).toBeVisible()
    await cloudDropSurface.dispatchEvent("dragleave")
    await expect(cloudDropSurface).toHaveAttribute("data-drag-active", "false")
    await expect(page.getByRole("link", { name: "클라우드" }).first()).toHaveAttribute("href", "/admin/cloud")
    await expect(page.getByRole("button", { name: "그리드 보기" })).toHaveAttribute("aria-pressed", "true")
    await expect(page.getByRole("button", { name: "목록 보기" })).toHaveAttribute("aria-pressed", "false")
    await expect(page.getByTestId("assets-grid")).toBeVisible()
    await expect(page.getByRole("listitem").filter({ hasText: /운영 점검 리포트\.pdf/ })).toBeVisible()
    await expect(page.getByRole("listitem").filter({ hasText: /home-server-rack\.png/ })).toBeVisible()
    await expect(page.getByRole("listitem").filter({ hasText: /deploy-walkthrough\.mp4/ })).toBeVisible()

    await switchToCloudListView(page)
    await expect(page.getByRole("button", { name: "목록 보기" })).toHaveAttribute("aria-pressed", "true")
    await expect(page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /home-server-rack\.png/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /deploy-walkthrough\.mp4/ })).toBeVisible()
    await expect(page.getByText("표시할 파일이 없습니다.")).toHaveCount(0)
    await expect(page.getByLabel("클라우드 상세정보")).toHaveAttribute("data-mode", "inline")
    await expect(page.getByRole("button", { name: /새 폴더/ })).toBeVisible()
    await expect(page.getByRole("button", { name: /즐겨찾기/ })).toHaveCount(0)
    await expect(page.getByRole("button", { name: "상세 패널 보기" })).toBeVisible()
    await expect(page.getByText("문", { exact: true })).toHaveCount(0)
    await expect(page.getByText("PDF").first()).toBeVisible()
    await expect(page.getByLabel("관리자 검색")).toHaveCount(0)
    await expect(page.getByPlaceholder("관리자 메뉴 검색")).toHaveCount(0)

    const folderNav = page.getByLabel("폴더 경로 탐색").last()
    await folderNav.getByRole("button", { name: "photos", exact: true }).click()
    await expect.poll(() => mocks.requestedFolderPaths).toContain("photos")
    await expect(page.getByRole("row", { name: /home-server-rack\.png/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })).toHaveCount(0)
    await page.getByRole("button", { name: "루트", exact: true }).click()

    const searchInput = page.getByLabel("클라우드 파일 검색")
    await searchInput.fill("deploy")
    await expect(page.getByRole("row", { name: /deploy-walkthrough\.mp4/ })).toBeVisible()

    await page.getByLabel("파일 종류 필터").getByRole("button", { name: "동영상" }).click()
    await expect.poll(() => mocks.requestedKinds).toContain("VIDEO")
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "필터 제외 문서.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 filtered cache guard"),
    })
    await expect.poll(() => mocks.uploadedNames).toContain("필터 제외 문서.pdf")
    await expect(page.getByRole("row", { name: /필터 제외 문서\.pdf/ })).toHaveCount(0)

    await page.getByLabel("파일 종류 필터").getByRole("button", { name: "전체" }).click()
    await searchInput.fill("")
    await page.getByLabel("클라우드 파일 업로드").setInputFiles([
      {
        name: "신규 운영 문서.pdf",
        mimeType: "application/pdf",
        buffer: Buffer.from("%PDF-1.4 mock upload"),
      },
      {
        name: "배포 캡처.png",
        mimeType: "image/png",
        buffer: pixelPng,
      },
    ])

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(uploadPanel).toHaveCSS("position", "fixed")
    await expect(uploadPanel).toHaveCSS("z-index", "29")
    await expect(uploadPanel.getByRole("heading", { name: /항목 .* 업로드/ })).toBeVisible()
    await expect(uploadPanel.getByText("신규 운영 문서.pdf")).toBeVisible()
    await expect(uploadPanel.getByText("배포 캡처.png")).toBeVisible()
    await expect.poll(() => mocks.uploadedNames).toEqual(
      expect.arrayContaining(["신규 운영 문서.pdf", "배포 캡처.png"])
    )
    await expect(uploadPanel.getByText("완료").first()).toBeVisible()
    await expect(page.getByText("신규 운영 문서.pdf 업로드 완료")).toHaveCount(0)
    await expect(page.getByRole("row", { name: /신규 운영 문서\.pdf/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /배포 캡처\.png/ })).toBeVisible()

    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "취소할 영상.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]),
    })
    await expect(uploadPanel.getByText("취소할 영상.mp4")).toBeVisible()
    await uploadPanel.getByRole("button", { name: "취소할 영상.mp4 업로드 취소" }).click()
    await expect(uploadPanel.getByText("취소됨")).toBeVisible()
    await expect(page.getByRole("row", { name: /취소할 영상\.mp4/ })).toHaveCount(0)
    await uploadPanel.getByRole("button", { name: "종료된 업로드 항목 지우기" }).click()
    await expect(page.getByLabel("업로드 중인 파일")).toHaveCount(0)

    await page.locator('button[title="운영 점검 리포트.pdf"]').click()
    await expect(page.getByRole("heading", { name: "운영 점검 리포트.pdf" })).toBeVisible()
    await expect(page.getByText("소유자만 보기 (비공개)").first()).toBeVisible()
    await expect(page.getByText("미리보기 완료")).toBeVisible()
    await expectPdfPreviewFitsDetailPanel(page, "운영 점검 리포트.pdf PDF 미리보기")
    await page.getByRole("button", { name: "상세 패널 닫기" }).click()
    await expect(page.getByLabel("클라우드 상세정보")).toHaveCount(0)
    await page.getByRole("button", { name: "상세 패널 보기" }).click()
    await expect(page.getByRole("heading", { name: "운영 점검 리포트.pdf" })).toBeVisible()
    await page.waitForTimeout(100)
    expect(browserErrors.filter((message) => message.includes("Worker was terminated"))).toEqual([])
    expect(browserErrors.filter((message) => message.includes("standardFontDataUrl"))).toEqual([])
    expect(browserErrors.filter((message) => message.includes("ZapfDingbats"))).toEqual([])

    await page.locator('button[title="home-server-rack.png"]').click()
    await expect(page.getByRole("heading", { name: "home-server-rack.png" })).toBeVisible()
    await expect(page.getByAltText("home-server-rack.png")).toBeVisible()
    await expect(page.getByLabel("사진 썸네일")).toHaveCount(0)

    await page.locator('button[title="deploy-walkthrough.mp4"]').click()
    await expect(page.getByRole("heading", { name: "deploy-walkthrough.mp4" })).toBeVisible()
    await expect(page.getByText("IINA playback model")).toHaveCount(0)
    await expect(page.getByRole("button", { name: "IINA 명령 복사" })).toBeVisible()
    await expect(page.getByRole("button", { name: "mpv 명령 복사" })).toBeVisible()
    await expect(page.getByText(/챕터 \d+개/)).toHaveCount(0)
    await expect(page.getByText(/재생 기록/)).toHaveCount(0)
    await expect(page.getByRole("button", { name: "자막" })).toHaveCount(0)

    const video = page.locator("video")
    await expect(video).toBeVisible()
    await page.getByRole("button", { name: "1.5x" }).click()
    await expect.poll(async () => video.evaluate((node) => (node as HTMLVideoElement).playbackRate)).toBe(1.5)
    await page.getByRole("button", { name: "IINA 명령 복사" }).click()
    await expect(page.getByRole("status")).toContainText("IINA 명령을 복사했습니다")
    await expect.poll(() => mocks.externalPlaybackTokenRequests).toEqual(["103"])
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as typeof window & { __adminCloudCopiedText?: string }).__adminCloudCopiedText || ""
        )
      )
      .toContain('iina "')
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as typeof window & { __adminCloudCopiedText?: string }).__adminCloudCopiedText || ""
        )
      )
      .toMatch(/^iina "https?:\/\//)
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as typeof window & { __adminCloudCopiedText?: string }).__adminCloudCopiedText || ""
        )
      )
      .toContain("/system/api/v1/adm/cloud/files/103/external-content?token=external-token-103")
    await page.evaluate(() => {
      Object.assign(window, { __adminCloudCopiedText: "", __adminCloudPromptText: "" })
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: {
          writeText: async () => {
            throw new DOMException("Clipboard denied", "NotAllowedError")
          },
        },
      })
    })
    await page.getByRole("button", { name: "mpv 명령 복사" }).click()
    await expect(page.getByRole("status").filter({ hasText: "mpv 명령을 표시했습니다. 6시간 동안 유효합니다." })).toBeVisible()
    await expect.poll(() => mocks.externalPlaybackTokenRequests).toEqual(["103", "103"])
    const manualCmdInput = page.getByLabel("직접 복사할 명령")
    await expect(manualCmdInput).toBeVisible()
    await expect(manualCmdInput).toHaveValue(/^mpv "https?:\/\/.*\/system\/api\/v1\/adm\/cloud\/files\/103\/external-content\?token=external-token-103"$/)
    const promptText = await page.evaluate(
      () => (window as typeof window & { __adminCloudPromptText?: string }).__adminCloudPromptText || ""
    )
    expect(promptText).toBe("")

    await expect(page.getByRole("button", { name: "deploy-walkthrough.mp4 삭제" })).toHaveCount(0)
    await page.getByRole("checkbox", { name: "deploy-walkthrough.mp4 선택" }).check()
    await page.getByRole("button", { name: "선택 삭제" }).click()
    await expect(page.getByRole("dialog", { name: "파일 삭제" })).toBeVisible()
    expect(mocks.deletedIds).toEqual([])
    await page.getByRole("dialog", { name: "파일 삭제" }).getByRole("button", { name: "삭제" }).click()
    await expect.poll(() => mocks.deletedIds).toContain("103")
  })

  test("목록 로딩 중에도 클라우드 작업공간과 툴바를 유지한다", async ({ page }) => {
    await setupAdminCloudMocks(page, { listDelayMs: 450 })

    await page.goto("/admin/cloud")

    await expect(page.getByRole("heading", { name: "클라우드", level: 1 })).toBeVisible()
    await expect(page.locator('button[aria-label="파일 업로드"]').first()).toBeVisible()
    await expect(page.getByRole("status", { name: "파일 목록 로딩" })).toBeVisible()
    await expect(page.locator("[data-admin-cloud-skeleton-row]")).toHaveCount(3)
    await expect(page.getByText("파일을 불러오는 중입니다.")).toHaveCount(0)
    await expect(page.getByRole("listitem").filter({ hasText: /운영 점검 리포트\.pdf/ })).toBeVisible()
    await expect(page.getByRole("status", { name: "파일 목록 로딩" })).toHaveCount(0)
  })

  test("외부 재생 token 응답 중 선택이 바뀌면 이전 파일 명령을 복사하지 않는다", async ({ page }) => {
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
      externalPlaybackTokenDelayMs: 250,
      initialFiles: [...CLOUD_FILES, secondVideo],
    })

    await page.goto("/admin/cloud")
    await page.locator('button[title="deploy-walkthrough.mp4"]').click()
    await page.getByRole("button", { name: "IINA 명령 복사" }).click()
    await expect.poll(() => mocks.externalPlaybackTokenRequests).toEqual(["103"])

    await page.locator('button[title="release-demo.mp4"]').click()
    await expect(page.getByRole("heading", { name: "release-demo.mp4" })).toBeVisible()
    await page.waitForTimeout(350)

    await expect
      .poll(() =>
        page.evaluate(
          () => (window as typeof window & { __adminCloudCopiedText?: string }).__adminCloudCopiedText || ""
        )
      )
      .toBe("")
    await expect(page.getByRole("status").filter({ hasText: /명령/ })).toHaveCount(0)
  })

  test("외부 재생 token 응답 중 상세 패널이 닫히면 이전 파일 명령을 복사하지 않는다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page, {
      externalPlaybackTokenDelayMs: 250,
    })

    await page.goto("/admin/cloud")
    await page.locator('button[title="deploy-walkthrough.mp4"]').click()
    await page.getByRole("button", { name: "IINA 명령 복사" }).click()
    await expect.poll(() => mocks.externalPlaybackTokenRequests).toEqual(["103"])

    await page.getByRole("button", { name: "상세 패널 닫기" }).click()
    await expect(page.getByLabel("클라우드 상세정보")).toHaveCount(0)
    await page.waitForTimeout(350)

    await expect
      .poll(() =>
        page.evaluate(
          () => (window as typeof window & { __adminCloudCopiedText?: string }).__adminCloudCopiedText || ""
        )
      )
      .toBe("")
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as typeof window & { __adminCloudPromptText?: string }).__adminCloudPromptText || ""
        )
      )
      .toBe("")
  })

  test.describe("대용량 동영상 분할 업로드", () => {
    test.describe.configure({ mode: "default" })

    test("100MB 초과 동영상은 resumable 세션과 조각 업로드로 처리한다", async ({ page }, testInfo) => {
      test.slow()
      const mocks = await setupAdminCloudMocks(page)
      const largeVideo = Buffer.alloc(101 * 1024 * 1024)
      Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]).copy(largeVideo)
      const largeVideoPath = testInfo.outputPath("대용량 교육 영상.mp4")
      writeFileSync(largeVideoPath, largeVideo)

      await page.goto("/admin/cloud")
      await switchToCloudListView(page)
      await page.getByLabel("클라우드 파일 업로드").setInputFiles(largeVideoPath)

      await expect.poll(() => mocks.videoSessionCreates).toContain("대용량 교육 영상.mp4")
      await expect.poll(() => mocks.videoPartNumbers, { timeout: 25_000 }).toEqual([1, 2])
      await expect.poll(() => mocks.videoCompletes, { timeout: 25_000 }).toEqual(["301"])
      await expect(page.getByLabel("업로드 중인 파일").getByText("완료", { exact: true })).toBeVisible()
      await expect(page.getByRole("row", { name: /대용량 교육 영상\.mp4/ })).toBeVisible()
      expect(mocks.uploadedNames).not.toContain("대용량 교육 영상.mp4")
      expect(mocks.videoCancels).toEqual([])
    })

  test("대용량 동영상 일시 503 실패는 재시도 백오프 후 자동 복구된다", async ({ page }, testInfo) => {
    const autoRecoverMocks = await setupAdminCloudMocks(page, { failVideoPartOnceNumber: 2 })
    const largeVideo = Buffer.alloc(101 * 1024 * 1024)
    Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]).copy(largeVideo)
    const autoVideoPath = testInfo.outputPath("자동복구 교육 영상.mp4")
    writeFileSync(autoVideoPath, largeVideo)

    await page.goto("/admin/cloud")
    await page.getByLabel("클라우드 파일 업로드").setInputFiles(autoVideoPath)
    await expect.poll(() => autoRecoverMocks.videoCompletes, { timeout: 25_000 }).toEqual(["301"])
    expect(autoRecoverMocks.videoPartNumbers).toEqual([1, 2])
  })

  test("대용량 동영상 part 재시도 소진 후 수동 재시도는 기존 세션의 업로드된 조각부터 이어간다", async ({
    page,
  }, testInfo) => {
    test.slow()
    const mocks = await setupAdminCloudMocks(page, { failVideoPartFailureCounts: { 2: 3 } })
    const largeVideo = Buffer.alloc(101 * 1024 * 1024)
    Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]).copy(largeVideo)
    const largeVideoPath = testInfo.outputPath("대용량 교육 영상.mp4")
    writeFileSync(largeVideoPath, largeVideo)

    await page.goto("/admin/cloud")
    await page.getByLabel("클라우드 파일 업로드").setInputFiles(largeVideoPath)

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(page.getByText(/대용량 교육 영상\.mp4 업로드 실패/)).toBeVisible({ timeout: 25_000 })
    await expect(uploadPanel.getByRole("heading", { name: "항목 1개 업로드 실패/취소" })).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.entries(window.localStorage)
            .filter(([key]) => key.startsWith("aquila-cloud-video-upload-session"))
            .map(([, value]) => value)
        )
      )
      .toEqual(["301"])
    expect(mocks.videoSessionCreates).toEqual(["대용량 교육 영상.mp4"])
    expect(mocks.videoPartNumbers).toEqual([1])
    expect(mocks.videoCancels).toEqual([])

    await uploadPanel.getByRole("button", { name: "대용량 교육 영상.mp4 업로드 다시 시도" }).click()

    await expect.poll(() => mocks.videoSessionGets).toContain("301")
    await expect.poll(() => mocks.videoPartNumbers).toEqual([1, 2])
    await expect.poll(() => mocks.videoCompletes).toEqual(["301"])
    expect(mocks.videoSessionCreates).toEqual(["대용량 교육 영상.mp4"])
    expect(mocks.videoCancels).toEqual([])
  })

  test("대용량 동영상 재시도는 서버 정규화 파일명 세션을 버리지 않는다", async ({ page }, testInfo) => {
    test.slow()
    const mocks = await setupAdminCloudMocks(page, {
      failVideoPartFailureCounts: { 2: 3 },
      normalizeVideoSessionFilename: true,
    })
    const largeVideo = Buffer.alloc(101 * 1024 * 1024)
    Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]).copy(largeVideo)
    const nfcFilename = "대용량 교육 영상.mp4"
    const nfdFilename = nfcFilename.normalize("NFD")
    const largeVideoPath = testInfo.outputPath(nfdFilename)
    writeFileSync(largeVideoPath, largeVideo)

    await page.goto("/admin/cloud")
    await page.getByLabel("클라우드 파일 업로드").setInputFiles(largeVideoPath)

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(uploadPanel.getByRole("heading", { name: "항목 1개 업로드 실패/취소" })).toBeVisible({ timeout: 25_000 })
    await uploadPanel.getByRole("button", { name: `${nfdFilename} 업로드 다시 시도` }).click()

    await expect.poll(() => mocks.videoSessionGets).toContain("301")
    await expect.poll(() => mocks.videoPartNumbers).toEqual([1, 2])
    await expect.poll(() => mocks.videoCompletes).toEqual(["301"])
    expect(mocks.videoSessionCreates).toEqual([nfdFilename])
    expect(mocks.videoCancels).toEqual([])
  })

  test("대용량 동영상 세션 조회 일시 실패는 저장된 세션을 지우지 않는다", async ({ page }, testInfo) => {
    test.slow()
    const mocks = await setupAdminCloudMocks(page, {
      failVideoPartFailureCounts: { 2: 3 },
      failVideoSessionGetOnceStatus: 503,
    })
    const largeVideo = Buffer.alloc(101 * 1024 * 1024)
    Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]).copy(largeVideo)
    const largeVideoPath = testInfo.outputPath("대용량 교육 영상.mp4")
    writeFileSync(largeVideoPath, largeVideo)

    await page.goto("/admin/cloud")
    await page.getByLabel("클라우드 파일 업로드").setInputFiles(largeVideoPath)

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(page.getByText(/대용량 교육 영상\.mp4 업로드 실패/)).toBeVisible({ timeout: 25_000 })
    await uploadPanel.getByRole("button", { name: "대용량 교육 영상.mp4 업로드 다시 시도" }).click()
    await expect(page.getByText(/대용량 교육 영상\.mp4 업로드 실패: 서버 오류가 발생했습니다/)).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() =>
          Object.entries(window.localStorage)
            .filter(([key]) => key.startsWith("aquila-cloud-video-upload-session"))
            .map(([, value]) => value)
        )
      )
      .toEqual(["301"])
    expect(mocks.videoSessionCreates).toEqual(["대용량 교육 영상.mp4"])
    expect(mocks.videoCancels).toEqual([])

    await uploadPanel.getByRole("button", { name: "대용량 교육 영상.mp4 업로드 다시 시도" }).click()
    await expect.poll(() => mocks.videoSessionGets).toEqual(["301", "301"])
    await expect.poll(() => mocks.videoPartNumbers).toEqual([1, 2])
    await expect.poll(() => mocks.videoCompletes).toEqual(["301"])
  })

  test("대용량 동영상 완료 세션은 completedFileId로 복구하고 재업로드하지 않는다", async ({ page }, testInfo) => {
    const completedVideo: CloudFileFixture = {
      id: 205,
      ownerMemberId: 1,
      originalFilename: "대용량 교육 영상.mp4",
      contentType: "video/mp4",
      byteSize: 101 * 1024 * 1024,
      mediaKind: "VIDEO",
      folderPath: "/",
      createdAt: "2026-06-12T12:00:00Z",
      modifiedAt: "2026-06-12T12:00:00Z",
    }
    const mocks = await setupAdminCloudMocks(page, {
      lookupOnlyFiles: [completedVideo],
      videoCompletedFileId: completedVideo.id,
      videoSessionStatus: "COMPLETED",
    })
    const largeVideo = Buffer.alloc(101 * 1024 * 1024)
    Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]).copy(largeVideo)
    const largeVideoPath = testInfo.outputPath("대용량 교육 영상.mp4")
    writeFileSync(largeVideoPath, largeVideo)

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)
    await page.evaluate(() => {
      const originalGetItem = Storage.prototype.getItem
      Storage.prototype.getItem = function getItemWithCompletedVideoSession(key: string) {
        if (key.startsWith("aquila-cloud-video-upload-session")) return "301"
        return originalGetItem.call(this, key)
      }
    })
    await page.getByLabel("클라우드 파일 업로드").setInputFiles(largeVideoPath)

    await expect.poll(() => mocks.videoSessionGets).toEqual(["301"])
    await expect(page.getByLabel("업로드 중인 파일").getByText("완료", { exact: true })).toBeVisible()
    await expect(page.getByRole("row", { name: /대용량 교육 영상\.mp4/ })).toBeVisible()
    expect(mocks.videoSessionCreates).toEqual([])
    expect(mocks.videoPartNumbers).toEqual([])
    expect(mocks.videoCompletes).toEqual([])
    expect(mocks.videoCancels).toEqual([])
    })
  })

  test("사진 선택 시 상세 패널은 이미지 요청을 즉시 시작하고 텍스트 로딩 상태를 숨긴다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page, { contentDelayMs: 450 })

    await page.addInitScript(() => {
      Object.assign(window, { __adminCloudPhotoLoadingTextSeen: false })

      const markIfLoadingTextExists = () => {
        if (document.body?.textContent?.includes("사진을 불러오는 중입니다.")) {
          Object.assign(window, { __adminCloudPhotoLoadingTextSeen: true })
        }
      }

      const startObserver = () => {
        markIfLoadingTextExists()
        new MutationObserver(markIfLoadingTextExists).observe(document.documentElement, {
          characterData: true,
          childList: true,
          subtree: true,
        })
      }

      if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", startObserver, { once: true })
      } else {
        startObserver()
      }
    })

    await page.goto("/admin/cloud")
    await page.locator('button[title="home-server-rack.png"]').click()

    await expect(page.getByRole("heading", { name: "home-server-rack.png" })).toBeVisible()
    await expect(page.getByText("사진을 불러오는 중입니다.")).toHaveCount(0)
    await expect.poll(() => mocks.requestedContentIds).toContain("102")
    await expect(page.getByLabel("클라우드 상세정보").getByAltText("home-server-rack.png")).toBeVisible()
    await expect(page.getByLabel("home-server-rack.png 사진 미리보기")).toHaveAttribute("aria-busy", "false")
    await expect.poll(() => page.evaluate(() => Boolean((window as any).__adminCloudPhotoLoadingTextSeen))).toBe(false)
    await expect(page.getByText("사진을 불러오는 중입니다.")).toHaveCount(0)
  })
})
