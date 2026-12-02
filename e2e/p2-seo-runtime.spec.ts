import { expect, test } from "@playwright/test"
import { CONFIG } from "../site.config"

const COMPANY_HOST = CONFIG.surfaces.company.url.replace(/^https?:\/\//, "")
const PRODUCT_HOST = CONFIG.surfaces.product.url.replace(/^https?:\/\//, "")

test.describe("P2 SEO endpoints, JSON-LD, and conditional KaTeX runtime", () => {
  test("document head exposes RSS and JSON Feed alternates on blog routes and omits them on company route", async ({
    page,
  }) => {
    await page.goto("/", { waitUntil: "domcontentloaded" })
    await expect(page.locator('link[rel="alternate"][type="application/rss+xml"][href="/feed"]')).toHaveCount(1)
    await expect(page.locator('link[rel="alternate"][type="application/feed+json"][href="/feed.json"]')).toHaveCount(1)

    const ldScripts = await page.locator('script[type="application/ld+json"]').allTextContents()
    const parsed = ldScripts.flatMap((raw) => {
      const item = JSON.parse(raw)
      return Array.isArray(item) ? item : [item]
    })
    expect(parsed.some((entry) => entry["@type"] === "WebSite")).toBe(true)

    await page.goto("/company", { waitUntil: "domcontentloaded" })
    await expect(page.locator('link[rel="alternate"][type="application/feed+json"]')).toHaveCount(0)
  })

  test("new syndication and AI discovery routes fail closed cleanly on company/product hosts and invalid IDs", async ({
    request,
  }) => {
    for (const path of ["/rss.xml", "/feed.xml", "/feed.json", "/llms.txt", "/posts/123.md"]) {
      const companyRes = await request.get(path, { headers: { host: COMPANY_HOST } })
      expect(companyRes.status(), `${path} on company host`).toBe(404)

      const productRes = await request.get(path, { headers: { host: PRODUCT_HOST } })
      expect(productRes.status(), `${path} on product host`).toBe(404)
    }

    for (const invalidMdPath of ["/posts/0.md", "/posts/not-a-number.md", "/posts/01.md"]) {
      const invalidRes = await request.get(invalidMdPath)
      expect(invalidRes.status(), invalidMdPath).toBe(404)
    }

    for (const feedPath of ["/rss.xml", "/feed.xml", "/feed.json", "/llms.txt"]) {
      const methodRes = await request.post(feedPath)
      expect(methodRes.status(), `POST ${feedPath}`).toBe(405)
      expect(methodRes.headers()["allow"]).toBe("GET, HEAD")
    }
  })

  test("non-math public home route loads without katex CSS stylesheet or console.error override", async ({
    page,
  }) => {
    const requestedCssUrls: string[] = []
    page.on("response", (response) => {
      const url = response.url()
      if (url.includes(".css")) {
        requestedCssUrls.push(url)
      }
    })

    await page.goto("/", { waitUntil: "networkidle" })
    expect(requestedCssUrls).toEqual([])

    const consoleErrorWasOverridden = await page.evaluate(() => {
      return window.console.error.name === "filteredConsoleError"
    })
    expect(consoleErrorWasOverridden).toBe(false)

    await page.goto("/series", { waitUntil: "domcontentloaded" })
    const seriesLdScripts = await page.locator('script[type="application/ld+json"]').allTextContents()
    const seriesParsed = seriesLdScripts.flatMap((raw) => {
      const item = JSON.parse(raw)
      return Array.isArray(item) ? item : [item]
    })
    expect(seriesParsed.some((entry) => entry["@type"] === "CollectionPage")).toBe(true)
  })

  test("katex stylesheet chunk loads only for post detail documents containing valid math", async ({
    page,
  }) => {
    await page.route("**/member/api/v1/auth/me", async (route) => {
      await route.fulfill({
        status: 401,
        contentType: "application/json",
        body: JSON.stringify({ resultCode: "401-1", msg: "unauthorized" }),
      })
    })
    await page.route("**/post/api/v1/posts/*/hit", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ resultCode: "200-1", msg: "ok", data: { hitCount: 1 } }),
      })
    })

    const mockPostRoute = async (id: number, content: string, publishedAt: string) => {
      await page.route(`**/post/api/v1/posts/${id}`, async (route) => {
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            id,
            createdAt: "2026-10-01T00:00:00Z",
            publishedAt,
            modifiedAt: "2026-10-12T04:05:06Z",
            authorId: 1,
            authorName: "Aquila",
            authorUsername: "aquila",
            title: `Conditional CSS Test ${id}`,
            summary: "Verifies conditional KaTeX CSS loading",
            summarySource: "MANUAL",
            content,
            type: "Post",
            tags: ["Performance"],
            category: ["Web"],
            published: true,
            listed: true,
            likesCount: 0,
            hitCount: 0,
            actorCanModify: false,
            actorCanDelete: false,
          }),
        })
      })
    }

    await mockPostRoute(9915, "## Plain text\n\nPrices are $10 and $20.", "2026-10-08T09:00:00Z")
    await mockPostRoute(9916, "## Math\n\nEuler identity: $e^{i\\pi} + 1 = 0$.", "2026-10-09T09:00:00Z")

    const cssUrls: string[] = []
    page.on("response", (response) => {
      if (response.url().includes(".css")) {
        cssUrls.push(response.url())
      }
    })

    await page.goto("/posts/9915", { waitUntil: "networkidle" })
    await expect(page.getByRole("heading", { name: "Conditional CSS Test 9915" })).toBeVisible()
    expect(cssUrls).toEqual([])

    await page.goto("/posts/9916", { waitUntil: "networkidle" })
    await expect(page.getByRole("heading", { name: "Conditional CSS Test 9916" })).toBeVisible()
    await expect(page.locator(".aq-markdown .katex")).toHaveCount(1)
    expect(cssUrls.length).toBeGreaterThan(0)

    const detailLdScripts = await page.locator('script[type="application/ld+json"]').allTextContents()
    const detailParsed = detailLdScripts.flatMap((raw) => {
      const item = JSON.parse(raw)
      return Array.isArray(item) ? item : [item]
    })
    expect(detailParsed).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          "@type": "BlogPosting",
          datePublished: "2026-10-09T09:00:00.000Z",
        }),
      ])
    )
  })
})
