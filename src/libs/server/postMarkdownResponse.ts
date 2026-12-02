import type { IncomingMessage, ServerResponse } from "node:http"
import { CONFIG } from "site.config"
import { getPostDetailById } from "src/apis"
import {
  resolvePostDetailOrRedirectBySlug,
  type ServerSlugLookupResult,
} from "src/libs/server/postSlugLookup"
import { ApiError } from "src/apis/backend/client"
import {
  POST_MARKDOWN_CONTENT_TYPE,
  buildPostMarkdownDocument,
  isPublicMarkdownPost,
  isValidPublicPostId,
} from "src/libs/postMarkdown"
import { isPublicSurfaceHost } from "src/libs/publicSurfaceUrl"
import { normalizeFeedSiteUrl } from "src/libs/rssFeed"
import { runWithSsrApiFetchContext } from "src/libs/server/apiFetchMetrics"
import { isTrustedProxyPeerIp, resolveTrustedClientIp } from "src/libs/server/backend"
import { getRequestIdForRequest } from "src/libs/server/requestId"
import { toCanonicalPostPath } from "src/libs/utils/postPath"
import { isValidCanonicalPostSlug } from "src/libs/utils/postSlugPolicy"
import type { PostDetail } from "src/types"

type LoadMarkdownPost = (id: string, req: IncomingMessage) => Promise<PostDetail | null>
type ResolveMarkdownPostBySlug = (slug: string, req: IncomingMessage) => Promise<ServerSlugLookupResult>

type PostMarkdownResponderDeps = {
  loadPostById?: LoadMarkdownPost
  resolvePostBySlug?: ResolveMarkdownPostBySlug
  now?: () => number
  siteUrl?: string
}

const buildSsrContextFromRequest = (req: IncomingMessage) => {
  const requestId = getRequestIdForRequest(req)
  const clientIp = resolveTrustedClientIp(req)
  const trustedClientIp = isTrustedProxyPeerIp(req.socket?.remoteAddress)
  return {
    requestId,
    ...(clientIp ? { clientIp } : {}),
    trustedClientIp,
  }
}

const defaultLoadPostById: LoadMarkdownPost = async (id, req) =>
  runWithSsrApiFetchContext(buildSsrContextFromRequest(req), () => getPostDetailById(id))

const defaultResolvePostBySlug: ResolveMarkdownPostBySlug = async (slug, req) =>
  runWithSsrApiFetchContext(buildSsrContextFromRequest(req), () => resolvePostDetailOrRedirectBySlug(slug))

const sendPlainError = (
  res: ServerResponse,
  statusCode: number,
  body: string,
  cacheControl = "private, no-store"
) => {
  res.statusCode = statusCode
  res.setHeader("Content-Type", "text/plain; charset=utf-8")
  res.setHeader("Cache-Control", cacheControl)
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Vary", "Host")
  res.end(body)
}

const sendMarkdownRedirect = (res: ServerResponse, targetSlug: string) => {
  const targetLocation = `${toCanonicalPostPath("", targetSlug)}.md`
  res.statusCode = 301
  res.setHeader("Location", targetLocation)
  res.setHeader("Cache-Control", "private, no-store")
  res.setHeader("X-Content-Type-Options", "nosniff")
  res.setHeader("Vary", "Host")
  res.end()
}

export const createPostMarkdownResponder = ({
  loadPostById = defaultLoadPostById,
  resolvePostBySlug = defaultResolvePostBySlug,
  now = Date.now,
  siteUrl = CONFIG.link,
}: PostMarkdownResponderDeps = {}) => {
  return async (rawId: string, req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const requestHost = req.headers?.host
    if (isPublicSurfaceHost("company", requestHost) || isPublicSurfaceHost("product", requestHost)) {
      sendPlainError(res, 404, "Not Found", "no-store")
      return
    }

    const method = (req.method || "GET").toUpperCase()
    if (method !== "GET" && method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD")
      sendPlainError(res, 405, "Method Not Allowed", "no-store")
      return
    }

    const trimmedRaw = typeof rawId === "string" ? rawId.trim() : ""
    const isNumericId = isValidPublicPostId(trimmedRaw)
    const normalizedSlug = isNumericId ? "" : trimmedRaw.normalize("NFC")

    if (!isNumericId && !isValidCanonicalPostSlug(normalizedSlug)) {
      sendPlainError(res, 404, "Not Found")
      return
    }

    try {
      let post: PostDetail | null = null

      if (isNumericId) {
        post = await loadPostById(trimmedRaw, req)
      } else {
        const resolution = await resolvePostBySlug(normalizedSlug, req)
        switch (resolution.kind) {
          case "not_found":
            sendPlainError(res, 404, "Not Found")
            return
          case "redirect":
            if (resolution.targetSlug === normalizedSlug) {
              sendPlainError(res, 404, "Not Found")
              return
            }
            sendMarkdownRedirect(res, resolution.targetSlug)
            return
          case "found":
            post = resolution.post
            break
          default: {
            const _exhaustive: never = resolution
            return _exhaustive
          }
        }
      }

      if (!isPublicMarkdownPost(post, now())) {
        sendPlainError(res, 404, "Not Found")
        return
      }

      const canonicalSlug = (post.slug ?? "").trim().normalize("NFC")
      if (canonicalSlug && (isNumericId || canonicalSlug !== normalizedSlug)) {
        sendMarkdownRedirect(res, canonicalSlug)
        return
      }

      const normalizedSiteUrl = normalizeFeedSiteUrl(siteUrl)
      const canonicalUrl = `${normalizedSiteUrl}${toCanonicalPostPath(post.id, post.slug)}`
      const markdown = buildPostMarkdownDocument(post, normalizedSiteUrl)

      res.statusCode = 200
      res.setHeader("Content-Type", POST_MARKDOWN_CONTENT_TYPE)
      res.setHeader("Cache-Control", "private, no-store")
      res.setHeader("X-Content-Type-Options", "nosniff")
      res.setHeader("Vary", "Host")
      res.setHeader("Link", `<${canonicalUrl}>; rel="canonical"`)
      if (post.listed === false) {
        res.setHeader("X-Robots-Tag", "noindex, nofollow")
      }
      if (method !== "HEAD") {
        res.write(markdown)
      }
      res.end()
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.status === 401 || error.status === 403 || error.status === 404)
      ) {
        sendPlainError(res, 404, "Not Found")
        return
      }
      console.error("[post-markdown] backend lookup failed; returning 503", error)
      res.setHeader("Retry-After", "300")
      sendPlainError(res, 503, "Service Unavailable", "no-store")
    }
  }
}

export const servePostMarkdownResponse = createPostMarkdownResponder()
