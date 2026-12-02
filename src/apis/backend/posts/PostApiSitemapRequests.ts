import type { components } from "@shared/contracts"
import type { TPost } from "src/types"
import { apiFetch } from "../client"
import { asOpenApiPath } from "../openapiContract"
import { recordRuntimeEndpoint } from "./PostApiRequestModel"

const POSTS_SITEMAP_API_PATH = asOpenApiPath("/post/api/v1/posts/sitemap")

// 근거·제약 고정 값: 백엔드 공개 사이트맵 조회 상한(`MAX_SITEMAP_LIMIT = 10_000`)과 맞춘 계약 상한이다.
export const SITEMAP_API_MAX_LIMIT = 10_000

const buildSitemapPostsPath = (limit = SITEMAP_API_MAX_LIMIT, cursor?: string) => {
  const safeLimit = Number.isFinite(limit)
    ? Math.min(SITEMAP_API_MAX_LIMIT, Math.max(1, Math.trunc(limit)))
    : SITEMAP_API_MAX_LIMIT
  const params = new URLSearchParams()
  params.set("limit", String(safeLimit))
  if (typeof cursor === "string" && cursor.trim().length > 0) {
    params.set("cursor", cursor.trim())
  }
  return `${POSTS_SITEMAP_API_PATH}?${params.toString()}`
}

type PublicSitemapPostsResBody = components["schemas"]["PublicSitemapPostsResBody"]

export type PublicSitemapPostsPage = {
  posts: TPost[]
  hasNext: boolean
  hasExplicitHasNext: boolean
  nextCursor: string | null
}

export const getPublicSitemapPostsPage = async ({
  limit = SITEMAP_API_MAX_LIMIT,
  cursor,
  signal,
}: {
  limit?: number
  cursor?: string
  signal?: AbortSignal
} = {}): Promise<PublicSitemapPostsPage> => {
  const endpoint = buildSitemapPostsPath(limit, cursor)
  recordRuntimeEndpoint(endpoint, cursor ? "cursor" : "page")
  const response = await apiFetch<PublicSitemapPostsResBody>(endpoint, { signal })
  const items = Array.isArray(response?.items) ? response.items : []
  const mapped: TPost[] = []

  for (const item of items) {
    const rawId = item?.id
    if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId <= 0) continue
    const id = String(rawId)
    const slug = typeof item.slug === "string" && item.slug.trim() ? item.slug.trim() : ""
    const createdAt = typeof item.createdAt === "string" && item.createdAt.trim() ? item.createdAt.trim() : undefined
    const modifiedAt = typeof item.modifiedAt === "string" && item.modifiedAt.trim() ? item.modifiedAt.trim() : createdAt
    const publishedAt =
      typeof item.publishedAt === "string" && item.publishedAt.trim() ? item.publishedAt.trim() : undefined
    mapped.push({
      id,
      slug,
      title: "",
      type: ["Post"],
      status: ["Public"],
      published: true,
      listed: true,
      createdAt,
      modifiedAt,
      ...(publishedAt ? { publishedAt } : {}),
      createdTime: createdAt,
      modifiedTime: modifiedAt,
      date: createdAt ? { start_date: createdAt } : undefined,
      fullWidth: false,
    })
  }

  const nextCursor =
    typeof response?.nextCursor === "string" && response.nextCursor.trim().length > 0
      ? response.nextCursor.trim()
      : null
  const hasExplicitHasNext = typeof response?.hasNext === "boolean"
  const hasNext = response?.hasNext === true && nextCursor !== null

  return {
    posts: mapped,
    hasNext,
    hasExplicitHasNext,
    nextCursor,
  }
}

export const getPublicSitemapPosts = async ({
  limit = SITEMAP_API_MAX_LIMIT,
  cursor,
  signal,
}: {
  limit?: number
  cursor?: string
  signal?: AbortSignal
} = {}): Promise<TPost[]> => {
  const page = await getPublicSitemapPostsPage({ limit, cursor, signal })
  return page.posts
}
