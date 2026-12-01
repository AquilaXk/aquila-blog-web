// 참조 구현: satnaing/astro-paper (MIT, Copyright (c) 2023 Sat Naing) & adityatelange/hugo-PaperMod (MIT)
// 1200x630 기술블로그 동적 OpenGraph PNG 렌더러 (에디토리얼 1px 헤어라인 + TrueType <path> + sharp + SLRU 스캔 내성 캐시)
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

const MAX_PROTECTED_CACHE_ENTRIES = 64
const MAX_PROBATION_CACHE_ENTRIES = 16
const MAX_CONCURRENT_OG_RENDERS = 4
const FONT_REL_PATH = "public/fonts/IBMPlexSansKR-SemiBold.ttf"
const MASCOT_REL_PATH = "public/brand-mascot.d43c0dc3.png"
const MASCOT_SIZE = 40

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
      `<svg width="${MASCOT_SIZE}" height="${MASCOT_SIZE}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${MASCOT_SIZE}" height="${MASCOT_SIZE}" rx="8" ry="8" fill="${colors.light.gray1}"/></svg>`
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

  const cardLeft = 48
  const cardTop = 44
  const cardWidth = 1104
  const cardHeight = 542
  const contentLeft = 104
  const contentRight = 1096
  const maxTextWidth = contentRight - contentLeft

  const kickerLabel = (params.category || "TECH POST").toUpperCase()
  const kickerFontSize = 18
  const kickerTextX = contentLeft + 18
  const kickerPath = font.renderTextToSvgPathD(
    kickerLabel,
    kickerTextX,
    120,
    kickerFontSize,
    1.1
  )

  const singlePassWidth = font.measureTextWidth(params.title, 54, -0.6)
  const titleFontSize = singlePassWidth <= maxTextWidth * 1.85 ? 54 : 46
  const titleLineHeight = titleFontSize === 54 ? 72 : 62
  const titleLines = font.wrapTextLines(params.title, titleFontSize, maxTextWidth, 3, -0.6)
  const firstTitleBaselineY = titleLines.length === 1 ? 256 : titleLines.length === 2 ? 236 : 216

  const titlePaths: string[] = []
  for (let i = 0; i < titleLines.length; i += 1) {
    const lineD = font.renderTextToSvgPathD(
      titleLines[i] ?? "",
      contentLeft,
      firstTitleBaselineY + i * titleLineHeight,
      titleFontSize,
      -0.6
    )
    if (lineD) {
      titlePaths.push(`<path d="${lineD}" fill="${palette.gray12}"/>`)
    }
  }

  let tagsMarkup = ""
  if (params.tags.length > 0) {
    const tagText = params.tags.map((tag) => `#${tag}`).join("   ")
    const clippedTagLine = font.wrapTextLines(tagText, 21, maxTextWidth, 1, 0)[0] ?? ""
    const tagPathD = font.renderTextToSvgPathD(clippedTagLine, contentLeft, 444, 21, 0)
    if (tagPathD) {
      tagsMarkup = `<path d="${tagPathD}" fill="${palette.gray10}"/>`
    }
  }

  const brandNameX = hasMascot ? contentLeft + MASCOT_SIZE + 14 : contentLeft
  const brandNamePath = font.renderTextToSvgPathD(siteTitle, brandNameX, 534, 24, -0.2)
  const domainWidth = font.measureTextWidth(siteDomain, 19, 0)
  const domainPath = font.renderTextToSvgPathD(
    siteDomain,
    Math.max(brandNameX + 220, contentRight - domainWidth),
    533,
    19,
    0
  )

  return [
    `<svg width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" viewBox="0 0 ${OG_IMAGE_WIDTH} ${OG_IMAGE_HEIGHT}" xmlns="http://www.w3.org/2000/svg">`,
    `<defs><clipPath id="og-card-clip"><rect x="${cardLeft}" y="${cardTop}" width="${cardWidth}" height="${cardHeight}" rx="4" ry="4"/></clipPath></defs>`,
    `<rect width="${OG_IMAGE_WIDTH}" height="${OG_IMAGE_HEIGHT}" fill="${editorial.pageBackgroundColor}"/>`,
    `<rect x="${cardLeft}" y="${cardTop}" width="${cardWidth}" height="${cardHeight}" rx="4" ry="4" fill="${editorial.readableSurface}" stroke="${editorial.border}" stroke-width="1"/>`,
    `<rect x="${cardLeft}" y="${cardTop}" width="${cardWidth}" height="3" fill="${editorial.accent}" clip-path="url(#og-card-clip)"/>`,
    `<rect x="${contentLeft}" y="109" width="8" height="8" rx="2" fill="${editorial.accent}"/>`,
    kickerPath ? `<path d="${kickerPath}" fill="${palette.accentLink}"/>` : "",
    `<line x1="${contentLeft}" y1="146" x2="${contentRight}" y2="146" stroke="${editorial.border}" stroke-width="1"/>`,
    titlePaths.join(""),
    tagsMarkup,
    `<line x1="${contentLeft}" y1="480" x2="${contentRight}" y2="480" stroke="${editorial.border}" stroke-width="1"/>`,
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
      pipeline = pipeline.composite([{ input: mascotBuffer, left: 104, top: 506 }])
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
