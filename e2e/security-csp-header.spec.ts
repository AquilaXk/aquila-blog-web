import { expect, test } from "@playwright/test"

type NextHeader = {
  key: string
  value: string
}

type NextHeaderRule = {
  source: string
  headers: NextHeader[]
}

type NextConfig = {
  headers: () => Promise<NextHeaderRule[]>
  images?: {
    remotePatterns?: Array<{
      protocol?: string
      hostname?: string
    }>
  }
}

const externalPlaceholderHosts = [
  ["placehold", "co"],
  ["via", "placeholder", "com"],
  [["pic", "sum"].join(""), "photos"],
  [["dummy", "image"].join(""), "com"],
  ["source", "unsplash", "com"],
  ["place", "kitten", "com"],
  ["lorem", "flickr", "com"],
].map((parts) => parts.join("."))

const nextImageHostPatternTokens = (host: string) => [host, `*.${host}`, `**.${host}`]

const getNextConfig = async () => {
  const nextConfigModule = await import("../next.config.js")
  return nextConfigModule.default as NextConfig
}

const getSecurityHeaders = async () => {
  const nextConfig = await getNextConfig()
  const rules = await nextConfig.headers()
  const globalRule = rules.find((rule) => rule.source === "/:path*")
  expect(globalRule).toBeTruthy()
  return globalRule?.headers ?? []
}

const findHeaderValue = async (headerName: string) => {
  const headers = await getSecurityHeaders()
  return headers.find((header) => header.key.toLowerCase() === headerName.toLowerCase())?.value
}

const getHeaderValue = async (headerName: string) => {
  const value = await findHeaderValue(headerName)
  expect(value).toBeTruthy()
  return value ?? ""
}

const getCspHeader = async () => getHeaderValue("content-security-policy")

const hasScriptHashOrNonce = (scriptSrc: string[] | undefined) =>
  (scriptSrc ?? []).some(
    (source) => source.startsWith("'sha256-") || source.startsWith("'nonce-"),
  )

const parseCspDirectives = (csp: string) => {
  const directives = new Map<string, string[]>()

  for (const rawDirective of csp.split(";")) {
    const parts = rawDirective.trim().split(/\s+/).filter(Boolean)
    const [name, ...sources] = parts
    if (!name) continue
    directives.set(name, sources)
  }

  return directives
}

test.describe("frontend security headers", () => {
  test("CSP declares script style image connect and font boundaries", async () => {
    const enforceCsp = await getCspHeader()
    const reportOnlyCsp = await findHeaderValue("content-security-policy-report-only")
    const directives = parseCspDirectives(enforceCsp)

    expect(reportOnlyCsp).toBeUndefined()
    expect(directives.get("default-src")).toEqual(["'self'"])
    expect(directives.get("script-src")).toEqual(expect.arrayContaining(["'self'"]))
    expect(directives.get("script-src")?.join(" ")).not.toMatch(/vercel|googletagmanager|google-analytics/i)
    expect(directives.get("script-src")).not.toContain("'unsafe-inline'")
    expect(hasScriptHashOrNonce(directives.get("script-src"))).toBe(true)
    // Emotion critical/runtime styles still require style-src unsafe-inline.
    expect(directives.get("style-src")).toEqual(expect.arrayContaining(["'self'", "'unsafe-inline'"]))
    const imgSrc = directives.get("img-src") ?? []
    expect(imgSrc).toEqual(
      expect.arrayContaining([
        "'self'",
        "data:",
        "blob:",
        "https://*.aquilaxk.site",
        "https://avatars.githubusercontent.com",
      ]),
    )
    expect(imgSrc).not.toContain("https:")
    expect(imgSrc).not.toContain("http:")
    expect(imgSrc).not.toContain("https://s3-us-west-2.amazonaws.com")
    const allowedStaticImgSources = new Set([
      "'self'",
      "data:",
      "blob:",
      "https://*.aquilaxk.site",
      "https://lh5.googleusercontent.com",
      "https://avatars.githubusercontent.com",
    ])
    const configuredImgOrigins = new Set(
      [
        process.env.NEXT_PUBLIC_SITE_URL,
        process.env.NEXT_PUBLIC_BACKEND_URL,
        process.env.NEXT_PUBLIC_MONITORING_EMBED_URL,
        process.env.NEXT_PUBLIC_GRAFANA_EMBED_URL,
        process.env.NEXT_PUBLIC_LOGS_EMBED_URL,
        process.env.NEXT_PUBLIC_GRAFANA_LOGS_EMBED_URL,
        process.env.NEXT_PUBLIC_PROMETHEUS_URL,
        process.env.UPTIME_KUMA_PROXY_ORIGIN,
      ]
        .filter((value): value is string => Boolean(value?.trim()))
        .map((value) => new URL(value).origin),
    )
    for (const source of imgSrc) {
      const isLocalDevOrigin = source === "http://localhost:8080" || source === "http://127.0.0.1:8080"
      expect(
        allowedStaticImgSources.has(source) || configuredImgOrigins.has(source) || isLocalDevOrigin,
        `unexpected img-src host: ${source}`,
      ).toBe(true)
    }
    expect(directives.get("connect-src")).toEqual(
      expect.arrayContaining([
        "'self'",
        "https://*.aquilaxk.site",
      ]),
    )
    expect(directives.get("connect-src")?.join(" ")).not.toMatch(/vercel|google-analytics|googletagmanager/i)
    expect(directives.get("font-src")).toEqual(expect.arrayContaining(["'self'", "data:"]))
    expect(directives.get("media-src")).toEqual(
      expect.arrayContaining(["'self'", "blob:", "https://*.aquilaxk.site"]),
    )
    expect(directives.get("object-src")).toEqual(["'none'"])
    expect(directives.get("base-uri")).toEqual(["'self'"])
    expect(directives.get("frame-ancestors")).toEqual(["'self'"])
    expect(directives.get("upgrade-insecure-requests")).toEqual([])
  })

  test("Next image config does not explicitly optimize external placeholder providers", async () => {
    const nextConfig = await getNextConfig()
    const remoteHosts = (nextConfig.images?.remotePatterns ?? [])
      .map((pattern) => pattern.hostname)
      .filter(Boolean)

    for (const host of externalPlaceholderHosts) {
      for (const blockedPattern of nextImageHostPatternTokens(host)) {
        expect(remoteHosts).not.toContain(blockedPattern)
      }
    }
  })

  test("CSP connect-src keeps documented local backend fallback available in development", async () => {
    const previousNodeEnv = Object.getOwnPropertyDescriptor(process.env, "NODE_ENV")
    const previousBackendUrl = process.env.NEXT_PUBLIC_BACKEND_URL

    Object.defineProperty(process.env, "NODE_ENV", {
      configurable: true,
      enumerable: true,
      value: "development",
      writable: true,
    })
    delete process.env.NEXT_PUBLIC_BACKEND_URL

    try {
      const directives = parseCspDirectives(await getCspHeader())

      expect(directives.get("connect-src")).toEqual(
        expect.arrayContaining(["http://localhost:8080", "http://127.0.0.1:8080"]),
      )
    } finally {
      if (previousNodeEnv === undefined) Reflect.deleteProperty(process.env, "NODE_ENV")
      else Object.defineProperty(process.env, "NODE_ENV", previousNodeEnv)

      if (previousBackendUrl === undefined) delete process.env.NEXT_PUBLIC_BACKEND_URL
      else process.env.NEXT_PUBLIC_BACKEND_URL = previousBackendUrl
    }
  })

  test("CSP frame-src keeps supported markdown embed preview providers available", async () => {
    const directives = parseCspDirectives(await getCspHeader())

    expect(directives.get("frame-src")).toEqual(
      expect.arrayContaining([
        "'self'",
        "https://www.youtube.com",
        "https://player.vimeo.com",
        "https://www.loom.com",
        "https://www.figma.com",
        "https://codepen.io",
        "https://codesandbox.io",
      ]),
    )
  })

  test("CSP includes configured runtime origins without duplicating full URLs", async () => {
    const previousBackendUrl = process.env.NEXT_PUBLIC_BACKEND_URL
    const previousMonitoringUrl = process.env.NEXT_PUBLIC_MONITORING_EMBED_URL

    process.env.NEXT_PUBLIC_BACKEND_URL = "https://api.example.com/member/api/v1"
    process.env.NEXT_PUBLIC_MONITORING_EMBED_URL = "https://grafana.example.com/d/live?kiosk=1"

    try {
      const directives = parseCspDirectives(await getCspHeader())

      expect(directives.get("connect-src")).toEqual(
        expect.arrayContaining(["https://api.example.com", "https://grafana.example.com"]),
      )
      expect(directives.get("frame-src")).toEqual(
        expect.arrayContaining(["'self'", "https://grafana.example.com"]),
      )
      expect(directives.get("connect-src")).not.toContain("https://api.example.com/member/api/v1")
      expect(directives.get("frame-src")).not.toContain("https://grafana.example.com/d/live?kiosk=1")
    } finally {
      if (previousBackendUrl === undefined) delete process.env.NEXT_PUBLIC_BACKEND_URL
      else process.env.NEXT_PUBLIC_BACKEND_URL = previousBackendUrl

      if (previousMonitoringUrl === undefined) delete process.env.NEXT_PUBLIC_MONITORING_EMBED_URL
      else process.env.NEXT_PUBLIC_MONITORING_EMBED_URL = previousMonitoringUrl
    }
  })
})
