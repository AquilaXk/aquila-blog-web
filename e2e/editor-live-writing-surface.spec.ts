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

test.describe("live Markdown writing surface", () => {
  test("renders asynchronously loaded Markdown without a selection change", async ({ page }) => {
    const manuscript = [
      "Intro",
      "",
      "## Loaded heading",
      "",
      "Text with **loaded emphasis**.",
      "",
      "---",
      "",
      ...Array.from({ length: 100 }, (_, index) => `Paragraph ${index} with **formatted text**.\n`),
    ].join("\n")
    await routeAuthenticatedEditor(page, manuscript, "Loaded document", false)
    await routeEditorPost(page, 770, manuscript)
    await page.goto("/admin/editor/770")

    // 선택 변경으로 우연히 표시가 갱신되지 않도록 원문 읽기 helper를 호출하지 않는다.
    const editor = editorContent(page)
    await expect(editor.locator(".cm-live-heading-2")).toHaveText("Loaded heading")
    await expect(editor.locator(".cm-live-strong").first()).toHaveText("loaded emphasis")
    await expect(editor.locator(".cm-live-horizontal-rule")).toHaveCount(1)
    await expect(editor).not.toBeFocused()
  })

  test("new and existing editors mount one accessible document surface", async ({ page }) => {
    await routeAuthenticatedEditor(page)
    await openEditorDraft(page)

    await expect(page.getByTestId("markdown-editor-live-surface")).toBeVisible()
    await expect(editorContent(page)).toHaveAttribute("contenteditable", "true")
    await expect(page.getByRole("textbox", { name: "Markdown 본문" })).toHaveCount(1)
    await expect(page.getByRole("tab", { name: /^(Write|Preview|Split)$/ })).toHaveCount(0)
    await expect(page.getByTestId("markdown-editor-preview-pane")).toHaveCount(0)
    await expect(page.getByTestId("markdown-editor-write-pane")).toHaveCount(0)
    await expect(page.locator(".cm-live-task-checkbox")).toHaveCount(2)
    await expect(page.locator(".cm-live-quote-marker")).toHaveCount(1)
    await expect(
      editorContent(page).locator(".cm-line", { hasText: "const value = 1" }).locator(".cm-live-fenced-code")
    ).toHaveCount(1)
    expect(await readMarkdown(page)).toBe(liveMarkdown)

    await routeEditorPost(page, 770, liveMarkdown)
    await page.goto("/admin/editor/770")
    await expect(page.locator("#post-title")).toHaveValue("Existing post")
    await expect(page.getByTestId("markdown-editor-live-surface")).toBeVisible()
    expect(await readMarkdown(page)).toBe(liveMarkdown)
  })

  test("preserves an intentional clear immediately after loading an existing post", async ({ page }) => {
    await routeAuthenticatedEditor(page, liveMarkdown, "Existing post", false)
    await routeEditorPost(page, 770, liveMarkdown)
    await page.goto("/admin/editor/770")
    await expect(page.locator("#post-title")).toHaveValue("Existing post")
    await expect.poll(() => readMarkdown(page)).toBe(liveMarkdown)
    await editorContent(page).fill("")
    await expect.poll(() => readMarkdown(page)).toBe("")
    await editorContent(page).fill("New manuscript")
    await expect.poll(() => readMarkdown(page)).toBe("New manuscript")
  })

  test("keeps the live canvas readable and inspector controls separated in light-only editor mode", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" })
    await routeAuthenticatedEditor(page)
    await openEditorDraft(page)

    const liveEditor = page.locator(".cm-editor")
    const canvasColors = await liveEditor.evaluate((element) => {
      const parseColor = (value: string) => value.match(/\d+/g)?.map(Number) ?? []
      const luminance = (color: number[]) => {
        const [red, green, blue] = color.slice(0, 3).map((channel) => {
          const normalized = channel / 255
          return normalized <= 0.03928 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4
        })
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue
      }
      const rootBackground = getComputedStyle(element.closest('[data-testid="markdown-editor"]') as HTMLElement).backgroundColor
      const editorStyle = getComputedStyle(element)
      const foreground = luminance(parseColor(editorStyle.color))
      const background = luminance(parseColor(editorStyle.backgroundColor))
      return {
        rootBackground,
        editorBackground: editorStyle.backgroundColor,
        contrast: (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05),
      }
    })
    expect(canvasColors.editorBackground).toBe(canvasColors.rootBackground)
    expect(canvasColors.contrast).toBeGreaterThanOrEqual(4.5)

    await page.getByRole("button", { name: "메타 패널 토글" }).click()
    const inspector = page.getByLabel("발행 설정")
    await expect(inspector.getByText("Live writing test", { exact: true })).toHaveCount(0)
    await expect(inspector.getByText("공개 범위", { exact: true })).toBeVisible()
    await expect(inspector.getByText("요약", { exact: true })).toBeVisible()
    await expect(inspector.getByText("태그", { exact: true })).toBeVisible()
    const summary = inspector.locator("textarea")
    const summaryCounter = inspector.locator("label").filter({ has: page.locator("textarea") }).locator("small")
    const categoryInput = inspector.locator('input[list="editor-category-suggestions"]')
    await categoryInput.fill("backend")
    const categoryClear = inspector.getByRole("button", { name: "카테고리 지우기" })
    const tagSection = inspector.locator("section").filter({
      has: page.getByText("태그", { exact: true }),
    })
    const tagChip = tagSection.getByText("markdown", { exact: true })
    const tagInput = tagSection.getByPlaceholder("태그 추가")
    const tagAdd = tagSection.getByRole("button", { name: "태그 추가" })
    const [summaryBox, counterBox, categoryInputBox, categoryClearBox, tagChipBox, tagInputBox, tagAddBox] = await Promise.all([
      summary.boundingBox(),
      summaryCounter.boundingBox(),
      categoryInput.boundingBox(),
      categoryClear.boundingBox(),
      tagChip.boundingBox(),
      tagInput.boundingBox(),
      tagAdd.boundingBox(),
    ])

    expect(summaryBox).not.toBeNull()
    expect(counterBox).not.toBeNull()
    expect(categoryInputBox).not.toBeNull()
    expect(categoryClearBox).not.toBeNull()
    expect(tagChipBox).not.toBeNull()
    expect(tagInputBox).not.toBeNull()
    expect(tagAddBox).not.toBeNull()
    expect(counterBox!.y).toBeGreaterThan(summaryBox!.y + summaryBox!.height)
    expect(categoryClearBox!.y).toBe(categoryInputBox!.y)
    expect(categoryClearBox!.x).toBeGreaterThan(categoryInputBox!.x + categoryInputBox!.width)
    expect(tagInputBox!.y).toBeGreaterThan(tagChipBox!.y + tagChipBox!.height)
    expect(tagAddBox!.y).toBe(tagInputBox!.y)
    expect(tagAddBox!.x).toBeGreaterThan(tagInputBox!.x + tagInputBox!.width)
    const categoryClearText = await categoryClear.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return {
        lineCount: range.getClientRects().length,
        clientHeight: element.clientHeight,
        scrollHeight: element.scrollHeight,
      }
    })
    expect(categoryClearText.lineCount).toBeLessThanOrEqual(1)
    expect(categoryClearText.scrollHeight).toBeLessThanOrEqual(categoryClearText.clientHeight)
  })

  test("groups toolbar actions without overflow and preserves the editor selection", async ({ page }) => {
    await routeAuthenticatedEditor(page, "Hello", "Toolbar grouping")
    await openEditorDraft(page)

    const toolbar = page.getByRole("toolbar", { name: "Markdown 작성 도구" })
    await expect(toolbar).toBeVisible()
    await expect(page.getByRole("combobox", { name: "명령 메뉴" })).toHaveCount(0)
    await expect(page.getByRole("combobox", { name: "표 행" })).toHaveCount(0)
    await expect(page.getByRole("combobox", { name: "표 열" })).toHaveCount(0)

    const headingMenu = page.getByRole("button", { name: "제목 메뉴" })
    await headingMenu.focus()
    await headingMenu.press("ArrowDown")
    await expect(page.getByRole("menu", { name: "제목" })).toBeVisible()
    await page.keyboard.press("Escape")
    await expect(headingMenu).toBeFocused()

    await headingMenu.click()
    await page.getByRole("button", { name: "목록 메뉴" }).click()
    await expect(page.getByRole("menu", { name: "제목" })).toHaveCount(0)
    const listMenu = page.getByRole("menu", { name: "목록" })
    await expect(listMenu).toBeVisible()
    await expect(listMenu.getByRole("menuitem").first()).toBeFocused()
    await page.keyboard.press("Tab")
    await expect(listMenu).toHaveCount(0)
    await expect(page.getByRole("button", { name: "삽입 메뉴" })).toBeFocused()

    await headingMenu.click()
    await page.locator("#post-title").click()
    await expect(page.getByRole("menu", { name: "제목" })).toHaveCount(0)

    await selectMarkdownRange(page, 0, 5)
    await headingMenu.click()
    await page.getByRole("menuitem", { name: "제목 2" }).click()
    await expect.poll(() => readMarkdown(page)).toBe("## Hello")

    const tableTrigger = page.getByRole("button", { name: "표" })
    await tableTrigger.click()
    const tableDialog = page.getByRole("dialog", { name: "표" })
    await expect(tableDialog).toBeVisible()
    await expect(tableDialog.getByRole("combobox", { name: "표 행" })).toBeFocused()
    await expect(tableDialog.getByRole("button", { name: "표 행 추가" })).toBeDisabled()
    await page.keyboard.press("Escape")
    await expect(tableTrigger).toBeFocused()

    const layout = await toolbar.evaluate((element) => ({
      clientWidth: element.clientWidth,
      scrollWidth: element.scrollWidth,
      groupOverflowX: getComputedStyle(element.firstElementChild as HTMLElement).overflowX,
      wrappedLabels: Array.from(element.querySelectorAll<HTMLElement>("button, select"))
        .filter((control) => control.getClientRects().length > 0)
        .filter((control) => getComputedStyle(control).whiteSpace === "normal")
        .map((control) => control.getAttribute("aria-label") ?? control.textContent?.trim()),
    }))
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth)
    expect(layout.groupOverflowX).not.toBe("auto")
    expect(layout.wrappedLabels).toEqual([])

    await page.setViewportSize({ width: 390, height: 844 })
    const compactLayout = await toolbar.evaluate((element) => ({
      toolbarOverflow: element.scrollWidth - element.clientWidth,
      documentOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    }))
    expect(compactLayout.toolbarOverflow).toBe(0)
    expect(compactLayout.documentOverflow).toBe(0)

    await page.setViewportSize({ width: 320, height: 844 })
    const editor = page.getByTestId("markdown-editor")
    const editorBounds = await editor.boundingBox()
    expect(editorBounds).not.toBeNull()
    await expect.poll(() => toolbar.locator("button, select").evaluateAll((controls) =>
      controls
        .filter((control) => control.getClientRects().length > 0)
        .map((control) => ({
          label: control.getAttribute("aria-label") ?? control.textContent?.trim(),
          height: control.getBoundingClientRect().height,
          fontSize: Number.parseFloat(getComputedStyle(control).fontSize),
        }))
        .filter((control) => control.height < 36 || control.fontSize < 13)
    )).toEqual([])
    for (const label of ["제목", "목록", "삽입", "더보기"]) {
      await page.getByRole("button", { name: `${label} 메뉴` }).click()
      const menu = page.getByRole("menu", { name: label })
      const menuBounds = await menu.boundingBox()
      expect(menuBounds).not.toBeNull()
      expect(menuBounds!.x).toBeGreaterThanOrEqual(editorBounds!.x)
      expect(menuBounds!.x + menuBounds!.width).toBeLessThanOrEqual(
        editorBounds!.x + editorBounds!.width
      )
      await menu.getByRole("menuitem").first().press("Escape")
    }
    await page.getByRole("button", { name: "표" }).click()
    const tableDialogBounds = await tableDialog.boundingBox()
    expect(tableDialogBounds).not.toBeNull()
    expect(tableDialogBounds!.x).toBeGreaterThanOrEqual(editorBounds!.x)
    expect(tableDialogBounds!.x + tableDialogBounds!.width).toBeLessThanOrEqual(
      editorBounds!.x + editorBounds!.width
    )
    await page.keyboard.press("Escape")
  })

  test("selection reveals source for the active block and formats inactive blocks in place", async ({ page }) => {
    const markdown = "# Heading\n\nParagraph with **bold** text."
    await routeAuthenticatedEditor(page, markdown)
    await openEditorDraft(page)

    const headingStart = markdown.indexOf("Heading")
    await selectMarkdownRangeWithoutAssertion(page, headingStart, headingStart)
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "# Heading",
      "",
      "Paragraph with bold text.",
    ])
    await expect(page.locator(".cm-live-strong")).toHaveCount(1)

    const boldStart = markdown.indexOf("bold")
    await selectMarkdownRange(page, boldStart, boldStart + "bold".length)
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Heading",
      "",
      "Paragraph with **bold** text.",
    ])
    await expect(page.locator(".cm-live-heading")).toHaveCount(1)
  })

  test("inactive rules and inline colors render while the selected color token shows its source", async ({ page }) => {
    const markdown = ["Active", "", "---", "", "{{color:#34d399|**green**}}"].join("\n")
    await routeAuthenticatedEditor(page, markdown)
    await openEditorDraft(page)

    await expect(page.locator(".cm-live-horizontal-rule[role=separator]")).toHaveCount(1)
    const greenText = editorContent(page).getByText("green", { exact: true })
    await expect(greenText).toBeVisible()
    await expect(greenText).toHaveCSS("color", "rgb(52, 211, 153)")

    const greenOffset = markdown.indexOf("green")
    await selectMarkdownRange(page, greenOffset + 1, greenOffset + 1)
    await expect.poll(() => visibleEditorLines(page)).toContain("{{color:#34d399|**green**}}")
    await expect.poll(() => readMarkdown(page)).toBe(markdown)
  })

  test("inactive highlights render with background and disclose delimiters when caret enters", async ({ page }) => {
    const markdown = ["Active", "", "Some ==highlighted phrase== text."].join("\n")
    await routeAuthenticatedEditor(page, markdown)
    await openEditorDraft(page)

    const highlightEl = page.locator(".cm-live-highlight")
    await expect(highlightEl).toHaveCount(1)
    await expect(highlightEl).toHaveText("highlighted phrase")
    await expect(highlightEl).toHaveCSS("background-color", "rgba(255, 208, 0, 0.35)")

    // Inactive: visible text has delimiters hidden
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Active",
      "",
      "Some highlighted phrase text.",
    ])

    // Selecting inside the highlight discloses raw == delimiters
    const phraseOffset = markdown.indexOf("highlighted")
    await selectMarkdownRange(page, phraseOffset + 2, phraseOffset + 2)
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Active",
      "",
      "Some ==highlighted phrase== text.",
    ])
    await expect(page.locator(".cm-live-highlight")).toHaveCount(1)
  })

  test("inactive wikilinks render as pill badges and disclose raw brackets on click", async ({ page }) => {
    const markdown = ["Start", "", "Read [[Architecture]] or [[Guide|User Guide]]."].join("\n")
    await routeAuthenticatedEditor(page, markdown)
    await openEditorDraft(page)

    const wikilinks = page.locator(".cm-live-wikilink")
    await expect(wikilinks).toHaveCount(2)
    await expect(wikilinks.first()).toHaveAttribute("aria-label", "위키링크: Architecture")
    await expect(wikilinks.first().locator(".cm-live-wikilink-text")).toHaveText("Architecture")
    await expect(wikilinks.first().locator(".cm-live-wikilink-icon svg")).toBeVisible()

    await expect(wikilinks.nth(1)).toHaveAttribute("aria-label", "위키링크: User Guide")
    await expect(wikilinks.nth(1).locator(".cm-live-wikilink-text")).toHaveText("User Guide")

    // Inactive: visible text shows rendered pill labels, not raw brackets
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Start",
      "",
      "Read Architecture or User Guide.",
    ])

    // Clicking the first wikilink pill moves cursor inside and discloses raw [[Architecture]]
    await wikilinks.first().click()
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Start",
      "",
      "Read [[Architecture]] or User Guide.",
    ])
    // The second wikilink remains a pill widget
    await expect(page.locator(".cm-live-wikilink")).toHaveCount(1)
    await expect(page.locator(".cm-live-wikilink").first().locator(".cm-live-wikilink-text")).toHaveText("User Guide")

    // Pressing Enter on the focused wikilink pill discloses it for keyboard users
    const remainingPill = page.locator(".cm-live-wikilink").first()
    await remainingPill.focus()
    await page.keyboard.press("Enter")
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Start",
      "",
      "Read Architecture or [[Guide|User Guide]].",
    ])
  })

  test("outline navigation targets the single surface and preserves heading labels", async ({ page }) => {
    const title = "목차 이동"
    const markdown = ["## **시작하며**", "", "본문", "", "#### `핵심` 포인트"].join("\n")
    await page.setViewportSize({ width: 1440, height: 900 })
    await routeAuthenticatedEditor(page, markdown, title)
    await openEditorDraft(page)

    await expect(page.getByTestId("editor-floating-mini-toc")).toBeVisible()
    await page.getByTestId("editor-floating-mini-toc").click()
    const outline = page.getByLabel("문서 목차")
    await expect(outline.getByRole("button", { name: "시작하며" })).toBeVisible()
    await expect(outline.getByRole("button", { name: "핵심 포인트" })).toBeVisible()
    await outline.getByRole("button", { name: "핵심 포인트" }).click()
    await expect(editorContent(page)).toBeFocused()
    await expect.poll(() => editorContent(page).evaluate(() => window.getSelection()?.toString() ?? ""))
      .toBe("#### `핵심` 포인트")
  })

  test("themed editor focus and native mouse selection stay on the live surface", async ({ page }) => {
    const markdown = ["# Drag Selection", "", "마우스 드래그로 이 문장을 선택합니다."].join("\n")
    await routeAuthenticatedEditor(page, markdown)
    await openEditorDraft(page)

    const surface = page.getByTestId("markdown-editor-live-surface")
    const editor = surface.locator(".cm-editor")
    const colors = await editor.evaluate((element) => {
      const style = window.getComputedStyle(element)
      const root = window.getComputedStyle(element.closest('[data-testid="markdown-editor"]') as HTMLElement)
      return {
        backgroundColor: style.backgroundColor,
        color: style.color,
        rootBackground: root.backgroundColor,
        rootColor: root.color,
      }
    })
    expect(colors.backgroundColor).toBe(colors.rootBackground)
    expect(colors.color).toBe(colors.rootColor)

    const targetLine = editorContent(page).locator(".cm-line").nth(2)
    const box = await targetLine.boundingBox()
    expect(box).not.toBeNull()
    if (!box) return
    await page.mouse.move(box.x + 3, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + Math.min(box.width - 3, 260), box.y + box.height / 2, { steps: 12 })
    await page.mouse.up()

    await expect(editorContent(page)).toBeFocused()
    const selectedText = await editorContent(page).evaluate(() => window.getSelection()?.toString() ?? "")
    expect(selectedText.length).toBeGreaterThan(0)
    expect("마우스 드래그로 이 문장을 선택합니다.").toContain(selectedText)
  })

  test("composition keeps source visible without creating a second document", async ({ page }) => {
    await routeAuthenticatedEditor(page)
    await openEditorDraft(page)
    await selectMarkdownRangeWithoutAssertion(page, liveMarkdown.indexOf("Paragraph"), liveMarkdown.indexOf("Paragraph"))

    await editorContent(page).evaluate((element) => {
      element.dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true, data: "ㅎ" }))
    })
    await expect.poll(() => visibleEditorLines(page)).toEqual([
      "Live writing",
      "",
      "Paragraph with **bold** and [link](https://example.test).",
      "",
      " task",
      "✓ done",
      "",
      " quoted note",
      "",
      "```ts",
      "const value = 1",
      "```",
    ])
    await editorContent(page).evaluate((element) => {
      element.dispatchEvent(new CompositionEvent("compositionend", { bubbles: true, data: "한" }))
    })
    await expect(page.getByTestId("markdown-editor-content")).toHaveCount(1)
  })

  test("toolbar mutations, undo, redo, and find/replace share CodeMirror history", async ({ page }) => {
    await routeAuthenticatedEditor(page, "hello")
    await openEditorDraft(page)
    await selectMarkdownRange(page, 0, 5)
    await page.getByRole("button", { name: /^굵게/ }).click()
    await expect.poll(() => readMarkdown(page)).toBe("**hello**")

    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe("hello")
    await editorContent(page).press(redoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe("**hello**")

    await fillMarkdown(page, "Cat cat cat")
    await page.getByRole("button", { name: "더보기 메뉴" }).click()
    await page.getByRole("menuitem", { name: "찾기 및 바꾸기" }).click()
    const findInput = page.getByLabel("찾을 내용")
    await expect(findInput).toBeFocused()
    await findInput.fill("cat")
    await findInput.press("Enter")
    await expect(findInput).toBeFocused()
    await expect(page.getByRole("status")).toContainText("1 / 3")
    await page.keyboard.press("Enter")
    await expect(findInput).toBeFocused()
    await expect(page.getByRole("status")).toContainText("2 / 3")
    await page.getByLabel("바꿀 내용").fill("dog")
    await page.getByRole("button", { name: "모두 바꾸기" }).click()
    await expect.poll(() => readMarkdown(page)).toBe("dog dog dog")
    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe("Cat cat cat")
  })

  test("table and line commands keep their document selection and shared history", async ({ page }) => {
    const table = ["| A | B |", "| --- | --- |", "| one | two |"].join("\n")
    await routeAuthenticatedEditor(page, table)
    await openEditorDraft(page)

    const oneOffset = table.indexOf("one")
    await selectMarkdownRange(page, oneOffset, oneOffset)
    await page.getByRole("button", { name: "표" }).click()
    const tableDialog = page.getByRole("dialog", { name: "표" })
    await expect(tableDialog.getByRole("button", { name: "표 행 추가", exact: true })).toBeEnabled()
    await tableDialog.getByRole("button", { name: "표 행 추가", exact: true }).click()
    expect((await readMarkdown(page)).split("\n").filter((line) => line.startsWith("|")).length).toBe(4)

    const lines = ["first", "second", "third"].join("\n")
    await fillMarkdown(page, lines)
    const selectionStart = lines.indexOf("eco")
    await selectMarkdownRange(page, selectionStart, selectionStart + 3)
    await editorContent(page).press("Alt+ArrowDown")
    await expect.poll(() => readMarkdown(page)).toBe(["first", "third", "second"].join("\n"))
    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe(lines)
  })

  test("new table insertion enables table commands immediately", async ({ page }) => {
    await routeAuthenticatedEditor(page, "")
    await openEditorDraft(page)

    const tableTrigger = page.getByRole("button", { name: "표" })
    await tableTrigger.click()
    const tableDialog = page.getByRole("dialog", { name: "표" })
    await tableDialog.getByRole("combobox", { name: "표 행" }).selectOption("3")
    await tableDialog.getByRole("combobox", { name: "표 열" }).selectOption("4")
    await tableDialog.getByRole("button", { name: "표 삽입 (3×4)" }).click()
    // 전체 선택을 사용하는 원문 읽기로 삽입 직후의 셀 커서를 바꾸지 않는다.
    expect((await visibleEditorLines(page)).filter((line) => line.startsWith("|")).length).toBe(4)

    await tableTrigger.click()
    const reopenedTableDialog = page.getByRole("dialog", { name: "표" })
    await expect(reopenedTableDialog.getByRole("combobox", { name: "표 행" })).toHaveValue("3")
    await expect(reopenedTableDialog.getByRole("combobox", { name: "표 열" })).toHaveValue("4")
    await expect(reopenedTableDialog.getByRole("button", { name: "표 행 추가", exact: true })).toBeEnabled()
    await reopenedTableDialog.getByRole("button", { name: "표 행 추가", exact: true }).click()
    expect((await readMarkdown(page)).split("\n").filter((line) => line.startsWith("|")).length).toBe(5)
  })

})
