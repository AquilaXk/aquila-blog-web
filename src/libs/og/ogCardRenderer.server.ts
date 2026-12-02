// 참조 구현: timlrx/tailwind-nextjs-starter-blog (MIT, Copyright (c) 2021 Timothy Lin)
// 1200x630 기술블로그 동적 OpenGraph PNG 렌더러 (플랫 타이포그래피·1px 헤어라인 + TrueType <path> + sharp + SLRU 스캔 내성 캐시)
import fs from "node:fs"
import path from "node:path"
import sharp from "sharp"
import { CONFIG } from "site.config"
import { colors } from "src/styles/colors"
import { createPublicDesignTokens } from "src/styles/theme"
import {
  OG_IMAGE_HEIGHT,
  OG_IMAGE_WIDTH,
  type OgCardQueryParams,
} from "./ogUrl"
import { TrueTypeOutlineFont } from "./ttfOutlineRenderer"

// 임의·조정 가능 값: OG PNG SLRU 캐시 세그먼트 크기와 동시 sharp 렌더 슬롯(4)이다.
// 벤치마크 근거가 없으므로 Node 프로세스 힙·CPU 한도에 맞춰 조정할 수 있다.
const MAX_PROTECTED_CACHE_ENTRIES = 64
const MAX_PROBATION_CACHE_ENTRIES = 16
const MAX_CONCURRENT_OG_RENDERS = 4
const FONT_REL_PATH = "public/fonts/IBMPlexSansKR-SemiBold.ttf"
const MASCOT_REL_PATH = "public/brand-mascot.d43c0dc3.png"
const MASCOT_SIZE = 44

export class OgRenderBusyError extends Error {
  constructor() {
    super("OG image renderer concurrency limit reached")
    this.name = "OgRenderBusyError"
  }
}

let cachedFont: TrueTypeOutlineFont | null = null
let cachedMascotPngPromise: Promise<Buffer | null> | null = null
const protectedLruCache = new Map<string, Buffer>()
const probationLruCache = new Map<string, Buffer>()
const inflightPngRenders = new Map<string, Promise<Buffer>>()

const resolvePublicAssetPath = (relativeAssetPath: string): string => {
  const cwdCandidate = path.join(process.cwd(), relativeAssetPath)
  if (fs.existsSync(cwdCandidate)) return cwdCandidate
  const fallbackCandidate = path.resolve(__dirname, "../../../../", relativeAssetPath)
  return fallbackCandidate
}

const getOgOutlineFont = (): TrueTypeOutlineFont => {
  if (cachedFont) return cachedFont
  const fontPath = resolvePublicAssetPath(FONT_REL_PATH)
  const rawBytes = fs.readFileSync(fontPath)
  cachedFont = new TrueTypeOutlineFont(rawBytes)
  return cachedFont
}

const getRoundedMascotBuffer = (): Promise<Buffer | null> => {
  if (cachedMascotPngPromise) return cachedMascotPngPromise
  cachedMascotPngPromise = (async () => {
    const mascotPath = resolvePublicAssetPath(MASCOT_REL_PATH)
    if (!fs.existsSync(mascotPath)) return null
    const maskSvg = Buffer.from(
      `<svg width="${MASCOT_SIZE}" height="${MASCOT_SIZE}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${MASCOT_SIZE}" height="${MASCOT_SIZE}" rx="10" ry="10" fill="${colors.light.gray1}"/></svg>`
    )
    return sharp(mascotPath)
      .resize(MASCOT_SIZE, MASCOT_SIZE, { fit: "cover" })
      .composite([{ input: maskSvg, blend: "dest-in" }])
      .png()
      .toBuffer()
  })().catch(() => null)
  return cachedMascotPngPromise
}

const resolveSiteDomainLabel = (): string => {
  try {
    return new URL(CONFIG.link || "https://blog.aquilaxk.site").hostname
  } catch {
    return "blog.aquilaxk.site"
  }
}

export const buildOgCardSvg = (
  params: OgCardQueryParams,
  options: { hasMascotBadge?: boolean; font?: TrueTypeOutlineFont } = {}
): string => {
  const font = options.font ?? getOgOutlineFont()
  const hasMascot = options.hasMascotBadge ?? false
  const palette = colors.light
  const editorial = createPublicDesignTokens("light")

  const siteTitle = (CONFIG.blog.title || "AquilaLog").trim()
  const siteDomain = resolveSiteDomainLabel()

  const contentLeft = 88
  const contentRight = 1112
  const maxTextWidth = contentRight - contentLeft
  const footerDividerY = 486

  const linesAt62 = font.wrapTextLines(params.title, 62, maxTextWidth, 2, -0.8)
  let titleFontSize: number
  let titleTracking: number
  let titleLineHeight: number
  let titleLines: string[]
  if (linesAt62.length <= 1) {
    titleFontSize = 62
    titleTracking = -0.8
    titleLineHeight = 76
    titleLines = linesAt62
  } else {
    const linesAt54 = font.wrapTextLines(params.title, 54, maxTextWidth, 3, -0.6)
    if (linesAt54.length <= 2) {
      titleFontSize = 54
      titleTracking = -0.6
      titleLineHeight = 70
      titleLines = linesAt54
    } else {
      titleFontSize = 46
      titleTracking = -0.6
      titleLineHeight = 60
      titleLines = font.wrapTextLines(params.title, 46, maxTextWidth, 3, -0.6)
    }
  }

  const categoryFontSize = 22
  const categoryLine = params.category
    ? (font.wrapTextLines(params.category, categoryFontSize, maxTextWidth, 1, 0)[0] ?? "")
    : ""
  const hasCategory = Boolean(categoryLine)

  const tagFontSize = 22
  const rawTagText = params.tags.length > 0 ? params.tags.join("   ") : ""
  const tagLine = rawTagText
    ? (font.wrapTextLines(rawTagText, tagFontSize, maxTextWidth, 1, 0)[0] ?? "")
    : ""
  const hasTags = Boolean(tagLine)

  const bandTop = 76
  const bandBottom = footerDividerY - 24
  const capHeight = titleFontSize * 0.72
  const titleBlockHeight = Math.max(0, titleLines.length - 1) * titleLineHeight + capHeight
  const categoryHeight = hasCategory ? categoryFontSize + 24 : 0
  const tagsHeight = hasTags ? 32 + tagFontSize : 0
  const compositeHeight = categoryHeight + titleBlockHeight + tagsHeight
  const groupTop = Math.round(
    bandTop + Math.max(16, (bandBottom - bandTop - compositeHeight) * 0.48)
  )

  const categoryBaselineY = Math.round(groupTop + categoryFontSize * 0.8)
  const categoryPath = hasCategory
    ? font.renderTextToSvgPathD(categoryLine, contentLeft, categoryBaselineY, categoryFontSize, 0)
    : ""

  const firstTitleBaselineY = Math.round(groupTop + categoryHeight + capHeight)
  const lastTitleBaselineY =
    firstTitleBaselineY + Math.max(0, titleLines.length - 1) * titleLineHeight

  const titlePaths: string[] = []
  for (let i = 0; i < titleLines.length; i += 1) {
    const lineD = font.renderTextToSvgPathD(
      titleLines[i] ?? "",
      contentLeft,
      firstTitleBaselineY + i * titleLineHeight,
      titleFontSize,
      titleTracking
    )
    if (lineD) {
      titlePaths.push(`<path d="${lineD}" fill="${palette.gray12}"/>`)
    }
  }

  const tagBaselineY = Math.min(bandBottom - 8, Math.round(lastTitleBaselineY + 48))
  const tagPath = hasTags
    ? font.renderTextToSvgPathD(tagLine, contentLeft, tagBaselineY, tagFontSize, 0)
    : ""

  const brandNameX = hasMascot ? contentLeft + MASCOT_SIZE + 16 : contentLeft
  const brandNamePath = font.renderTextToSvgPathD(siteTitle, brandNameX, 558, 26, -0.2)
  const domainWidth = font.measureTextWidth(siteDomain, 20, 0)
  const domainPath = font.renderTextToSvgPathD(
    siteDomain,
    Math.max(brandNameX + 220, contentRight - domainWidth),
    557,
    20,
    0
  )

  return [
    `<svg width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}" xmlns="http://www.w3.org/2000/svg">`,
    `<rect width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" fill="${editorial.readableSurface}"/>`,
    categoryPath ? `<path d="${categoryPath}" fill="${palette.accentLink}"/>` : "",
    titlePaths.join(""),
    tagPath ? `<path d="${tagPath}" fill="${palette.gray10}"/>` : "",
    `<line x1="${contentLeft}" y1="${footerDividerY}" x2="${contentRight}" y2="${footerDividerY}" stroke="${editorial.border}" stroke-width="1"/>`,
    brandNamePath ? `<path d="${brandNamePath}" fill="${palette.gray12}"/>` : "",
    domainPath ? `<path d="${domainPath}" fill="${palette.gray10}"/>` : "",
    `</svg>`,
  ].join("")
}

const getCacheKey = (params: OgCardQueryParams): string =>
  `${params.title}\0${params.category}\0${params.tags.join(",")}`

const setBoundedLruEntry = (cache: Map<string, Buffer>, key: string, value: Buffer, maxEntries: number) => {
  if (cache.has(key)) {
    cache.delete(key)
  } else if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value
    if (oldestKey !== undefined) {
      cache.delete(oldestKey)
    }
  }
  cache.set(key, value)
}

export const hasCachedOgCard = (params: OgCardQueryParams): boolean => {
  const key = getCacheKey(params)
  return protectedLruCache.has(key) || probationLruCache.has(key)
}

export const hasInflightOgCard = (params: OgCardQueryParams): boolean =>
  inflightPngRenders.has(getCacheKey(params))

export const resetOgCardCacheForTest = (): void => {
  protectedLruCache.clear()
  probationLruCache.clear()
}

export const getOgCardCacheStatsForTest = () => ({
  protectedSize: protectedLruCache.size,
  probationSize: probationLruCache.size,
  protectedKeys: Array.from(protectedLruCache.keys()),
  probationKeys: Array.from(probationLruCache.keys()),
})

export const renderOgCardPngBuffer = async (params: OgCardQueryParams): Promise<Buffer> => {
  const key = getCacheKey(params)

  const protectedHit = protectedLruCache.get(key)
  if (protectedHit) {
    protectedLruCache.delete(key)
    protectedLruCache.set(key, protectedHit)
    return protectedHit
  }

  const probationHit = probationLruCache.get(key)
  if (probationHit) {
    probationLruCache.delete(key)
    setBoundedLruEntry(protectedLruCache, key, probationHit, MAX_PROTECTED_CACHE_ENTRIES)
    return probationHit
  }

  const inflight = inflightPngRenders.get(key)
  if (inflight) {
    return inflight
  }

  if (inflightPngRenders.size >= MAX_CONCURRENT_OG_RENDERS) {
    throw new OgRenderBusyError()
  }

  const renderPromise = (async () => {
    const mascotBuffer = await getRoundedMascotBuffer()
    const svgMarkup = buildOgCardSvg(params, { hasMascotBadge: mascotBuffer !== null })

    let pipeline = sharp(Buffer.from(svgMarkup))
    if (mascotBuffer) {
      pipeline = pipeline.composite([{ input: mascotBuffer, left: 88, top: 526 }])
    }
    const pngBuffer = await pipeline.png({ compressionLevel: 6 }).toBuffer()

    // One-hit queries land in Probation only; Protected hot cards remain immune to scan thrashing.
    setBoundedLruEntry(probationLruCache, key, pngBuffer, MAX_PROBATION_CACHE_ENTRIES)
    return pngBuffer
  })()

  inflightPngRenders.set(key, renderPromise)
  try {
    return await renderPromise
  } finally {
    if (inflightPngRenders.get(key) === renderPromise) {
      inflightPngRenders.delete(key)
    }
  }
}
