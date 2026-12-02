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

test.describe("live Markdown writing surface media and drafts", () => {
  test("paired input preserves a selected range and remains undoable", async ({ page }) => {
    await routeAuthenticatedEditor(page, "word")
    await openEditorDraft(page)

    await selectMarkdownRange(page, 0, 4)
    await editorContent(page).press("[")
    await expect.poll(() => readMarkdown(page)).toBe("[word]")
    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe("word")
  })

  test("safe HTML paste preserves content and rejects executable input", async ({ page }) => {
    const source = "prefix target suffix"
    await routeAuthenticatedEditor(page, source)
    await openEditorDraft(page)
    const start = source.indexOf("target")
    await selectMarkdownRange(page, start, start + "target".length)

    const prevented = await editorContent(page).evaluate((element) => {
      const clipboard = new DataTransfer()
      clipboard.setData("text/html", '<strong>safe</strong><a href="javascript:alert(1)"> link</a>')
      clipboard.setData("text/plain", "plain fallback")
      const event = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: clipboard,
      })
      element.dispatchEvent(event)
      return event.defaultPrevented
    })
    expect(prevented).toBe(true)
    await expect.poll(() => readMarkdown(page)).toContain("**safe**")
    const markdown = await readMarkdown(page)
    expect(markdown).not.toContain("javascript:")
    expect(markdown).not.toContain("plain fallback")
    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe(source)

    await selectMarkdownRange(page, 0, 6)
    await editorContent(page).evaluate((element) => {
      const clipboard = new DataTransfer()
      clipboard.setData("text/html", "<script>window.__editorPasteExecuted = true</script>")
      clipboard.setData("text/plain", "ignored")
      element.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: clipboard,
      }))
    })
    await expect(page.getByTestId("markdown-editor").getByRole("alert")).toContainText(
      "붙여넣을 수 있는 안전한 HTML 내용이 없습니다."
    )
    expect(await page.evaluate(() => Boolean((window as { __editorPasteExecuted?: boolean }).__editorPasteExecuted))).toBe(false)
  })

  test("image and file uploads insert at the active document selection", async ({ page }) => {
    const source = "alpha\nomega"
    await routeAuthenticatedEditor(page, source)
    const imageCsrfHeaders: Array<string | undefined> = []
    const fileCsrfHeaders: Array<string | undefined> = []
    await page.route("**/post/api/v1/posts/images", async (route) => {
      imageCsrfHeaders.push(route.request().headers()["x-aquila-csrf"])
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: {
          key: "posts/body-image.png",
          url: "http://127.0.0.1:3000/post/api/v1/images/posts/body-image.png",
        },
      })
    })
    await page.route("**/post/api/v1/posts/files", async (route) => {
      fileCsrfHeaders.push(route.request().headers()["x-aquila-csrf"])
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: {
          key: "post-files/report.pdf",
          name: "report.pdf",
          url: "https://cdn.example.test/post-files/report.pdf",
        },
      })
    })
    await openEditorDraft(page)
    await selectMarkdownRangeWithoutAssertion(page, source.indexOf("omega"), source.indexOf("omega"))

    await page.getByTestId("markdown-editor").locator("input[type='file'][accept='image/*']").setInputFiles({
      name: "body.png",
      mimeType: "image/png",
      buffer: onePixelPng,
    })
    await expect.poll(() => readMarkdown(page)).toContain(
      "![body.png](http://127.0.0.1:3000/post/api/v1/images/posts/body-image.png?w=1&h=1)"
    )

    await selectMarkdownRangeWithoutAssertion(page, source.indexOf("omega"), source.indexOf("omega"))
    await page.getByTestId("markdown-editor").locator("input[type='file']:not([accept])").setInputFiles({
      name: "report.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from("%PDF-1.4 attachment"),
    })
    await expect.poll(() => readMarkdown(page)).toContain(
      "[report.pdf](https://cdn.example.test/post-files/report.pdf)"
    )
    const result = await readMarkdown(page)
    expect(result.indexOf("report.pdf")).toBeLessThan(result.indexOf("omega"))
    expect(result.indexOf("body.png")).toBeLessThan(result.indexOf("omega"))
    expect(imageCsrfHeaders).toEqual(["1"])
    expect(fileCsrfHeaders).toEqual(["1"])
  })

  test("attachment replacement at document end preserves content and undo history", async ({ page }) => {
    const source = "body"
    const markdown = "[note.txt](https://cdn.example.test/post-files/note.txt)"
    await routeAuthenticatedEditor(page, source)
    await page.route("**/post/api/v1/posts/files", async (route) => {
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: { key: "post-files/note.txt", name: "note.txt", url: "https://cdn.example.test/post-files/note.txt" },
      })
    })
    await openEditorDraft(page)
    await selectMarkdownRangeWithoutAssertion(page, source.length, source.length)
    await page.getByTestId("markdown-editor").locator("input[type='file']:not([accept])").setInputFiles({
      name: "note.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("attachment"),
    })
    await expect.poll(() => readMarkdown(page)).toContain(markdown)
    const completed = await readMarkdown(page)
    expect(completed.startsWith(source)).toBe(true)
    expect(completed).not.toContain("uploading:")
    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe(source)
    await editorContent(page).press(redoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe(completed)
  })

  test("file drops upload once without inserting raw file text", async ({ page }) => {
    await routeAuthenticatedEditor(page, "drop here")
    await page.route("**/post/api/v1/posts/files", async (route) => {
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: {
          key: "post-files/note.txt",
          name: "note.txt",
          url: "https://cdn.example.test/post-files/note.txt",
        },
      })
    })
    await openEditorDraft(page)

    await editorContent(page).evaluate((element) => {
      const transfer = new DataTransfer()
      transfer.setData("text/plain", "RAW FILE BODY")
      transfer.items.add(new File(["RAW FILE BODY"], "note.txt", { type: "text/plain" }))
      element.dispatchEvent(new DragEvent("drop", {
        bubbles: true,
        cancelable: true,
        dataTransfer: transfer,
      }))
    })

    await expect.poll(() => readMarkdown(page)).toContain(
      "[note.txt](https://cdn.example.test/post-files/note.txt)"
    )
    expect(await readMarkdown(page)).not.toContain("RAW FILE BODY")
  })

  test("upload batch keeps an earlier failure and undo never restores placeholders", async ({ page }) => {
    await routeAuthenticatedEditor(page, "body")
    let uploadRequest = 0
    await page.route("**/post/api/v1/posts/files", async (route) => {
      uploadRequest += 1
      if (uploadRequest === 1) {
        await route.fulfill({ status: 500, body: "failed" })
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 650))
      await fulfillJson(route, {
        resultCode: "201-1",
        msg: "uploaded",
        data: {
          key: "post-files/kept.txt",
          name: "kept.txt",
          url: "https://cdn.example.test/post-files/kept.txt",
        },
      })
    })
    await openEditorDraft(page)

    await editorContent(page).evaluate((element) => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(["first"], "failed.txt", { type: "text/plain" }))
      transfer.items.add(new File(["second"], "kept.txt", { type: "text/plain" }))
      element.dispatchEvent(new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: transfer,
      }))
    })

    await expect(page.getByTestId("markdown-editor").getByRole("alert")).toHaveText(
      "첨부 파일 업로드에 실패했습니다."
    )
    await expect.poll(() => readMarkdown(page)).toContain(
      "[kept.txt](https://cdn.example.test/post-files/kept.txt)"
    )
    await expect(page.getByTestId("markdown-editor").getByRole("alert")).toHaveText(
      "첨부 파일 업로드에 실패했습니다."
    )
    await editorContent(page).press(undoShortcut)
    await expect.poll(() => readMarkdown(page)).toBe("body")
    expect(await readMarkdown(page)).not.toContain("uploading:")
  })

  test("oversized attachments fail before the upload boundary", async ({ page }) => {
    await routeAuthenticatedEditor(page, "body")
    let uploadCalled = false
    await page.route("**/post/api/v1/posts/files", async (route) => {
      uploadCalled = true
      await route.fulfill({ status: 500, body: "unexpected upload" })
    })
    await openEditorDraft(page)

    await page.getByTestId("markdown-editor").locator("input[type='file']:not([accept])").setInputFiles({
      name: "too-large.bin",
      mimeType: "application/octet-stream",
      buffer: Buffer.alloc(10 * 1024 * 1024 + 1, 1),
    })

    await expect(page.getByTestId("markdown-editor").getByRole("alert")).toHaveText(
      "첨부 파일은 10MB 이하여야 합니다."
    )
    expect(uploadCalled).toBe(false)
  })

  test("local draft autosave, explicit save, and reload keep the controlled Markdown value", async ({ page }) => {
    const title = "저장 계약"
    const content = "# 저장\n\n본문을 유지합니다."
    await routeAuthenticatedEditor(page, "", title, false)
    await openEditorDraft(page)
    await page.locator("#post-title").fill(title)
    await fillMarkdown(page, content)
    await editorContent(page).press(saveShortcut)

    await expect.poll(() => page.evaluate(({ expectedTitle, expectedContent }) => {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index)
        const raw = key ? localStorage.getItem(key) : null
        if (!raw) continue
        const draft = JSON.parse(raw) as { title: string; content: string; source?: { kind?: string } }
        if (draft.source?.kind === "create" && draft.title === expectedTitle && draft.content === expectedContent) return true
      }
      return false
    }, { expectedTitle: title, expectedContent: content })).toBe(true)

    await openEditorDraft(page)
    await restoreSelectedLocalDraft(page, content)
    await expect(page.locator("#post-title")).toHaveValue(title)
    await expect.poll(() => readMarkdown(page)).toBe(content)
  })

  test("whitespace-only summaries autosave as an empty draft and survive reload", async ({ page }) => {
    const title = "공백 요약 초안"
    const content = "공백 요약도 본문은 보존해야 합니다."
    await routeAuthenticatedEditor(page, "", title, false)
    await openEditorDraft(page)
    await page.locator("#post-title").fill(title)
    await fillMarkdown(page, content)
    await page.getByLabel("요약").fill("수동 요약")
    await expect.poll(() => page.evaluate((expectedContent) => {
      const key = Object.keys(localStorage).find((entry) => entry.startsWith("admin.editor.localDraft.create.") && JSON.parse(localStorage.getItem(entry) || "{}").content === expectedContent)
      const raw = key ? window.localStorage.getItem(key) : null
      if (!raw) return null
      const draft = JSON.parse(raw) as { summary: string; summarySource: string }
      return { summary: draft.summary, summarySource: draft.summarySource }
    }, content)).toEqual({ summary: "수동 요약", summarySource: "MANUAL" })

    await page.getByLabel("요약").fill("   ")
    await expect.poll(() => page.evaluate((expectedContent) => {
      const key = Object.keys(localStorage).find((entry) => entry.startsWith("admin.editor.localDraft.create.") && JSON.parse(localStorage.getItem(entry) || "{}").content === expectedContent)
      const raw = key ? window.localStorage.getItem(key) : null
      if (!raw) return null
      const draft = JSON.parse(raw) as {
        content: string
        summary: string
        summarySource: string
        summaryIntent: { kind: string }
      }
      return {
        content: draft.content,
        summary: draft.summary,
        summarySource: draft.summarySource,
        intentKind: draft.summaryIntent.kind,
      }
    }, content)).toEqual({
      content,
      summary: "",
      summarySource: "NONE",
      intentKind: "auto",
    })

    await openEditorDraft(page)
    await restoreSelectedLocalDraft(page, content)
    await expect.poll(() => readMarkdown(page)).toBe(content)
    await expect(page.getByLabel("요약")).toHaveValue("")
  })

  for (const manuscript of ["", "Intro\n\n```ts\n\n```", "Intro\n\n~~~ts title=example.ts\n\n~~~"]) {
  test(`preserves current manuscript without HTML or public recovery: ${manuscript || "empty"}`, async ({ page }) => {
    const postId = 774
    await routeAuthenticatedEditor(page, liveMarkdown, "Existing post", false)
    await routeEditorPost(page, postId, manuscript, false, "<p>Intro</p><pre><code>oldCode()</code></pre>")
    let publicReads = 0
    await page.route(`**/post/api/v1/posts/${postId}`, async (route) => {
      publicReads += 1
      await fulfillJson(route, { content: liveMarkdown, contentHtml: "<p>Old body</p>" })
    })
    await page.goto(`/admin/editor/${postId}`)
    await expect(page.getByPlaceholder("제목을 입력하세요", { exact: true })).toHaveValue("Existing post")
    await expect.poll(() => readMarkdown(page)).toBe(manuscript)
    expect(publicReads).toBe(0)
  })
  }

  for (const nextSummary of ["Newer manual summary", ""]) {
    test(`preserves newer summary intent after a delayed save: ${nextSummary ? "manual" : "auto"}`, async ({ page }) => {
      const postId = 771
      await routeAuthenticatedEditor(page, liveMarkdown, "Existing post", false)
      await routeEditorPost(page, postId, liveMarkdown)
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
      const summary = page.getByLabel(/^요약/)
      await summary.fill("Saved summary")
      await page.getByRole("button", { name: /^(발행하기|발행 설정)$/, exact: true }).click()
      const dialog = page.getByRole("dialog", { name: /^(발행 설정|수정 설정)$/ })
      await dialog.getByRole("button", { name: "변경 반영", exact: true }).click()
      await expect.poll(() => pendingWrite?.request().postDataJSON().summary).toBe("Saved summary")
      await expect(summary).toBeEnabled()
      // 서랍이 열린 상태에서도 변경 이벤트를 받아들이는 입력의 지연 응답 경계를 검증한다.
      await summary.fill(nextSummary, { force: true })
      await fulfillJson(pendingWrite!, {
        resultCode: "200-1", msg: "saved",
        data: { id: postId, version: 2, summary: "Saved summary", summarySource: "MANUAL" },
      })
      await expect(dialog).toHaveCount(0)
      await expect(summary).toHaveValue(nextSummary)
      await expect.poll(() => page.evaluate((id) => {
        const key = Object.keys(localStorage).find((entry) => entry.startsWith(`admin.editor.localDraft.post.${id}.`) && entry.endsWith(".v3"))
        const raw = key ? localStorage.getItem(key) : null
        if (!raw) return null
        const draft = JSON.parse(raw)
        return { summary: draft.summary, intent: draft.summaryIntent }
      }, postId)).toEqual({
        summary: nextSummary,
        intent: nextSummary ? { kind: "manual", summary: nextSummary } : { kind: "auto" },
      })
    })
  }

  test("dismissed recovery candidates stay hidden when another draft arrives", async ({ page }) => {
    await routeAuthenticatedEditor(page)
    await page.goto("/admin/editor/new?source=local-draft")
    const candidates = page.getByLabel("복구할 브라우저 초안")
    await expect(candidates).toBeVisible()
    await page.getByRole("button", { name: "이번 세션에 표시 안 함", exact: true }).click()
    await expect(candidates).toHaveCount(0)
    const nextKey = await page.evaluate((originalKey) => {
      const key = "admin.editor.localDraft.create.another-document.v3"
      const draft = JSON.parse(localStorage.getItem(originalKey) || "null")
      localStorage.setItem(key, JSON.stringify({ ...draft, content: "Another manuscript" }))
      window.dispatchEvent(new StorageEvent("storage", { key, storageArea: localStorage }))
      return key
    }, localDraftStorageKey)
    await expect(candidates).toBeVisible()
    await expect(candidates.locator(`option[value="${localDraftStorageKey}"]`)).toHaveCount(0)
    await expect(candidates.locator(`option[value="${nextKey}"]`)).toHaveCount(1)
  })

  test("saving one tab preserves the other tab manuscript for explicit recovery", async ({ page }) => {
    const other = await page.context().newPage()
    const postId = 776
    try {
      for (const tab of [page, other]) {
        await routeAuthenticatedEditor(tab, liveMarkdown, "Existing post", false)
        await routeEditorPost(tab, postId, liveMarkdown)
        await tab.goto(`/admin/editor/${postId}`)
        await expect(tab.locator("#post-title")).toHaveValue("Existing post")
      }
      await fillMarkdown(page, "Manuscript from A")
      await fillMarkdown(other, "Unsaved manuscript from B")
      await expect.poll(() => page.evaluate((id) => Object.keys(localStorage).some((key) =>
        key.startsWith(`admin.editor.localDraft.post.${id}.`) &&
        JSON.parse(localStorage.getItem(key) || "{}").content === "Manuscript from A"
      ), postId)).toBe(true)
      const readOtherKey = () => page.evaluate((id) => Object.keys(localStorage).find((key) => {
        if (!key.startsWith(`admin.editor.localDraft.post.${id}.`)) return false
        return JSON.parse(localStorage.getItem(key) || "{}").content === "Unsaved manuscript from B"
      }) || "", postId)
      await expect.poll(readOtherKey).not.toBe("")
      const otherKey = await readOtherKey()
      await page.route(`**/post/api/v1/posts/${postId}`, async (route) => {
        if (route.request().method() !== "PUT") return route.fallback()
        await fulfillJson(route, { resultCode: "200-1", msg: "saved", data: {
          id: postId, version: 2, summary: "Existing summary", summarySource: "MANUAL",
        } })
      })
      await page.route("**/api/revalidate", (route) => fulfillJson(route, { revalidated: true }))
      await page.getByRole("button", { name: /^(발행하기|발행 설정)$/, exact: true }).click()
      const dialog = page.getByRole("dialog", { name: /^(발행 설정|수정 설정)$/ })
      await dialog.getByRole("button", { name: "변경 반영", exact: true }).click()
      await expect(dialog).toHaveCount(0)
      expect(await readOtherKey()).toBe(otherKey)
      await other.reload()
      const candidates = other.getByLabel("복구할 브라우저 초안")
      await candidates.selectOption(otherKey)
      await other.getByRole("button", { name: "복구", exact: true }).click()
      await expect.poll(() => readMarkdown(other)).toBe("Unsaved manuscript from B")
      expect(await readOtherKey()).toBe(otherKey)
    } finally {
      await other.close()
    }
  })
})
