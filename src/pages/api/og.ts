// 참조 구현: timlrx/tailwind-nextjs-starter-blog (MIT) — 게시물 공유용 동적 OpenGraph 이미지 엔드포인트
import type { NextApiRequest, NextApiResponse } from "next"
import { CONFIG } from "site.config"
import {
  hasCachedOgCard,
  hasInflightOgCard,
  OgRenderBusyError,
  renderOgCardPngBuffer,
} from "src/libs/og/ogCardRenderer.server"
import { parseOgQueryParams } from "src/libs/og/ogUrl"
import {
  MAX_OG_RAW_QUERY_LENGTH,
  validateOgQueryAbuse,
} from "src/libs/og/ogQueryValidation.server"
import { parseIpv6Words } from "src/libs/network/publicHostSafety"
import { resolveTrustedClientIp } from "src/libs/server/backend"

const OG_CACHE_CONTROL = "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400"
// 임의·조정 가능 값: OG 캐시 미스 IP별 분당 요청 상한과 메모리 버킷 수 상한(실측 근거 없음)
const OG_MISS_RATE_WINDOW_MS = 60_000
const OG_MISS_RATE_LIMIT_PER_IP = 12
const OG_RATE_LIMIT_MAX_CLIENTS = 512

type MissBucket = {
  count: number
  windowStartedAt: number
}

const missRateBuckets = new Map<string, MissBucket>()

const canonicalizeRateLimitKey = (rawIp: string): string => {
  const trimmed = rawIp.trim()
  if (!trimmed) return "anonymous"
  if (!trimmed.includes(":")) return trimmed
  const words = parseIpv6Words(trimmed)
  if (!words) return trimmed.toLowerCase()
  return Array.from(words, (w) => w.toString(16).padStart(4, "0")).join(":")
}

const resolveRateLimitClientKey = (req: NextApiRequest): string => {
  const clientIp = resolveTrustedClientIp(req)
  if (clientIp) return canonicalizeRateLimitKey(clientIp)
  const remote = req.socket?.remoteAddress?.trim()
  return canonicalizeRateLimitKey(remote || "")
}

const consumeMissRateBudget = (clientKey: string, now: number): { allowed: boolean; retryAfterSeconds: number } => {
  const existing = missRateBuckets.get(clientKey)
  if (!existing || now - existing.windowStartedAt >= OG_MISS_RATE_WINDOW_MS) {
    if (missRateBuckets.has(clientKey)) {
      missRateBuckets.delete(clientKey)
    } else if (missRateBuckets.size >= OG_RATE_LIMIT_MAX_CLIENTS) {
      const oldestKey = missRateBuckets.keys().next().value
      if (oldestKey !== undefined) {
        missRateBuckets.delete(oldestKey)
      }
    }
    missRateBuckets.set(clientKey, { count: 1, windowStartedAt: now })
    return { allowed: true, retryAfterSeconds: 0 }
  }

  if (existing.count >= OG_MISS_RATE_LIMIT_PER_IP) {
    const remainingMs = Math.max(1000, OG_MISS_RATE_WINDOW_MS - (now - existing.windowStartedAt))
    return { allowed: false, retryAfterSeconds: Math.ceil(remainingMs / 1000) }
  }

  existing.count += 1
  missRateBuckets.delete(clientKey)
  missRateBuckets.set(clientKey, existing)
  return { allowed: true, retryAfterSeconds: 0 }
}

export const resetOgRateLimiterForTest = (): void => {
  missRateBuckets.clear()
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
): Promise<void> {
  const method = req.method?.toUpperCase() ?? ""
  if (method !== "GET" && method !== "HEAD") {
    res.setHeader("Allow", "GET, HEAD")
    res.setHeader("Cache-Control", "no-store")
    res.status(405).json({ error: "Method Not Allowed" })
    return
  }

  const rawUrl = req.url ?? ""
  const queryIndex = rawUrl.indexOf("?")
  const rawQueryLength = queryIndex >= 0 ? rawUrl.length - queryIndex - 1 : 0
  if (rawQueryLength > MAX_OG_RAW_QUERY_LENGTH) {
    res.setHeader("Cache-Control", "no-store")
    res.status(400).json({ error: "Query string exceeds maximum allowed length" })
    return
  }

  const queryAbuseError = validateOgQueryAbuse(req.query)
  if (queryAbuseError) {
    res.setHeader("Cache-Control", "no-store")
    res.status(400).json({ error: queryAbuseError })
    return
  }

  try {
    const params = parseOgQueryParams(req.query, CONFIG.blog.title || "AquilaLog")

    if (!hasCachedOgCard(params) && !hasInflightOgCard(params)) {
      const clientKey = resolveRateLimitClientKey(req)
      const budget = consumeMissRateBudget(clientKey, Date.now())
      if (!budget.allowed) {
        res.setHeader("Cache-Control", "no-store")
        res.setHeader("Retry-After", String(budget.retryAfterSeconds))
        res.status(429).json({ error: "Too Many Requests" })
        return
      }
    }

    const pngBuffer = await renderOgCardPngBuffer(params)

    res.setHeader("Content-Type", "image/png")
    res.setHeader("Content-Length", String(pngBuffer.byteLength))
    res.setHeader("Cache-Control", OG_CACHE_CONTROL)
    res.setHeader("X-Content-Type-Options", "nosniff")
    res.status(200)

    if (method === "HEAD") {
      res.end()
      return
    }

    res.send(pngBuffer)
  } catch (error) {
    res.setHeader("Cache-Control", "no-store")
    if (error instanceof OgRenderBusyError) {
      res.setHeader("Retry-After", "5")
      res.status(503).json({ error: "Renderer busy" })
      return
    }
    res.status(500).json({ error: "Failed to generate OG image" })
  }
}
