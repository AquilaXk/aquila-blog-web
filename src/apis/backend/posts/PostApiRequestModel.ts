import { normalizeKeywordQuery, normalizeTagQuery } from "src/libs/query/normalize"
import { asOpenApiPath } from "../openapiContract"
import type { ExplorePostsParams, FeedSortMode } from "./PostApiDtos"

// 임의·조정 가능 값: 공개 피드 기본 페이지 크기와 클라이언트·SSR 부트스트랩 캐시 TTL/엔트리 상한이다.
export const PAGE_SIZE = 30
export const POSTS_CACHE_TTL_MS = 90_000
export const POSTS_BOOTSTRAP_SSR_CACHE_TTL_MS = 60_000
export const POSTS_BOOTSTRAP_SSR_CACHE_MAX_ENTRIES = 6
export const isServerRuntime = typeof window === "undefined"

export const POSTS_TAGS_API_PATH = asOpenApiPath("/post/api/v1/posts/tags")
export const POSTS_SITEMAP_API_PATH = asOpenApiPath("/post/api/v1/posts/sitemap")
export const POSTS_WIKILINK_CATALOG_API_PATH = asOpenApiPath("/post/api/v1/posts/wikilink-catalog")

// 근거·제약 고정 값: 백엔드 공개 사이트맵 조회 상한(`MAX_SITEMAP_LIMIT = 10_000`)과 맞춘 계약 상한이다.
export const SITEMAP_API_MAX_LIMIT = 10_000

const POSTS_EXPLORE_API_PATH = asOpenApiPath("/post/api/v1/posts/explore")
const POSTS_SEARCH_API_PATH = asOpenApiPath("/post/api/v1/posts/search")
const POSTS_FEED_API_PATH = asOpenApiPath("/post/api/v1/posts/feed")
const POSTS_FEED_CURSOR_API_PATH = asOpenApiPath("/post/api/v1/posts/feed/cursor")
const POSTS_EXPLORE_CURSOR_API_PATH = asOpenApiPath("/post/api/v1/posts/explore/cursor")
const POSTS_RELATED_AUTHOR_API_PATH = "/post/api/v1/posts/related/author"
const POSTS_BOOTSTRAP_API_PATH = "/post/api/v1/posts/bootstrap"
const POSTS_ENDPOINT_TRACE_KEY = "posts:runtime-endpoints:v1"
const POSTS_ENDPOINT_TRACE_MAX = 60

export const isAbortError = (error: unknown): boolean => error instanceof Error && error.name === "AbortError"

export const getFreshServerSnapshot = <T>(
  cache: Map<string, { value: T; cachedAt: number }>,
  key: string,
  ttlMs: number
): T | null => {
  if (!isServerRuntime) return null
  const cached = cache.get(key)
  if (!cached) return null
  if (Date.now() - cached.cachedAt > ttlMs) {
    cache.delete(key)
    return null
  }
  return cached.value
}

export const setServerSnapshot = <T>(
  cache: Map<string, { value: T; cachedAt: number }>,
  key: string,
  value: T,
  maxEntries: number
) => {
  cache.set(key, { value, cachedAt: Date.now() })
  if (cache.size <= maxEntries) return
  const oldestKey = cache.keys().next().value
  if (oldestKey) cache.delete(oldestKey)
}

export const recordRuntimeEndpoint = (path: string, paginationMode: "page" | "cursor") => {
  if (isServerRuntime) return
  const now = new Date().toISOString()
  const entry = `${now} ${paginationMode.toUpperCase()} ${path}`
  const traceWindow = window as Window & {
    __aqPostEndpointTrace?: string[]
  }

  try {
    const raw = window.sessionStorage.getItem(POSTS_ENDPOINT_TRACE_KEY)
    const parsed = raw ? (JSON.parse(raw) as string[]) : []
    const next = [...parsed, entry].slice(-POSTS_ENDPOINT_TRACE_MAX)
    window.sessionStorage.setItem(POSTS_ENDPOINT_TRACE_KEY, JSON.stringify(next))
    traceWindow.__aqPostEndpointTrace = next
  } catch {}

  if (paginationMode === "cursor") {
    console.info("[posts-runtime-endpoint] cursor endpoint detected", path)
  }
}

const toSortParam = (order: "asc" | "desc" = "desc", sortMode: FeedSortMode = "latest") => {
  if (sortMode === "views") return "HIT_COUNT"
  if (sortMode === "likes") return "LIKES_COUNT"
  return order === "asc" ? "CREATED_AT_ASC" : "CREATED_AT"
}

export const toValidPage = (page: number | undefined) => {
  if (!Number.isFinite(page)) return 1
  return Math.max(1, Math.trunc(page || 1))
}

export const toValidPageSize = (pageSize: number | undefined) => {
  if (!Number.isFinite(pageSize)) return PAGE_SIZE
  return Math.min(30, Math.max(1, Math.trunc(pageSize || PAGE_SIZE)))
}

export const buildExplorePath = ({
  kw = "",
  tag = "",
  order = "desc",
  sortMode = "latest",
  page = 1,
  pageSize = PAGE_SIZE,
}: ExplorePostsParams) => {
  const normalizedKw = normalizeKeywordQuery(kw)
  const normalizedTag = normalizeTagQuery(tag)
  const params = new URLSearchParams()
  params.set("kw", normalizedKw)
  params.set("tag", normalizedTag)
  params.set("sort", toSortParam(order, sortMode))
  params.set("page", String(toValidPage(page)))
  params.set("pageSize", String(toValidPageSize(pageSize)))
  return `${POSTS_EXPLORE_API_PATH}?${params.toString()}`
}

export const buildSearchPath = ({
  kw = "",
  order = "desc",
  sortMode = "latest",
  page = 1,
  pageSize = PAGE_SIZE,
}: ExplorePostsParams) => {
  const normalizedKw = normalizeKeywordQuery(kw)
  const params = new URLSearchParams()
  params.set("kw", normalizedKw)
  params.set("sort", toSortParam(order, sortMode))
  params.set("page", String(toValidPage(page)))
  params.set("pageSize", String(toValidPageSize(pageSize)))
  return `${POSTS_SEARCH_API_PATH}?${params.toString()}`
}

export const buildFeedPath = ({
  order = "desc",
  sortMode = "latest",
  page = 1,
  pageSize = PAGE_SIZE,
}: Pick<ExplorePostsParams, "order" | "sortMode" | "page" | "pageSize">) => {
  const params = new URLSearchParams()
  params.set("sort", toSortParam(order, sortMode))
  params.set("page", String(toValidPage(page)))
  params.set("pageSize", String(toValidPageSize(pageSize)))
  return `${POSTS_FEED_API_PATH}?${params.toString()}`
}

export const buildFeedCursorPath = ({
  order = "desc",
  sortMode = "latest",
  pageSize = PAGE_SIZE,
  cursor,
}: {
  order?: "asc" | "desc"
  sortMode?: FeedSortMode
  pageSize?: number
  cursor?: string
}) => {
  const params = new URLSearchParams()
  params.set("sort", toSortParam(order, sortMode))
  params.set("pageSize", String(toValidPageSize(pageSize)))
  if (cursor && cursor.trim()) {
    params.set("cursor", cursor.trim())
  }
  return `${POSTS_FEED_CURSOR_API_PATH}?${params.toString()}`
}

export const buildExploreCursorPath = ({
  tag = "",
  order = "desc",
  sortMode = "latest",
  pageSize = PAGE_SIZE,
  cursor,
}: {
  tag?: string
  order?: "asc" | "desc"
  sortMode?: FeedSortMode
  pageSize?: number
  cursor?: string
}) => {
  const normalizedTag = normalizeTagQuery(tag)
  const params = new URLSearchParams()
  params.set("tag", normalizedTag)
  params.set("sort", toSortParam(order, sortMode))
  params.set("pageSize", String(toValidPageSize(pageSize)))
  if (cursor && cursor.trim()) {
    params.set("cursor", cursor.trim())
  }
  return `${POSTS_EXPLORE_CURSOR_API_PATH}?${params.toString()}`
}

export const buildBootstrapPath = ({
  tag = "",
  order = "desc",
  sortMode = "latest",
  pageSize = PAGE_SIZE,
}: {
  tag?: string
  order?: "asc" | "desc"
  sortMode?: FeedSortMode
  pageSize?: number
}) => {
  const normalizedTag = normalizeTagQuery(tag)
  const params = new URLSearchParams()
  params.set("tag", normalizedTag)
  params.set("sort", toSortParam(order, sortMode))
  params.set("pageSize", String(toValidPageSize(pageSize)))
  return `${POSTS_BOOTSTRAP_API_PATH}?${params.toString()}`
}

export const buildRelatedByAuthorPath = ({
  authorId,
  excludePostId,
  limit,
}: {
  authorId: number
  excludePostId?: number
  limit: number
}) => {
  const params = new URLSearchParams()
  params.set("authorId", String(authorId))
  params.set("limit", String(limit))
  if (typeof excludePostId === "number" && Number.isFinite(excludePostId) && excludePostId > 0) {
    params.set("excludePostId", String(Math.trunc(excludePostId)))
  }
  return `${POSTS_RELATED_AUTHOR_API_PATH}?${params.toString()}`
}

export const buildSitemapPostsPath = (limit = SITEMAP_API_MAX_LIMIT) => {
  const safeLimit = Number.isFinite(limit)
    ? Math.min(SITEMAP_API_MAX_LIMIT, Math.max(1, Math.trunc(limit)))
    : SITEMAP_API_MAX_LIMIT
  return `${POSTS_SITEMAP_API_PATH}?limit=${safeLimit}`
}

const POSTS_BACKLINKS_PATH_TEMPLATE = asOpenApiPath("/post/api/v1/posts/{id}/backlinks")
const POSTS_SERIES_PATH_TEMPLATE = asOpenApiPath("/post/api/v1/posts/{id}/series")

export const buildPostBacklinksPath = (postId: string | number) =>
  POSTS_BACKLINKS_PATH_TEMPLATE.replace("{id}", encodeURIComponent(String(postId).trim()))

export const buildPostSeriesPath = (postId: string | number) =>
  POSTS_SERIES_PATH_TEMPLATE.replace("{id}", encodeURIComponent(String(postId).trim()))
