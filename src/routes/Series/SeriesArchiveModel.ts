import { ApiError } from "src/apis/backend/client"
import { getFeedPostsPage } from "src/apis/backend/posts/PostApiRequests"
import type { ExplorePostsPage } from "src/apis/backend/posts/PostApiDtos"
import {
  getPublicSeriesArchive,
  type PublicSeriesArchiveResponse,
} from "src/apis/backend/posts/PostApiSeriesArchiveRequests"
import { splitCategoryDisplay } from "src/libs/utils"
import type { TPost } from "src/types"

export const SERIES_ARCHIVE_MAX_PAGES = 20
export const SERIES_ARCHIVE_PAGE_SIZE = 30
const SERIES_ARCHIVE_MAX_TAGS = 3

const KO_COLLATOR = new Intl.Collator("ko")

export type SeriesArchiveItem = {
  id: string
  slug?: string
  title: string
  summary: string
  seriesOrder: number | null
  createdAt: string
  modifiedAt: string
}

export type SeriesArchiveGroup = {
  name: string
  anchorId: string
  postCount: number
  latestUpdatedAt: string
  tags: string[]
  items: SeriesArchiveItem[]
}

export type SeriesFeedPageLoader = (params: {
  order?: "asc" | "desc"
  page?: number
  pageSize?: number
  signal?: AbortSignal
}) => Promise<ExplorePostsPage>

const toTimestamp = (value: string | undefined): number => {
  if (!value) return 0
  const parsed = Date.parse(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const isPublicListedPost = (post: TPost): boolean => {
  if (post.published === false || post.listed === false) return false
  if (post.status?.includes("Private") || post.status?.includes("PublicOnDetail")) return false
  return true
}

const compareSeriesItems = (a: SeriesArchiveItem, b: SeriesArchiveItem): number => {
  const aHasOrder = typeof a.seriesOrder === "number" && a.seriesOrder >= 1
  const bHasOrder = typeof b.seriesOrder === "number" && b.seriesOrder >= 1
  if (aHasOrder && bHasOrder && a.seriesOrder !== b.seriesOrder) {
    return (a.seriesOrder as number) - (b.seriesOrder as number)
  }
  if (aHasOrder !== bHasOrder) {
    return aHasOrder ? -1 : 1
  }
  const timeDiff = toTimestamp(a.createdAt) - toTimestamp(b.createdAt)
  if (timeDiff !== 0) return timeDiff
  const aId = Number(a.id)
  const bId = Number(b.id)
  if (Number.isFinite(aId) && Number.isFinite(bId) && aId !== bId) {
    return aId - bId
  }
  return a.id.localeCompare(b.id)
}

export const buildSeriesArchiveGroups = (posts: readonly TPost[]): SeriesArchiveGroup[] => {
  const seenPostIds = new Set<string>()
  const buckets = new Map<
    string,
    {
      items: SeriesArchiveItem[]
      tagCounts: Map<string, number>
      latestTimestamp: number
      latestUpdatedAt: string
    }
  >()

  for (let i = 0; i < posts.length; i += 1) {
    const post = posts[i]
    if (!post || !isPublicListedPost(post)) continue
    const id = String(post.id ?? "").trim()
    const seriesName = typeof post.seriesName === "string" ? post.seriesName.trim() : ""
    if (!id || !seriesName || seenPostIds.has(id)) continue
    seenPostIds.add(id)

    let bucket = buckets.get(seriesName)
    if (!bucket) {
      bucket = {
        items: [],
        tagCounts: new Map<string, number>(),
        latestTimestamp: 0,
        latestUpdatedAt: "",
      }
      buckets.set(seriesName, bucket)
    }

    const createdAt = post.createdAt || post.createdTime || post.date?.start_date || ""
    const modifiedAt = post.modifiedAt || post.modifiedTime || createdAt
    const order =
      typeof post.seriesOrder === "number" &&
      Number.isInteger(post.seriesOrder) &&
      post.seriesOrder >= 1
        ? post.seriesOrder
        : null

    const slug = typeof post.slug === "string" && post.slug.trim() ? post.slug.trim() : undefined

    bucket.items.push({
      id,
      slug,
      title: post.title?.trim() || id,
      summary: post.summary?.trim() || "",
      seriesOrder: order,
      createdAt,
      modifiedAt,
    })

    const effectiveUpdatedAt = modifiedAt || createdAt
    const updatedTs = toTimestamp(effectiveUpdatedAt)
    if (updatedTs >= bucket.latestTimestamp && effectiveUpdatedAt) {
      bucket.latestTimestamp = updatedTs
      bucket.latestUpdatedAt = effectiveUpdatedAt
    }

    if (Array.isArray(post.tags)) {
      for (const rawTag of post.tags) {
        const trimmed = rawTag?.trim()
        if (!trimmed || trimmed.toLowerCase() === "pinned") continue
        const label = splitCategoryDisplay(trimmed).label.trim()
        if (!label || label.toLowerCase() === "pinned") continue
        bucket.tagCounts.set(label, (bucket.tagCounts.get(label) ?? 0) + 1)
      }
    }
  }

  const groups: SeriesArchiveGroup[] = []
  for (const [name, bucket] of buckets.entries()) {
    bucket.items.sort(compareSeriesItems)
    const topTags = Array.from(bucket.tagCounts.entries())
      .sort((a, b) => (b[1] !== a[1] ? b[1] - a[1] : KO_COLLATOR.compare(a[0], b[0])))
      .slice(0, SERIES_ARCHIVE_MAX_TAGS)
      .map(([tag]) => tag)

    groups.push({
      name,
      anchorId: encodeURIComponent(name),
      postCount: bucket.items.length,
      latestUpdatedAt: bucket.latestUpdatedAt,
      tags: topTags,
      items: bucket.items,
    })
  }

  groups.sort((a, b) => {
    const timeDiff = toTimestamp(b.latestUpdatedAt) - toTimestamp(a.latestUpdatedAt)
    if (timeDiff !== 0) return timeDiff
    if (b.postCount !== a.postCount) return b.postCount - a.postCount
    return KO_COLLATOR.compare(a.name, b.name)
  })

  return groups
}

export const collectPublicSeriesPosts = async (
  loadPage: SeriesFeedPageLoader = getFeedPostsPage,
  signal?: AbortSignal
): Promise<TPost[]> => {
  const posts: TPost[] = []
  const seenIds = new Set<string>()

  for (let page = 1; page <= SERIES_ARCHIVE_MAX_PAGES; page += 1) {
    const result = await loadPage({
      order: "desc",
      page,
      pageSize: SERIES_ARCHIVE_PAGE_SIZE,
      signal,
    })

    let addedInPage = 0
    for (const post of result.posts) {
      const id = String(post.id ?? "").trim()
      if (!id || seenIds.has(id)) continue
      seenIds.add(id)
      posts.push(post)
      addedInPage += 1
    }

    if (result.posts.length === 0 || addedInPage === 0) break

    const pageSize = Math.max(1, result.pageSize || SERIES_ARCHIVE_PAGE_SIZE)
    const totalCount = Number.isFinite(result.totalCount) ? Math.max(0, result.totalCount) : 0
    const hasMore = result.hasNext === true || page * pageSize < totalCount
    if (!hasMore) break
  }

  return posts
}

export type SeriesArchiveLoader = (signal?: AbortSignal) => Promise<PublicSeriesArchiveResponse>

const isRollingDeployMissingSeriesEndpoint = (error: unknown): boolean =>
  error instanceof ApiError && (error.status === 404 || error.status === 405 || error.status === 501)

const normalizeSeriesArchiveTags = (rawTags: readonly string[] | undefined): string[] => {
  if (!Array.isArray(rawTags) || rawTags.length === 0) return []
  const seen = new Set<string>()
  const tags: string[] = []
  for (const rawTag of rawTags) {
    const trimmed = typeof rawTag === "string" ? rawTag.trim() : ""
    if (!trimmed || trimmed.toLowerCase() === "pinned") continue
    const label = splitCategoryDisplay(trimmed).label.trim()
    if (!label || label.toLowerCase() === "pinned" || seen.has(label)) continue
    seen.add(label)
    tags.push(label)
    if (tags.length >= SERIES_ARCHIVE_MAX_TAGS) break
  }
  return tags
}

export const mapPublicSeriesArchiveGroups = (
  response: PublicSeriesArchiveResponse
): SeriesArchiveGroup[] => {
  const rawGroups = Array.isArray(response?.series) ? response.series : []
  const seenNames = new Set<string>()
  const groups: SeriesArchiveGroup[] = []

  for (const rawGroup of rawGroups) {
    const name = typeof rawGroup?.seriesName === "string" ? rawGroup.seriesName.trim() : ""
    if (!name || seenNames.has(name)) continue
    seenNames.add(name)

    const rawItems = Array.isArray(rawGroup.items) ? rawGroup.items : []
    const seenIds = new Set<string>()
    const items: SeriesArchiveItem[] = []
    let latestUpdatedTs = toTimestamp(rawGroup.latestUpdatedAt)
    let latestUpdatedAt = typeof rawGroup.latestUpdatedAt === "string" ? rawGroup.latestUpdatedAt.trim() : ""

    for (const rawItem of rawItems) {
      const rawId = rawItem?.id
      if (typeof rawId !== "number" || !Number.isInteger(rawId) || rawId <= 0) continue
      const id = String(rawId)
      if (seenIds.has(id)) continue
      seenIds.add(id)

      const createdAt =
        typeof rawItem.createdAt === "string" && rawItem.createdAt.trim()
          ? rawItem.createdAt.trim()
          : typeof rawItem.publishedAt === "string" && rawItem.publishedAt.trim()
            ? rawItem.publishedAt.trim()
            : ""
      const modifiedAt =
        typeof rawItem.modifiedAt === "string" && rawItem.modifiedAt.trim()
          ? rawItem.modifiedAt.trim()
          : createdAt
      const seriesOrder =
        typeof rawItem.seriesOrder === "number" &&
        Number.isInteger(rawItem.seriesOrder) &&
        rawItem.seriesOrder >= 1
          ? rawItem.seriesOrder
          : null

      const slug =
        typeof rawItem.slug === "string" && rawItem.slug.trim() ? rawItem.slug.trim() : undefined

      items.push({
        id,
        slug,
        title: (typeof rawItem.title === "string" ? rawItem.title.trim() : "") || id,
        summary: typeof rawItem.summary === "string" ? rawItem.summary.trim() : "",
        seriesOrder,
        createdAt,
        modifiedAt,
      })

      const effectiveUpdatedAt = modifiedAt || createdAt
      const updatedTs = toTimestamp(effectiveUpdatedAt)
      if (updatedTs >= latestUpdatedTs && effectiveUpdatedAt) {
        latestUpdatedTs = updatedTs
        latestUpdatedAt = effectiveUpdatedAt
      }
    }

    if (items.length === 0) continue
    items.sort(compareSeriesItems)

    const postCount =
      typeof rawGroup.postCount === "number" &&
      Number.isInteger(rawGroup.postCount) &&
      rawGroup.postCount >= items.length
        ? rawGroup.postCount
        : items.length

    groups.push({
      name,
      anchorId: encodeURIComponent(name),
      postCount,
      latestUpdatedAt,
      tags: normalizeSeriesArchiveTags(rawGroup.tags),
      items,
    })
  }

  groups.sort((a, b) => {
    const timeDiff = toTimestamp(b.latestUpdatedAt) - toTimestamp(a.latestUpdatedAt)
    if (timeDiff !== 0) return timeDiff
    if (b.postCount !== a.postCount) return b.postCount - a.postCount
    return KO_COLLATOR.compare(a.name, b.name)
  })

  return groups
}

export const loadPublicSeriesArchiveGroups = async ({
  loadSeriesArchive = getPublicSeriesArchive,
  loadFeedPage = getFeedPostsPage,
  signal,
}: {
  loadSeriesArchive?: SeriesArchiveLoader
  loadFeedPage?: SeriesFeedPageLoader
  signal?: AbortSignal
} = {}): Promise<SeriesArchiveGroup[]> => {
  try {
    const archive = await loadSeriesArchive(signal)
    return mapPublicSeriesArchiveGroups(archive)
  } catch (error) {
    if (!isRollingDeployMissingSeriesEndpoint(error)) {
      throw error
    }
    const posts = await collectPublicSeriesPosts(loadFeedPage, signal)
    return buildSeriesArchiveGroups(posts)
  }
}
