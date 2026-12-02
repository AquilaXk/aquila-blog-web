import { Buffer } from "node:buffer"
import type { Page, Route } from "./authoringPlaywright"
import { expect, test } from "./authoringPlaywright"
import { PUBLIC_ADMIN_PROFILE_FIXTURE } from "../../tests/fixtures/publicAdminProfileFixture"

export const localDraftStorageKey = "admin.editor.localDraft.create.v3"
export const seededManuscripts = new WeakMap<Page, string>()

export const selectAllShortcut = process.platform === "darwin" ? "Meta+A" : "Control+A"
export const undoShortcut = process.platform === "darwin" ? "Meta+Z" : "Control+Z"
export const redoShortcut = process.platform === "darwin" ? "Meta+Shift+Z" : "Control+Shift+Z"
export const saveShortcut = process.platform === "darwin" ? "Meta+S" : "Control+S"
export const onePixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/p9sAAAAASUVORK5CYII=",
  "base64"
)
export const adminMember = {
  id: 1,
  username: "qa-admin",
  nickname: "aquila",
  isAdmin: true,
}
export const liveMarkdown = [
  "# Live writing",
  "",
  "Paragraph with **bold** and [link](https://example.test).",
  "",
  "- [ ] task",
  "- [x] done",
  "",
  "> quoted note",
  "",
  "```ts",
  "const value = 1",
  "```",
].join("\n")

export const fulfillJson = async (route: Route, data: unknown) => {
  await route.fulfill({ contentType: "application/json", body: JSON.stringify(data) })
}

export const routeAuthenticatedEditor = async (
  page: Page,
  markdown = liveMarkdown,
  title = "Live writing test",
  seedLocalDraft = true
) => {
  if (seedLocalDraft) seededManuscripts.set(page, markdown)
  else seededManuscripts.delete(page)
  await page.route("**/member/api/v1/auth/me", async (route) => fulfillJson(route, adminMember))
  await page.route("**/member/api/v1/members/adminProfile", async (route) => {
    await fulfillJson(route, PUBLIC_ADMIN_PROFILE_FIXTURE)
  })
  await page.route("**/post/api/v1/posts/tags", async (route) => fulfillJson(route, []))
  await page.route("**/post/api/v1/adm/posts/990", async (route) => {
    await fulfillJson(route, {
      id: 990,
      title: "임시글",
      content: "",
      summary: "",
      summarySource: "NONE",
      published: false,
      listed: false,
      tempDraft: true,
      version: 1,
    })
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
  if (!seedLocalDraft) return

  await page.addInitScript(
    ({ storageKey, content, draftTitle }) => {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({
          title: draftTitle,
          content,
          summary: "Live writing summary",
          summarySource: "MANUAL",
          summaryIntent: { kind: "manual", summary: "Live writing summary" },
          thumbnailUrl: "",
          thumbnailFocusX: 50,
          thumbnailFocusY: 50,
          thumbnailZoom: 1,
          tags: ["markdown"],
          category: "",
          visibility: "PUBLIC_UNLISTED",
          savedAt: new Date().toISOString(),
          source: { kind: "create" },
        })
      )
    },
    { storageKey: localDraftStorageKey, content: markdown, draftTitle: title }
  )
}

export const routeEditorPost = async (page: Page, postId: number, markdown: string, tempDraft = false, contentHtml: string | null = null) => {
  const post = {
    id: postId,
    title: "Existing post",
    content: markdown,
    contentHtml,
    summary: "Existing summary",
    summarySource: "MANUAL",
    summaryIntent: { kind: "manual", summary: "Existing summary" },
    published: false,
    listed: false,
    tempDraft,
    version: 1,
  }
  await page.route(`**/post/api/v1/adm/posts/${postId}`, async (route) => fulfillJson(route, post))
  await page.route(`**/post/api/v1/posts/${postId}`, async (route) => {
    await fulfillJson(route, { content: markdown, contentHtml: null })
  })
}

export const editorContent = (page: Page) => page.getByTestId("markdown-editor-content")

export const visibleEditorLines = (page: Page) =>
  editorContent(page).locator(".cm-line").allTextContents()

export const readMarkdown = async (page: Page) => {
  const editor = editorContent(page)
  await editor.focus()
  await editor.press(selectAllShortcut)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  return (await visibleEditorLines(page)).join("\n")
}

export const fillMarkdown = async (page: Page, markdown: string) => {
  await readMarkdown(page)
  await editorContent(page).fill(markdown)
  await expect.poll(() => readMarkdown(page)).toBe(markdown)
}

export const restoreSelectedLocalDraft = async (page: Page, content: string) => {
  const candidates = page.getByLabel("복구할 브라우저 초안")
  await expect(candidates).toBeVisible()
  const matchingKey = await page.evaluate((expectedContent) => {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key?.endsWith(".v3")) continue
      const raw = localStorage.getItem(key)
      if (!raw) continue
      try {
        const draft = JSON.parse(raw) as { content?: string; source?: { kind?: string } }
        if (draft.source?.kind === "create" && draft.content === expectedContent) return key
      } catch {}
    }
    return ""
  }, content)
  await candidates.selectOption(matchingKey)
  await page.getByRole("button", { name: "복구" }).click()
  await expect(candidates).toHaveCount(0)
  if (content.length > 0) {
    const firstLine = content.split("\n")[0].trim()
    if (firstLine.length > 0) {
      await expect.poll(() => editorContent(page).locator(".cm-line").first().textContent()).toContain(firstLine)
    }
  }
}

export const openEditorDraft = async (page: Page) => {
  await page.goto("/admin/editor/new?source=local-draft")
  const manuscript = seededManuscripts.get(page)
  if (manuscript !== undefined) await restoreSelectedLocalDraft(page, manuscript)
}

export const selectMarkdownRange = async (page: Page, from: number, to: number) => {
  const markdown = await readMarkdown(page)
  const editor = editorContent(page)
  await editor.focus()
  await editor.press(selectAllShortcut)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  await editor.evaluate((element, rangeOffsets) => {
    const lines = Array.from(element.querySelectorAll<HTMLElement>(".cm-line"))
    const locate = (documentOffset: number) => {
      let remaining = documentOffset
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex]
        const lineLength = line.textContent?.length ?? 0
        if (remaining <= lineLength) {
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
          let textNode = walker.nextNode() as Text | null
          let textOffset = remaining
          while (textNode) {
            if (textOffset <= textNode.data.length) return { node: textNode, offset: textOffset }
            textOffset -= textNode.data.length
            textNode = walker.nextNode() as Text | null
          }
          return { node: line, offset: line.childNodes.length }
        }
        remaining -= lineLength
        if (lineIndex < lines.length - 1) remaining -= 1
      }
      const lastLine = lines.at(-1) ?? element
      return { node: lastLine, offset: lastLine.childNodes.length }
    }

    const start = locate(rangeOffsets.from)
    const end = locate(rangeOffsets.to)
    const range = document.createRange()
    range.setStart(start.node, start.offset)
    range.setEnd(end.node, end.offset)
    const selection = window.getSelection()
    if (!selection) throw new Error("document selection is unavailable")
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event("selectionchange"))
  }, { from, to })
  await expect.poll(() => editor.evaluate(() => window.getSelection()?.toString() ?? "")).toBe(
    markdown.slice(from, to)
  )
}

export const selectMarkdownRangeWithoutAssertion = async (page: Page, from: number, to: number) => {
  const editor = editorContent(page)
  await editor.focus()
  await editor.press(selectAllShortcut)
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())))
  await editor.evaluate((element, rangeOffsets) => {
    const lines = Array.from(element.querySelectorAll<HTMLElement>(".cm-line"))
    const locate = (documentOffset: number) => {
      let remaining = documentOffset
      for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
        const line = lines[lineIndex]
        const lineLength = line.textContent?.length ?? 0
        if (remaining <= lineLength) {
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT)
          let textNode = walker.nextNode() as Text | null
          let textOffset = remaining
          while (textNode) {
            if (textOffset <= textNode.data.length) return { node: textNode, offset: textOffset }
            textOffset -= textNode.data.length
            textNode = walker.nextNode() as Text | null
          }
          return { node: line, offset: line.childNodes.length }
        }
        remaining -= lineLength
        if (lineIndex < lines.length - 1) remaining -= 1
      }
      const lastLine = lines.at(-1) ?? element
      return { node: lastLine, offset: lastLine.childNodes.length }
    }
    const start = locate(rangeOffsets.from)
    const end = locate(rangeOffsets.to)
    const selection = window.getSelection()
    if (!selection) throw new Error("document selection is unavailable")
    const range = document.createRange()
    range.setStart(start.node, start.offset)
    range.setEnd(end.node, end.offset)
    selection.removeAllRanges()
    selection.addRange(range)
    document.dispatchEvent(new Event("selectionchange"))
  }, { from, to })
}
