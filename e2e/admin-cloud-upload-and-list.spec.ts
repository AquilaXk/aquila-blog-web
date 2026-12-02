import { expect, test } from "@playwright/test"
import {
  CLOUD_FILES,
  type CloudFileFixture,
  expectPdfPreviewFitsDetailPanel,
  minimalPdf,
  setupAdminCloudMocks,
  switchToCloudListView,
} from "./helpers/adminCloudFixtures"

test.describe("관리자 클라우드 업로드 및 목록", () => {
  test("개별 삭제 없이 선택 삭제 모달은 확인 전 API 호출을 막고 툴바 레이아웃을 유지한다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    const longFileRow = page.getByRole("row", { name: /NCS기반 채용 직무설명자료.*게시\.pdf/ })
    await expect(longFileRow).toBeVisible()
    await expect(longFileRow.getByRole("button", { name: /삭제/ })).toHaveCount(0)
    await longFileRow.getByRole("checkbox", { name: /NCS기반 채용 직무설명자료.*게시\.pdf 선택/ }).check()
    await page.getByRole("button", { name: "선택 삭제" }).click()

    const dialog = page.getByRole("dialog", { name: "파일 삭제" })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByText(/NCS기반 채용 직무설명자료.*게시\.pdf/)).toBeVisible()
    await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(dialog.getByRole("button", { name: "삭제" })).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(dialog.getByRole("button", { name: "취소" })).toBeFocused()
    expect(mocks.deletedIds).toEqual([])

    const uploadButton = page.locator('button[aria-label="파일 업로드"]').first()
    await expect(uploadButton).toHaveCSS("white-space", "nowrap")
    const uploadButtonBox = await uploadButton.boundingBox()
    expect(uploadButtonBox).not.toBeNull()
    expect(uploadButtonBox!.height).toBeLessThanOrEqual(38)

    await dialog.getByRole("button", { name: "취소" }).click()
    await expect(dialog).toHaveCount(0)
    expect(mocks.deletedIds).toEqual([])

    await page.getByRole("button", { name: "선택 삭제" }).click()
    await expect(page.getByRole("dialog", { name: "파일 삭제" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog", { name: "파일 삭제" })).toHaveCount(0)
    expect(mocks.deletedIds).toEqual([])

    await page.getByRole("button", { name: "선택 삭제" }).click()
    await page.getByRole("dialog", { name: "파일 삭제" }).getByRole("button", { name: "삭제" }).click()
    await expect.poll(() => mocks.deletedIds).toContain("104")
    await expect(page.getByRole("status").filter({ hasText: /삭제 완료/ })).toBeVisible()
    await expect(page.getByRole("row", { name: /NCS기반 채용 직무설명자료.*게시\.pdf/ })).toHaveCount(0)
  })

  test("긴 파일명과 업로드 완료 상태는 목록과 하단 업로드 패널에서 겹치지 않는다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    const longFileRow = page.getByRole("row", { name: /NCS기반 채용 직무설명자료.*게시\.pdf/ })
    await expect(longFileRow).toBeVisible()
    const longFileName = longFileRow.locator('button[title$="게시.pdf"]')
    await expect(longFileName).toHaveAttribute("title", /게시\.pdf$/)
    await expect(longFileRow.getByLabel("문서")).toHaveText("PDF")
    await expect(longFileRow.getByRole("button", { name: /미리보기/ })).toHaveCount(0)

    await longFileName.click()
    await expect(page.getByRole("heading", { name: /NCS기반 채용 직무설명자료.*게시\.pdf/ })).toBeVisible()
    await expectPdfPreviewFitsDetailPanel(page, /NCS기반 채용 직무설명자료.*PDF 미리보기/)

    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "★2026년 제3회 식약처 공무원(일반직) 경력경쟁채용시험 공고문_게시_긴파일명_상태겹침방지.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 long upload"),
    })
    await expect.poll(() => mocks.uploadedClientFilenames).toContain(
      "★2026년 제3회 식약처 공무원(일반직) 경력경쟁채용시험 공고문_게시_긴파일명_상태겹침방지.pdf"
    )

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(uploadPanel.getByText(/상태겹침방지\.pdf/)).toBeVisible()
    const donePill = uploadPanel.getByText("완료", { exact: true })
    await expect(donePill).toBeVisible()
    await expect(page.getByText(/상태겹침방지\.pdf 업로드 완료/)).toHaveCount(0)
    const queueItemBox = await uploadPanel.getByText(/상태겹침방지\.pdf/).boundingBox()
    const donePillBox = await donePill.boundingBox()
    expect(queueItemBox).not.toBeNull()
    expect(donePillBox).not.toBeNull()
    expect(queueItemBox!.x + queueItemBox!.width).toBeLessThanOrEqual(donePillBox!.x + 2)
  })

  test("선택된 긴 PDF 행은 이름 셀 안의 종류 배지와 파일명 포커스가 명확하다", async ({ page }) => {
    await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    const selectedRow = page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })
    await expect(selectedRow).toBeVisible()
    await selectedRow.locator('button[title="운영 점검 리포트.pdf"]').click()
    const nameCell = selectedRow.locator("td").nth(1)
    const typeBadge = selectedRow.getByLabel("문서")
    await expect(typeBadge).toHaveText("PDF")
    await expect(nameCell.getByLabel("문서")).toBeVisible()

    const badgeBox = await typeBadge.boundingBox()
    const thumbnailBox = await selectedRow.locator('[data-kind="DOCUMENT"]').first().boundingBox()
    const selectedRowBox = await selectedRow.boundingBox()
    const selectedAccentCell = selectedRow.locator("td").first()
    expect(badgeBox).not.toBeNull()
    expect(thumbnailBox).not.toBeNull()
    expect(selectedRowBox).not.toBeNull()
    expect(badgeBox!.width).toBeGreaterThan(24)
    expect(badgeBox!.height).toBeGreaterThan(15)
    expect(thumbnailBox!.width).toBeGreaterThan(40)
    expect(thumbnailBox!.x).toBeGreaterThan(selectedRowBox!.x)
    await expect(selectedAccentCell).toHaveCSS("border-left-color", "rgb(24, 24, 27)")

    const nameButton = selectedRow.locator('button[title="운영 점검 리포트.pdf"]')
    await selectedRow.getByRole("checkbox", { name: "운영 점검 리포트.pdf 선택" }).focus()
    await page.keyboard.press("Tab")
    await expect(nameButton).toBeFocused()
    await expect(nameButton).toHaveCSS("outline-style", "solid")

    await expect(selectedRow.getByRole("button", { name: /미리보기/ })).toHaveCount(0)
    await expect(selectedRow.getByRole("button", { name: "운영 점검 리포트.pdf 삭제" })).toHaveCount(0)
  })

  test("파일이 많은 목록은 상세정보를 드로어로 열어 목록 폭을 유지한다", async ({ page }) => {
    await page.setViewportSize({ width: 1120, height: 800 })
    const manyFiles = Array.from({ length: 9 }, (_, index): CloudFileFixture => ({
      id: 300 + index,
      ownerMemberId: 1,
      originalFilename: `density-${index + 1}.png`,
      contentType: "image/png",
      byteSize: 32_768 + index,
      mediaKind: "PHOTO",
      folderPath: "/photos",
      createdAt: "2026-06-12T10:00:00Z",
      modifiedAt: "2026-06-12T10:00:00Z",
    }))
    await setupAdminCloudMocks(page, { initialFiles: manyFiles })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    const tableBoxBefore = await page.getByRole("table").boundingBox()
    await expect(page.getByLabel("클라우드 상세정보")).toHaveCount(0)
    await page.locator('button[title="density-1.png"]').click()

    const detailPanel = page.getByLabel("클라우드 상세정보")
    await expect(detailPanel).toBeVisible()
    await expect(detailPanel).toHaveCSS("position", "fixed")
    const tableBoxAfter = await page.getByRole("table").boundingBox()
    expect(tableBoxBefore).not.toBeNull()
    expect(tableBoxAfter).not.toBeNull()
    expect(Math.abs(tableBoxAfter!.width - tableBoxBefore!.width)).toBeLessThanOrEqual(2)
  })

  test("작은 화면 첫 진입은 상세정보 드로어로 파일 목록을 가리지 않는다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES.slice(0, 2) })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    const firstRow = page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })
    await expect(firstRow).toBeVisible()
    await expect(firstRow).not.toHaveAttribute("data-selected", "true")
    await expect(page.getByLabel("클라우드 상세정보")).toHaveCount(0)
    await page.locator('button[title="운영 점검 리포트.pdf"]').click()
    await expect(page.getByLabel("클라우드 상세정보")).toHaveCSS("position", "fixed")
  })

  test("작은 화면 빈 목록의 첫 업로드는 열린 상세정보를 유지한다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await setupAdminCloudMocks(page, { initialFiles: [] })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "모바일 첫 업로드.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 first mobile upload"),
    })

    await expect(page.getByRole("row", { name: /모바일 첫 업로드\.pdf/ })).toBeVisible()
    await expect(page.getByLabel("클라우드 상세정보")).toHaveCSS("position", "fixed")
    await expect(page.getByLabel("클라우드 상세정보").getByText("모바일 첫 업로드.pdf")).toBeVisible()
  })

  test("관리자 클라우드 진입만으로 알림 snapshot 백그라운드 요청을 시작하지 않는다", async ({ page }) => {
    let snapshotRequestCount = 0
    await page.addInitScript(() => {
      window.requestIdleCallback = (callback) => {
        window.setTimeout(() => callback({ didTimeout: false, timeRemaining: () => 50 }), 0)
        return 1
      }
      window.cancelIdleCallback = () => {}
    })
    await setupAdminCloudMocks(page, { initialFiles: CLOUD_FILES })
    await page.route("**/member/api/v1/notifications/snapshot", async (route) => {
      snapshotRequestCount += 1
      await route.fulfill({
        status: 502,
        contentType: "application/json",
        body: JSON.stringify({ resultCode: "502-1", msg: "bad gateway" }),
      })
    })

    await page.goto("/admin/cloud")
    await expect(page.getByRole("heading", { name: "클라우드", level: 1 })).toBeVisible()
    await page.waitForTimeout(250)

    expect(snapshotRequestCount).toBe(0)
  })

  test("선택 삭제 일부 실패 시 성공 항목만 목록에서 제거하고 실패 알림을 유지한다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page, { failDeleteIds: ["102"] })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    await page.getByRole("checkbox", { name: "운영 점검 리포트.pdf 선택" }).check()
    await page.getByRole("checkbox", { name: "home-server-rack.png 선택" }).check()
    await page.getByRole("button", { name: "선택 삭제" }).click()
    await expect(page.getByRole("dialog", { name: "파일 삭제" })).toBeVisible()
    expect(mocks.deletedIds).toEqual([])
    await page.getByRole("dialog", { name: "파일 삭제" }).getByRole("button", { name: "삭제" }).click()

    await expect.poll(() => mocks.deletedIds).toContain("101")
    await expect(page.getByRole("status").filter({ hasText: "1개 삭제 완료, 1개 실패" })).toBeVisible()
    await expect(page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })).toHaveCount(0)
    await expect(page.getByRole("row", { name: /home-server-rack\.png/ })).toBeVisible()
    await expect(page.getByRole("checkbox", { name: "home-server-rack.png 선택" })).toBeChecked()
  })

  test("빈 클라우드에서 업로드 중인 파일은 목록 작업공간 안에서 상태를 보여준다", async ({ page }) => {
    await setupAdminCloudMocks(page, { initialFiles: [] })

    await page.goto("/admin/cloud")

    await expect(page.getByText("표시할 파일이 없습니다.")).toBeVisible()

    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "취소할 영상.mp4",
      mimeType: "video/mp4",
      buffer: Buffer.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]),
    })

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(uploadPanel).toHaveCSS("position", "fixed")
    await expect(uploadPanel.getByRole("heading", { name: /항목 .* 업로드/ })).toBeVisible()
    await expect(uploadPanel.getByText("취소할 영상.mp4")).toBeVisible()
    await expect(page.getByText("표시할 파일이 없습니다.")).toHaveCount(0)
    await expect(page.getByText("업로드 중인 파일이 있습니다.")).toBeVisible()

    await uploadPanel.getByRole("button", { name: "취소할 영상.mp4 업로드 취소" }).click()
    await expect(uploadPanel.getByText("취소됨")).toBeVisible()
  })

  test("클라우드 목록 조회 실패는 로딩 대신 오류와 다시 시도 액션을 보여준다", async ({ page }) => {
    await setupAdminCloudMocks(page, { failList: true })

    await page.goto("/admin/cloud")

    await expect(page.getByText("파일을 불러오는 중입니다.")).toHaveCount(0)
    await expect(page.getByText("파일 목록을 불러오지 못했습니다.")).toBeVisible()
    await expect(page.getByRole("button", { name: "파일 목록 다시 시도" })).toBeVisible()
  })

  test("클라우드 업로드 실패는 실패 사유와 재시도 버튼을 같은 항목에 남긴다", async ({ page }) => {
    await setupAdminCloudMocks(page, {
      failUploadNames: ["실패할 운영 문서.pdf"],
      initialFiles: [],
    })

    await page.goto("/admin/cloud")

    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "실패할 운영 문서.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 failed upload"),
    })

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(uploadPanel.getByText("실패할 운영 문서.pdf")).toBeVisible()
    await expect(uploadPanel.getByRole("heading", { name: "항목 1개 업로드 실패/취소" })).toBeVisible()
    await expect(uploadPanel.getByText(/외장 스토리지 저장에 실패했습니다/)).toBeVisible()
    await expect(uploadPanel.getByRole("button", { name: "실패할 운영 문서.pdf 업로드 다시 시도" })).toBeVisible()
  })

  test("클라우드 업로드 413 실패는 파일 용량 안내를 표시한다", async ({ page }) => {
    await setupAdminCloudMocks(page, {
      failUploadNames: ["대용량 포트폴리오.pdf"],
      failUploadStatusByName: {
        "대용량 포트폴리오.pdf": 413,
      },
      initialFiles: [],
    })

    await page.goto("/admin/cloud")

    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "대용량 포트폴리오.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 oversized upload"),
    })

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(uploadPanel.getByRole("heading", { name: "항목 1개 업로드 실패/취소" })).toBeVisible()
    await expect(uploadPanel.getByText(/파일 용량이 너무 큽니다/)).toBeVisible()
  })

  test("업로드 재시도 성공 시 이전 실패 알림은 작업 영역에 남지 않는다", async ({ page }) => {
    await setupAdminCloudMocks(page, {
      failUploadOnceNames: ["재시도 성공 문서.pdf"],
      initialFiles: [],
    })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)

    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "재시도 성공 문서.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 retry upload"),
    })

    const uploadPanel = page.getByLabel("업로드 중인 파일")
    await expect(page.getByText(/재시도 성공 문서\.pdf 업로드 실패/)).toBeVisible()
    await uploadPanel.getByRole("button", { name: "재시도 성공 문서.pdf 업로드 다시 시도" }).click()

    await expect(uploadPanel.getByText("완료", { exact: true })).toBeVisible()
    await expect(page.getByText(/재시도 성공 문서\.pdf 업로드 실패/)).toHaveCount(0)
    await expect(page.getByText("재시도 성공 문서.pdf 업로드 완료")).toHaveCount(0)
    await expect(page.getByRole("row", { name: /재시도 성공 문서\.pdf/ })).toBeVisible()
  })

  test("PDF 파일명은 업로드 직후 클라이언트 원본명으로 보이고 렌더링 지연 문구를 노출하지 않는다", async ({ page }) => {
    const sourceName = "★2026년 제3회 식약처 공무원(일반직) 경력경쟁채용시험 공고문_게시.pdf"
    const damagedServerName = "_2026__ __3__ ___________________.pdf"
    await setupAdminCloudMocks(page, {
      initialFiles: [],
      uploadResponseFilenames: {
        [sourceName]: damagedServerName,
      },
    })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: sourceName,
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 filename fallback"),
    })

    await expect(page.getByLabel("업로드 중인 파일").getByText(sourceName)).toBeVisible()
    const escapedSourceName = sourceName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    await expect(page.getByRole("row", { name: new RegExp(escapedSourceName) })).toBeVisible()
    await expect(page.getByRole("row", { name: /___________________\.pdf/ })).toHaveCount(0)
    await expect(page.getByRole("heading", { name: sourceName })).toBeVisible()
    await expect(page.getByLabel("클라우드 상세정보").getByText(sourceName)).toBeVisible()
    await expect(page.getByText(/렌더링 중|렌더링 대기|렌더링 준비|미리보기 준비|미리보기 대기/)).toHaveCount(0)
  })

  test("서버가 정상 정규화한 업로드 파일명은 클라이언트 원본명으로 덮어쓰지 않는다", async ({ page }) => {
    const clientName = "서버 정규화    문서.pdf"
    const serverName = "서버 정규화 문서.pdf"
    await setupAdminCloudMocks(page, {
      initialFiles: [],
      uploadResponseFilenames: {
        [clientName]: serverName,
      },
    })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: clientName,
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 normalized filename"),
    })

    await expect(page.getByRole("row", { name: new RegExp(serverName) })).toBeVisible()
    await expect(page.getByRole("row", { name: /서버 정규화 {4}문서\.pdf/ })).toHaveCount(0)
    await expect(page.getByLabel("클라우드 상세정보").getByText(serverName)).toBeVisible()
  })

  test("손상된 서버 응답의 클라이언트 파일명 fallback은 보이지 않는 제어문자를 제거한다", async ({ page }) => {
    const clientName = "보고서\u202Ecod.exe.pdf"
    const displayName = "보고서cod.exe.pdf"
    await setupAdminCloudMocks(page, {
      initialFiles: [],
      uploadResponseFilenames: {
        [clientName]: "______.pdf",
      },
    })

    await page.goto("/admin/cloud")
    await switchToCloudListView(page)
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: clientName,
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 sanitized fallback filename"),
    })

    await expect(page.getByRole("row", { name: new RegExp(displayName) })).toBeVisible()
    await expect(page.getByRole("row", { name: /보고서.*cod\.exe\.pdf/ })).toHaveCount(1)
    await expect(page.getByLabel("클라우드 상세정보").getByText(displayName)).toBeVisible()
  })

  test("파일 정렬, 검색어 지우기, 상세 패널 다운로드·링크 복사·정보 수정이 동작한다", async ({ page }) => {
    const mocks = await setupAdminCloudMocks(page, { invalidPdfIds: ["104"] })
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
    await switchToCloudListView(page)

    const sortSelect = page.getByLabel("파일 정렬")
    await expect(sortSelect).toBeVisible()
    await sortSelect.selectOption("SIZE")
    const rowsBySize = page.locator("tbody tr")
    await expect(rowsBySize.first()).toContainText("deploy-walkthrough.mp4")

    const folderNav = page.getByLabel("폴더 경로 탐색").last()
    await expect(folderNav).toBeVisible()
    await folderNav.getByRole("button", { name: "ops", exact: true }).click()
    await expect.poll(() => mocks.requestedFolderPaths).toContain("ops")
    await expect(page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })).toBeVisible()
    await expect(page.getByLabel("클라우드 파일 검색")).toHaveValue("")
    await page.getByRole("button", { name: "루트", exact: true }).click()

    await page.getByRole("button", { name: /새 폴더/ }).click()
    const newFolderDialog = page.getByRole("dialog", { name: "새 폴더 만들기" })
    await expect(newFolderDialog).toBeVisible()
    await newFolderDialog.getByLabel("폴더 경로").fill("2026 세미나")
    await newFolderDialog.getByRole("button", { name: "폴더 만들기" }).click()
    await expect(newFolderDialog).toHaveCount(0)

    const searchInput = page.getByLabel("클라우드 파일 검색")
    await searchInput.fill("seminar")
    await expect(page.getByRole("button", { name: "검색어 지우기" })).toBeVisible()
    await page.getByLabel("클라우드 파일 업로드").setInputFiles({
      name: "seminar-발표.pdf",
      mimeType: "application/pdf",
      buffer: minimalPdf,
    })
    await expect.poll(() => mocks.uploadedFolderPaths).toContain("2026 세미나")
    await expect(page.getByRole("row", { name: /seminar-발표\.pdf/ })).toBeVisible()
    await page.getByRole("button", { name: "검색어 지우기" }).click()
    await expect(searchInput).toHaveValue("")
    await page.getByRole("button", { name: "루트", exact: true }).click()
    await expect(page.getByRole("row", { name: /운영 점검 리포트\.pdf/ })).toBeVisible()

    await page.locator('button[title="운영 점검 리포트.pdf"]').click()
    const detailPanel = page.getByLabel("클라우드 상세정보")
    await expect(detailPanel).toBeVisible()
    await expect(detailPanel.getByText("미리보기 완료")).toBeVisible()
    await expect(detailPanel.getByText("1 / 2쪽")).toBeVisible()
    await detailPanel.getByRole("button", { name: "다음 페이지" }).click()
    await expect(detailPanel.getByText("2 / 2쪽")).toBeVisible()
    await detailPanel.getByRole("button", { name: "이전 페이지" }).click()
    await expect(detailPanel.getByText("1 / 2쪽")).toBeVisible()

    const downloadLink = detailPanel.getByRole("link", { name: "다운로드" })
    await expect(downloadLink).toHaveAttribute(
      "href",
      /\/system\/api\/v1\/adm\/cloud\/files\/101\/content\?download=true$/
    )

    await detailPanel.getByRole("button", { name: "관리자 전용 링크 복사" }).click()
    await expect(page.getByText("관리자 전용 링크를 복사했습니다.")).toBeVisible()
    const copiedLink = await page.evaluate(() => (window as unknown as { __adminCloudCopiedText?: string }).__adminCloudCopiedText)
    expect(copiedLink).toContain("/system/api/v1/adm/cloud/files/101/content")

    await detailPanel.getByRole("button", { name: "파일 삭제" }).click()
    const deleteDialog = page.getByRole("dialog", { name: "파일 삭제" })
    await expect(deleteDialog).toBeVisible()
    await deleteDialog.getByRole("button", { name: "취소" }).click()
    await expect(deleteDialog).toHaveCount(0)

    await detailPanel.getByLabel("파일 이름 수정").fill("연간 운영 점검 리포트.pdf")
    await detailPanel.getByLabel("폴더 경로 수정").fill("ops/2026")
    await detailPanel.getByRole("button", { name: "저장" }).click()

    await expect(page.getByText("파일 정보를 수정했습니다.")).toBeVisible()
    await expect(detailPanel.getByRole("heading", { name: "연간 운영 점검 리포트.pdf" })).toBeVisible()
    await expect(detailPanel.getByLabel("폴더 경로 수정")).toHaveValue("ops/2026")
    await expect(page.getByRole("row", { name: /연간 운영 점검 리포트\.pdf/ })).toBeVisible()

    await page.locator('button[title$="게시.pdf"]').click()
    await expect(detailPanel.getByText("미리보기를 불러오지 못했습니다")).toBeVisible()
    await expect(detailPanel.getByLabel("폴더 경로 수정")).toHaveValue("")
  })
})
