import type { IncomingMessage, ServerResponse } from "node:http"
import { CONFIG } from "site.config"
import { getPostDetailById } from "src/apis"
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
import type { PostDetail } from "src/types"

type LoadMarkdownPost = (id: string, req: IncomingMessage) => Promise<PostDetail | null>

type PostMarkdownResponderDeps = {
  loadPostById?: LoadMarkdownPost
  now?: () => number
  siteUrl?: string
}

const defaultLoadPostById: LoadMarkdownPost = async (id, req) => {
  const requestId = getRequestIdForRequest(req)
  const clientIp = resolveTrustedClientIp(req)
  const trustedClientIp = isTrustedProxyPeerIp(req.socket?.remoteAddress)

  return runWithSsrApiFetchContext(
    {
      requestId,
      ...(clientIp ? { clientIp } : {}),
      trustedClientIp,
    },
    () => getPostDetailById(id)
  )
}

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

export const createPostMarkdownResponder = ({
  loadPostById = defaultLoadPostById,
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

    if (!isValidPublicPostId(rawId)) {
      sendPlainError(res, 404, "Not Found")
      return
    }

    try {
      const post = await loadPostById(rawId, req)
      if (!isPublicMarkdownPost(post, now())) {
        sendPlainError(res, 404, "Not Found")
        return
      }

      const normalizedSiteUrl = normalizeFeedSiteUrl(siteUrl)
      const canonicalUrl = `${normalizedSiteUrl}${toCanonicalPostPath(post.id)}`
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
