import { expect, test } from "@playwright/test"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

const pageRouteClasses = {
  "about.tsx": "public",
  "admin.tsx": "admin",
  "admin/cloud.tsx": "admin",
  "admin/dashboard.tsx": "admin",
  "admin/editor/[id].tsx": "editor",
  "admin/editor/index.tsx": "editor",
  "admin/editor/new.tsx": "editor",
  "admin/login.tsx": "auth",
  "admin/posts/index.tsx": "admin",
  "admin/profile.tsx": "admin",
  "admin/tools.tsx": "admin",
  "company/index.tsx": "public",
  "download/index.tsx": "public",
  "easysubway/index.tsx": "public",
  "feed.json.tsx": "system",
  "feed.tsx": "system",
  "feed.xml.tsx": "system",
  "llms.txt.tsx": "system",
  "posts/[id].tsx": "public",
  "rss.xml.tsx": "system",
  "series.tsx": "public",
  "sitemap.xml.tsx": "system",
} as const

test("every production GSSP export has one fixed SSR route class", () => {
  const pagesRoot = path.resolve(__dirname, "../../src/pages")
  const findGsspExports = (directory: string, relativeDirectory = ""): string[] =>
    readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const relativePath = path.join(relativeDirectory, entry.name)
      if (entry.isDirectory()) return entry.name === "_qa" ? [] : findGsspExports(path.join(directory, entry.name), relativePath)
      if (!/\.tsx?$/.test(entry.name)) return []
      const source = readFileSync(path.join(directory, entry.name), "utf8")
      return /export const getServerSideProps/.test(source) ? [relativePath] : []
    })
  const exportedGsspFiles = findGsspExports(pagesRoot).sort()

  for (const [relativePath, routeClass] of Object.entries(pageRouteClasses)) {
    const source = readFileSync(path.join(pagesRoot, relativePath), "utf8")
    expect(source).toMatch(new RegExp(`withSsrMetrics(?:<[^>]+>)?\\(\\s*"${routeClass}"`))
  }
  expect(exportedGsspFiles).toEqual(Object.keys(pageRouteClasses).sort())
})
