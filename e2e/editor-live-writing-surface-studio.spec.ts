import type { Route } from "./helpers/authoringPlaywright"
import { expect, test } from "./helpers/authoringPlaywright"
import { PUBLIC_ADMIN_PROFILE_FIXTURE } from "../tests/fixtures/publicAdminProfileFixture"
import {
  adminMember,
  editorContent,
  fillMarkdown,
  fulfillJson,
  liveMarkdown,
  localDraftStorageKey,
  onePixelPng,
  openEditorDraft,
  readMarkdown,
  redoShortcut,
  restoreSelectedLocalDraft,
  routeAuthenticatedEditor,
  routeEditorPost,
  saveShortcut,
  selectAllShortcut,
  selectMarkdownRange,
  selectMarkdownRangeWithoutAssertion,
  undoShortcut,
  visibleEditorLines,
} from "./helpers/editorLiveWritingSurfaceFixtures"

test.describe("live Markdown writing surface studio and publish", () => {
  test("publish workflow remains available from the unified editor", async ({ page }) => {
    await routeAuthenticatedEditor(page)
    await openEditorDraft(page)
    await page.getByRole("button", { name: /^(발행 설정|발행하기|발행|새 글 작성|수정 반영)$/ }).first().click()

    const dialog = page.getByRole("dialog", { name: /^(발행 설정|새 글 작성|수정 설정)$/ })
    await expect(dialog).toBeVisible()
    await expect(dialog.getByTestId("publish-preview-panel")).toHaveCount(0)
    await expect(dialog.getByRole("tablist", { name: "포스트 카드 미리보기 기기" })).toHaveCount(0)
    const visibility = dialog.getByRole("radiogroup", { name: "노출 범위 선택" })
    await expect(visibility).toBeVisible()
    const privateOption = visibility.getByRole("radio", { name: /비공개/ })
    await privateOption.click()
    await expect(privateOption).toHaveAttribute("aria-checked", "true")
    await expect(dialog.getByRole("button", { name: "닫기" })).toBeVisible()
    await expect(dialog.getByRole("button", { name: /^(발행하기|새 글 작성|변경 반영)$/ })).toBeVisible()
    await expect(page.getByTestId("markdown-editor-live-surface")).toBeVisible()
  })

  test("blocked browser draft storage leaves the manuscript editable and reports failure", async ({ page }) => {
    await routeAuthenticatedEditor(page, "", "Storage failure", false)
    await page.addInitScript(() => {
      const setItem = Storage.prototype.setItem
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith("admin.editor.localDraft.")) {
          throw new DOMException("Storage unavailable", "QuotaExceededError")
        }
        return setItem.call(this, key, value)
      }
    })
    await openEditorDraft(page)
    const manuscript = "원고는 저장소 오류가 나도 편집기에 남아 있어야 합니다."
    await page.locator("#post-title").fill("Storage failure")
    await fillMarkdown(page, manuscript)
    await expect(page.getByText(
      "브라우저 임시저장에 실패했습니다. 현재 원고를 복사하거나 서버에 저장한 뒤 페이지를 닫아주세요.",
      { exact: true }
    )).toBeVisible()
    await expect.poll(() => readMarkdown(page)).toBe(manuscript)
    await expect(editorContent(page)).toBeEditable()
  })

  test("failed candidate deletion preserves selection, stored draft and manuscript", async ({ page }) => {
    await routeAuthenticatedEditor(page, "Stored recovery manuscript")
    await page.goto("/admin/editor/new?source=local-draft")
    const candidates = page.getByLabel("복구할 브라우저 초안")
    await candidates.selectOption(localDraftStorageKey)
    await fillMarkdown(page, "Current unsaved manuscript")
    const original = await page.evaluate((key) => {
      const value = localStorage.getItem(key)
      const removeItem = Storage.prototype.removeItem
      Storage.prototype.removeItem = function (target) {
        if (target === key) throw new DOMException("blocked", "SecurityError")
        return removeItem.call(this, target)
      }
      return value
    }, localDraftStorageKey)
    await page.getByRole("button", { name: "삭제", exact: true }).click()
    await expect(page.getByText("선택한 브라우저 임시글을 삭제하지 못했습니다.", { exact: false })).toBeVisible()
    await expect(candidates).toHaveValue(localDraftStorageKey)
    expect(await page.evaluate((key) => localStorage.getItem(key), localDraftStorageKey)).toBe(original)
    await expect.poll(() => readMarkdown(page)).toBe("Current unsaved manuscript")
  })

  test("candidate list read failure keeps the selected manuscript", async ({ page }) => {
    await routeAuthenticatedEditor(page, "Selected recovery manuscript")
    await openEditorDraft(page)
    await expect.poll(() => readMarkdown(page)).toBe("Selected recovery manuscript")
    await page.evaluate(() => {
      const originalKey = Storage.prototype.key
      Storage.prototype.key = function () {
        throw new DOMException("blocked", "SecurityError")
      }
      window.dispatchEvent(new StorageEvent("storage", { storageArea: localStorage }))
      window.setTimeout(() => { Storage.prototype.key = originalKey }, 0)
    })
    await expect(page.getByText("브라우저 임시글 목록을 읽지 못했습니다")).toBeVisible()
    await expect.poll(() => readMarkdown(page)).toBe("Selected recovery manuscript")
  })

  test("a delayed temporary-post publish preserves a newer visibility selection", async ({ page }) => {
    const postId = 771
    const title = "Publish visibility concurrency"
    await routeAuthenticatedEditor(page, liveMarkdown, "Existing post", false)
    await routeEditorPost(page, postId, liveMarkdown, true)
    await page.route("**/api/revalidate", (route) => fulfillJson(route, { revalidated: true }))
    let pendingWrite: Route | undefined
    await page.route(`**/post/api/v1/posts/${postId}`, async (route) => {
      if (route.request().method() !== "PUT") {
        await route.fallback()
        return
      }
      pendingWrite = route
    })
    await page.goto(`/admin/editor/${postId}`)
    // 임시글은 제목을 빈 입력으로 시작하므로 실제 작성처럼 필수 제목을 입력한다.
    await page.getByPlaceholder("제목을 입력하세요", { exact: true }).fill(title)
    await page.getByRole("button", { name: /^(발행하기|발행 설정)$/, exact: true }).click()
    const dialog = page.getByRole("dialog", { name: "새 글 작성", exact: true })
    await dialog.getByRole("radio", { name: /전체 공개/ }).click()
    await dialog.getByRole("button", { name: "새 글 작성", exact: true }).click()
    await expect.poll(() => pendingWrite?.request().postDataJSON().published).toBe(true)
    expect(pendingWrite?.request().postDataJSON().title).toBe(title)
    await dialog.getByRole("radio", { name: /비공개/ }).click()
    await fulfillJson(pendingWrite!, {
      resultCode: "200-1", msg: "saved",
      data: { id: postId, version: 2, summary: "Existing summary", summarySource: "MANUAL" },
    })
    await expect(dialog).toHaveCount(0)
    await page.getByRole("button", { name: /^(발행하기|발행 설정)$/, exact: true }).click()
    await expect(page.getByRole("dialog", { name: "수정 설정", exact: true })
      .getByRole("radio", { name: /비공개/ })).toHaveAttribute("aria-checked", "true")
  })

  test("a failed public refresh does not report a committed update as a failed save", async ({ page }) => {
    const postId = 771
    let writes = 0
    await routeAuthenticatedEditor(page, liveMarkdown, "Existing post", false)
    await routeEditorPost(page, postId, liveMarkdown)
    await page.route("**/api/revalidate", (route) =>
      route.fulfill({ status: 500, body: "refresh unavailable" }))
    await page.route(`**/post/api/v1/posts/${postId}`, async (route) => {
      if (route.request().method() !== "PUT") {
        await route.fallback()
        return
      }
      writes += 1
      await fulfillJson(route, {
        resultCode: "200-1", msg: "saved",
        data: { id: postId, version: 2, summary: "Saved summary", summarySource: "MANUAL" },
      })
    })
    await page.goto(`/admin/editor/${postId}`)
    await page.getByLabel(/^요약/).fill("Saved summary")
    await page.getByRole("button", { name: /^(발행하기|발행 설정)$/, exact: true }).click()
    const dialog = page.getByRole("dialog", { name: /^(발행 설정|수정 설정)$/ })
    await dialog.getByRole("button", { name: "변경 반영", exact: true }).click()
    await expect(dialog).toHaveCount(0)
    await expect(page.getByText(
      "저장은 완료됐지만 공개 화면 갱신에 실패했습니다. 다시 저장할 필요는 없습니다.",
      { exact: true }
    )).toBeVisible()
    await expect(page.getByLabel(/^요약/)).toHaveValue("Saved summary")
    expect(writes).toBe(1)
  })

  test("an unchanged canonical post exits without an unsaved-changes dialog", async ({ page }) => {
    const postId = 771
    await routeAuthenticatedEditor(page)
    await routeEditorPost(page, postId, liveMarkdown)
    await page.goto(`/admin/editor/${postId}`)

    await page.getByRole("button", { name: "← 글 관리" }).click()
    await expect(page.getByRole("dialog", { name: "저장되지 않은 변경이 있습니다" })).toHaveCount(0)
    await expect(page).toHaveURL(/\/admin\/posts/)
  })

  test("compact layout keeps one usable editor with no orphaned tabs or panels", async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 852 })
    await routeAuthenticatedEditor(page)
    await openEditorDraft(page)

    const surface = page.getByTestId("markdown-editor-live-surface")
    await expect(surface).toBeVisible()
    await expect(editorContent(page)).toHaveAttribute("aria-label", "Markdown 본문")
    await expect(page.getByRole("tab")).toHaveCount(0)
    await expect(page.getByRole("tabpanel")).toHaveCount(0)
    const box = await surface.boundingBox()
    expect(box).not.toBeNull()
    expect(box?.width ?? 999).toBeLessThanOrEqual(393)
    await editorContent(page).focus()
    await editorContent(page).type("한글")
    await expect.poll(() => readMarkdown(page)).toContain("한글")
  })

  test("constrained editor height can scroll the final line into view", async ({ page }) => {
    const lines = Array.from({ length: 80 }, (_, index) => `line ${index + 1}`)
    const markdown = lines.join("\n")
    await routeAuthenticatedEditor(page, markdown)
    await openEditorDraft(page)
    await page.getByTestId("markdown-editor").evaluate((element) => {
      element.style.height = "280px"
    })

    const scroller = page.locator(".cm-scroller")
    await scroller.evaluate((element) => {
      element.scrollTop = element.scrollHeight
    })
    // 가상화된 DOM의 마지막 항목이 아니라 원문의 마지막 줄을 확인한다.
    const finalLine = editorContent(page).getByText(lines[lines.length - 1], { exact: true })
    await expect(finalLine).toBeVisible()
    await expect.poll(async () => {
      const bodyBox = await page.getByTestId("markdown-editor-live-surface").boundingBox()
      const lineBox = await finalLine.boundingBox()
      if (!bodyBox || !lineBox) return false
      return lineBox.y >= bodyBox.y && lineBox.y + lineBox.height <= bodyBox.y + bodyBox.height + 1
    }).toBe(true)
  })

  test("supports floating selection bubble, left-gutter plus slash trigger, and live input rules", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 840 })
    await routeAuthenticatedEditor(page, "Editor writing line")
    await openEditorDraft(page)

    await selectMarkdownRange(page, 0, 6)
    const selectionBubble = page.getByRole("toolbar", { name: "선택 텍스트 빠른 서식" })
    await expect(selectionBubble).toBeVisible()
    await selectionBubble.getByRole("button", { name: "선택 영역 하이라이트" }).click()
    await expect.poll(() => readMarkdown(page)).toBe("==Editor== writing line")

    await selectMarkdownRange(page, 0, 10)
    await expect(selectionBubble).toBeVisible()
    await selectionBubble.getByRole("button", { name: "선택 영역 제목 2" }).click()
    await expect.poll(() => readMarkdown(page)).toBe("## ==Editor== writing line")

    await selectMarkdownRangeWithoutAssertion(page, 3, 3)
    await editorContent(page).press("Backspace")
    await expect.poll(() => readMarkdown(page)).toBe("==Editor== writing line")

    await fillMarkdown(page, "")
    const gutterPlus = page.getByRole("button", { name: "현재 줄에 블록 삽입" })
    await expect(gutterPlus).toBeVisible()
    await gutterPlus.click()
    const slashMenu = page.getByRole("menu", { name: "빠른 삽입 메뉴" })
    await expect(slashMenu).toBeVisible()
    await page.keyboard.type("ul")
    await expect(slashMenu.getByRole("menuitem", { name: /글머리 기호 목록/ })).toBeVisible()
    await page.keyboard.press("Tab")
    await expect(slashMenu).toHaveCount(0)
    await expect.poll(() => readMarkdown(page)).toBe("- ")

    await fillMarkdown(page, "")
    await editorContent(page).focus()
    await page.keyboard.type("[] 할 일 항목")
    await expect.poll(() => readMarkdown(page)).toBe("- [ ] 할 일 항목")

    await selectMarkdownRangeWithoutAssertion(page, 6, 6)
    const gutterHandle = page.getByRole("button", { name: "현재 줄 블록 메뉴" })
    await expect(gutterHandle).toBeVisible()
    await gutterHandle.click()
    const blockActionMenu = page.getByRole("menu", { name: "블록 작업 메뉴" })
    await expect(blockActionMenu).toBeVisible()
    await blockActionMenu.getByRole("menuitem", { name: "일반 문단으로 전환" }).click()
    await expect(blockActionMenu).toHaveCount(0)
    await expect.poll(() => readMarkdown(page)).toBe("할 일 항목")

    await selectMarkdownRangeWithoutAssertion(page, 2, 2)
    await gutterHandle.click()
    await expect(blockActionMenu).toBeVisible()
    await blockActionMenu.getByRole("menuitem", { name: "현재 줄 복제" }).click()
    await expect.poll(() => readMarkdown(page)).toBe("할 일 항목\n할 일 항목")

    const toggleDoc = ":::toggle 토글 제목\n숨겨진 본문\n:::\n\n다음 문단"
    await fillMarkdown(page, toggleDoc)
    const tailOffset = toggleDoc.indexOf("다음 문단") + 2
    await selectMarkdownRangeWithoutAssertion(page, tailOffset, tailOffset)
    const toggleWidget = page.getByTestId("cm-live-toggle-widget")
    await expect(toggleWidget).toBeVisible()
    await expect(toggleWidget).toContainText("토글 제목")
    await expect(toggleWidget).toContainText("숨겨진 본문")

    const tableDoc = [
      "| 이름 | 역할 |",
      "| --- | --- |",
      "| 앨리스 | 관리자 |",
      "",
      "표 밖 문단",
    ].join("\n")
    await fillMarkdown(page, tableDoc)
    const outsideTableOffset = tableDoc.indexOf("표 밖 문단") + 2
    await selectMarkdownRangeWithoutAssertion(page, outsideTableOffset, outsideTableOffset)

    const tableWidget = page.getByTestId("cm-live-table-widget")
    await expect(tableWidget).toBeVisible()
    await expect(tableWidget).toHaveAttribute("data-header-row", "true")
    await expect(tableWidget.getByTestId("cm-live-table-col-handle").first()).toBeVisible()
    await expect(tableWidget.getByTestId("cm-live-table-row-handle").first()).toBeVisible()
    await tableWidget.getByRole("button", { name: "표 제목 행 강조 전환" }).click()
    await expect(tableWidget).not.toHaveAttribute("data-header-row", "true")
    await tableWidget.getByRole("button", { name: "표 제목 행 강조 전환" }).click()
    await expect(tableWidget).toHaveAttribute("data-header-row", "true")
    await tableWidget.getByTestId("cm-live-table-col-handle").first().click()
    await expect(tableWidget.locator("th").first()).toHaveClass(/is-selected-col/)
    await tableWidget.getByRole("button", { name: "표 제목 열 강조 전환" }).click()
    await expect(tableWidget).toHaveAttribute("data-header-col", "true")
    await tableWidget.getByRole("button", { name: "표 페이지 너비 맞춤 전환" }).click()
    await expect(tableWidget).toHaveAttribute("data-full-width", "true")

    await tableWidget.locator("td").first().click()

    const cellInput = tableWidget.getByTestId("cm-live-table-cell-input")
    await expect(cellInput).toBeVisible()
    await expect(cellInput).toHaveValue("앨리스")
    await cellInput.fill("밥")
    await cellInput.press("ArrowRight")

    await expect(tableWidget).toBeVisible()
    await expect(tableWidget).toHaveAttribute("data-header-col", "true")
    await expect(tableWidget).toHaveAttribute("data-full-width", "true")
    await expect(cellInput).toBeVisible()
    await expect(cellInput).toHaveValue("관리자")
    const pasteDefaultPrevented = await cellInput.evaluate((input) => {
      const clipboardData = new DataTransfer()
      clipboardData.setData("text/html", "<strong>가로채기 금지</strong>")
      clipboardData.setData("text/plain", "가로채기 금지")
      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData,
      })
      input.dispatchEvent(pasteEvent)
      return pasteEvent.defaultPrevented
    })
    expect(pasteDefaultPrevented).toBe(false)
    await cellInput.fill("작성자")
    await cellInput.press("Shift+Enter")
    await expect(cellInput).toHaveValue("작성자<br>")
    await cellInput.press("Escape")

    await expect(tableWidget).toBeVisible()
    await expect(
      tableWidget.locator('td[data-cell-row="1"][data-cell-col="1"]')
    ).toHaveClass(/is-active-cell/)
    await expect(
      tableWidget.locator('td[data-cell-row="1"][data-cell-col="1"] br')
    ).toHaveCount(1)

    const imeProxy = tableWidget.getByTestId("cm-live-table-ime-proxy")
    await expect(imeProxy).toBeFocused()
    await imeProxy.evaluate((proxyEl) => {
      const proxy = proxyEl as HTMLTextAreaElement
      proxy.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "ㅎ" }))
      proxy.value = "한"
      proxy.dispatchEvent(new CompositionEvent("compositionupdate", { bubbles: true, data: "한" }))
      proxy.dispatchEvent(
        new InputEvent("input", { bubbles: true, data: "한", isComposing: true })
      )
      proxy.value = "한글"
      proxy.dispatchEvent(
        new CompositionEvent("compositionupdate", { bubbles: true, data: "한글" })
      )
      proxy.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "한글" }))
    })
    await expect(cellInput).toBeVisible()
    await expect(cellInput).toHaveValue("작성자<br>한글")
    await cellInput.press("Escape")

    await tableWidget.getByTestId("cm-live-table-add-row").click()
    await expect(tableWidget.locator("tbody tr")).toHaveCount(2)

    await tableWidget.getByTestId("cm-live-table-add-col").click()
    await expect(tableWidget.locator("thead th")).toHaveCount(3)

    await tableWidget.getByTestId("cm-live-table-add-corner").click()
    await expect(tableWidget.locator("tbody tr")).toHaveCount(3)
    await expect(tableWidget.locator("thead th")).toHaveCount(4)
    await page.keyboard.press("Escape")

    await expect.poll(() => readMarkdown(page)).toContain("| 이름 | 역할 |  |  |")
    await expect.poll(() => readMarkdown(page)).toContain("| 밥 | 작성자<br>한글 |  |  |")
  })

  test("supports editorial studio affordances, toolbar arrow navigation, bubble link editing, and dynamic reading preview", async ({ page }) => {
    const initialBody = [
      "# Reading Section",
      "",
      "TargetWord and [[Architecture|아키텍처 문서]].",
      "",
      "```mermaid",
      "flowchart TD",
      '  A["Line 1<br/>Line 2"] --> B["SafeNode"]',
      "```",
    ].join("\n")
    await routeAuthenticatedEditor(page, initialBody, "Editorial Title")
    await openEditorDraft(page)

    await expect(page.getByRole("button", { name: "문서 목차 토글" })).toHaveAttribute("aria-pressed", "false")
    await expect(page.getByRole("button", { name: "메타 패널 토글" })).toHaveAttribute("aria-pressed", "false")
    await expect(page.getByTestId("editor-inline-excerpt")).toBeVisible()
    await expect(page.getByTestId("editor-feature-image-add")).toBeVisible()

    await page.getByRole("button", { name: "문서 목차 토글" }).click()
    await page.getByRole("button", { name: "메타 패널 토글" }).click()
    await expect(page.getByRole("button", { name: "문서 목차 토글" })).toHaveAttribute("aria-pressed", "true")
    await expect(page.getByTestId("editor-outline-summary")).toContainText("헤딩 2개")
    await expect(page.getByLabel("발행 설정")).toBeVisible()

    const headingTrigger = page.getByRole("button", { name: "제목 메뉴" })
    await headingTrigger.focus()
    await headingTrigger.press("ArrowRight")
    await expect(page.getByRole("button", { name: "목록 메뉴" })).toBeFocused()
    await page.getByRole("button", { name: "목록 메뉴" }).press("ArrowLeft")
    await expect(headingTrigger).toBeFocused()

    const targetStart = initialBody.indexOf("TargetWord")
    await selectMarkdownRange(page, targetStart, targetStart + "TargetWord".length)
    const bubble = page.getByTestId("markdown-selection-bubble")
    await expect(bubble).toBeVisible()
    await bubble.getByRole("button", { name: "선택 영역 링크" }).click()

    const linkPopover = page.getByTestId("markdown-bubble-link-popover")
    await expect(linkPopover).toBeVisible()
    const urlInput = linkPopover.getByRole("textbox", { name: "링크 URL" })
    await urlInput.fill("javascript:alert(1)")
    await linkPopover.getByRole("button", { name: "적용" }).click()
    await expect(linkPopover.getByRole("alert")).toBeVisible()

    await urlInput.fill("example.com/guide")
    await linkPopover.getByRole("button", { name: "적용" }).click()
    await expect(linkPopover).toHaveCount(0)
    await expect.poll(() => readMarkdown(page)).not.toContain("javascript:")
    await expect.poll(() => readMarkdown(page)).toContain("[TargetWord](https://example.com/guide)")

    const linkedSnippet = "[TargetWord](https://example.com/guide)"
    const linkedBody = await readMarkdown(page)
    const linkedStart = linkedBody.indexOf(linkedSnippet)
    await selectMarkdownRange(page, linkedStart, linkedStart + linkedSnippet.length)
    await expect(bubble).toBeVisible()
    await bubble.getByRole("button", { name: "선택 영역 링크" }).click()
    await expect(linkPopover).toBeVisible()
    await linkPopover.getByRole("button", { name: "링크 제거" }).click()
    await expect.poll(() => readMarkdown(page)).not.toContain("[TargetWord](https://example.com/guide)")
    await expect.poll(() => readMarkdown(page)).toContain("TargetWord")

    const readingButton = page.getByRole("button", { name: "읽기 뷰" })
    await readingButton.click()
    await expect(readingButton).toHaveAttribute("aria-pressed", "true")
    const readingSurface = page.getByTestId("markdown-editor-reading-surface")
    await expect(readingSurface).toBeVisible()
    await expect(readingSurface).toContainText("Reading Section")
    await expect(readingSurface.locator(".aq-wikilink")).toContainText("아키텍처 문서")
    await expect(readingSurface.locator("svg foreignObject .nodeLabel").first()).toBeVisible()
    await expect(readingSurface.locator("svg foreignObject br")).toHaveCount(1)
  })

  test("clipboard image paste and cover thumbnail upload include X-Aquila-CSRF header", async ({ page }) => {
    await routeAuthenticatedEditor(page, "clipboard paste target")
    const observedHeaders: Array<string | undefined> = []
    await page.route("**/post/api/v1/posts/images", async (route) => {
      observedHeaders.push(route.request().headers()["x-aquila-csrf"])
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: {
          key: `posts/upload-${observedHeaders.length}.png`,
          url: `http://127.0.0.1:3000/post/api/v1/images/posts/upload-${observedHeaders.length}.png`,
        },
      })
    })

    await openEditorDraft(page)
    await editorContent(page).click()
    await editorContent(page).evaluate((element, pngBytes) => {
      const transfer = new DataTransfer()
      const file = new File([new Uint8Array(pngBytes)], "pasted.png", { type: "image/png" })
      transfer.items.add(file)
      element.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      }))
    }, Array.from(onePixelPng))

    await expect.poll(() => readMarkdown(page)).toContain(
      "![pasted.png](http://127.0.0.1:3000/post/api/v1/images/posts/upload-1.png"
    )

    await page.locator('[data-focus-mode] > input[type="file"][accept="image/*"]').setInputFiles({
      name: "cover.png",
      mimeType: "image/png",
      buffer: onePixelPng,
    })

    await expect.poll(() => observedHeaders.length).toBe(2)
    expect(observedHeaders).toEqual(["1", "1"])
  })

  test("wikilink autocomplete loads full catalog (>30 posts) and reading preview resolves internalLinkTargets", async ({ page }) => {
    const catalogItems = Array.from({ length: 35 }, (_, idx) => ({
      id: idx + 1,
      title: idx === 34 ? "Archive Deep Dive" : `Catalog Note ${idx + 1}`,
      createdAt: "2026-11-01T00:00:00Z",
    }))
    await page.route("**/post/api/v1/posts/wikilink-catalog", async (route) => {
      await fulfillJson(route, { items: catalogItems })
    })
    await routeAuthenticatedEditor(page, "Intro paragraph\n\n")
    await openEditorDraft(page)

    const editor = editorContent(page)
    await editor.click()
    await page.keyboard.press("End")
    await page.keyboard.type("[[Archive")

    const completionOption = page.locator(".cm-tooltip-autocomplete [role='option']", { hasText: "Archive Deep Dive" })
    await expect(completionOption).toBeVisible()
    await completionOption.click()

    await expect.poll(() => readMarkdown(page)).toContain("[[Archive Deep Dive]]")

    await page.getByRole("button", { name: "읽기 뷰" }).click()
    const readingSurface = page.getByTestId("markdown-editor-reading-surface")
    await expect(readingSurface).toBeVisible()
    const resolvedLink = readingSurface.locator('.aq-wikilink[data-wikilink-resolved="true"][href="/posts/35"]')
    await expect(resolvedLink).toBeVisible()
    await expect(resolvedLink).toHaveText("Archive Deep Dive")
  })
})


