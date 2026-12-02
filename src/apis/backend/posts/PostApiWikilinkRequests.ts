import type { components } from "@shared/contracts"
import { apiFetch } from "../client"
import { asOpenApiPath } from "../openapiContract"
import { recordRuntimeEndpoint } from "./PostApiRequestModel"

const POSTS_WIKILINK_CATALOG_API_PATH = asOpenApiPath("/post/api/v1/posts/wikilink-catalog")
const POSTS_BACKLINKS_PATH_TEMPLATE = asOpenApiPath("/post/api/v1/posts/{id}/backlinks")
const buildPostBacklinksPath = (postId: string | number) =>
  POSTS_BACKLINKS_PATH_TEMPLATE.replace("{id}", encodeURIComponent(String(postId).trim()))

type PublicWikilinkCatalogResBody = components["schemas"]["PublicWikilinkCatalogResBody"]
type PublicPostBacklinksResBody = components["schemas"]["PublicPostBacklinksResBody"]

export type PublicWikilinkCatalogEntry = {
  id: string
  slug: string
  title: string
  createdAt?: string
}

export type PublicPostBacklinkEntry = {
  id: string
  slug: string
  title: string
  summary: string
  createdAt?: string
  modifiedAt?: string
}

export const getPublicWikilinkCatalogPosts = async (
  signal?: AbortSignal
): Promise<PublicWikilinkCatalogEntry[]> => {
  recordRuntimeEndpoint(POSTS_WIKILINK_CATALOG_API_PATH, "page")
  const response = await apiFetch<PublicWikilinkCatalogResBody>(POSTS_WIKILINK_CATALOG_API_PATH, {
    signal,
  })
  const items = Array.isArray(response?.items) ? response.items : []
  const mapped: PublicWikilinkCatalogEntry[] = []
  for (const item of items) {
    const rawId = item?.id
    const title = typeof item?.title === "string" ? item.title.trim() : ""
    if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId <= 0 || !title) continue
    const id = String(rawId)
    const slug = typeof item.slug === "string" && item.slug.trim() ? item.slug.trim() : ""
    mapped.push({
      id,
      slug,
      title,
      ...(typeof item.createdAt === "string" && item.createdAt.trim()
        ? { createdAt: item.createdAt.trim() }
        : {}),
    })
  }
  return mapped
}

export const getPostBacklinks = async (
  postId: string | number,
  signal?: AbortSignal
): Promise<PublicPostBacklinkEntry[]> => {
  const normalizedId = String(postId).trim()
  if (!normalizedId) return []
  const endpoint = buildPostBacklinksPath(normalizedId)
  recordRuntimeEndpoint(endpoint, "page")
  const response = await apiFetch<PublicPostBacklinksResBody>(endpoint, { signal })
  const items = Array.isArray(response?.items) ? response.items : []
  const mapped: PublicPostBacklinkEntry[] = []
  for (const item of items) {
    const rawId = item?.id
    const title = typeof item?.title === "string" ? item.title.trim() : ""
    if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId <= 0 || !title) continue
    const id = String(rawId)
    const slug = typeof item.slug === "string" && item.slug.trim() ? item.slug.trim() : ""
    mapped.push({
      id,
      slug,
      title,
      summary: typeof item.summary === "string" ? item.summary.trim() : "",
      ...(typeof item.createdAt === "string" && item.createdAt.trim()
        ? { createdAt: item.createdAt.trim() }
        : {}),
      ...(typeof item.modifiedAt === "string" && item.modifiedAt.trim()
        ? { modifiedAt: item.modifiedAt.trim() }
        : {}),
    })
  }
  return mapped
}
