import { dehydrate } from "@tanstack/react-query"
import type { GetServerSidePropsResult } from "next"
import type { IncomingMessage, ServerResponse } from "node:http"
import { getPostDetailById } from "src/apis"
import { resolvePostDetailOrRedirectBySlug } from "src/libs/server/postSlugLookup"
import { apiFetch } from "src/apis/backend/client"
import { queryKey } from "src/constants/queryKey"
import type { AdminProfile } from "src/hooks/useAdminProfile"
import { createQueryClient } from "src/libs/react-query"
import {
  hasActiveSsrApiFetchContext,
  registerServerApiFetchMetrics,
  runWithSsrApiFetchContext,
} from "src/libs/server/apiFetchMetrics"
import { isTrustedProxyPeerIp, resolveTrustedClientIp } from "src/libs/server/backend"
import { getRequestIdForRequest } from "src/libs/server/requestId"
import {
  resolveStaticAdminProfileSeed,
} from "src/libs/server/adminProfile"
import { decodeThumbHashBase64ToDataUrl } from "src/libs/server/thumbHash"
import type { StaticAdminProfileSeedSource } from "src/libs/adminProfileSource"
import { parseLanguagePreference, type SiteLanguage } from "src/libs/language"
import { toCanonicalPostPath } from "src/libs/utils/postPath"
import { isValidCanonicalPostSlug, isValidPublicPostId } from "src/libs/utils/postSlugPolicy"
import type { PostImageMetadata, PostRenderedImageMetadata } from "src/types"

export { resolveStaticAdminProfileSeed } from "src/libs/server/adminProfile"

type DetailPageProps = {
  dehydratedState: unknown
  initialAdminProfile: AdminProfile | null
  initialAdminProfileSource: StaticAdminProfileSeedSource
  initialInternalLinkTargets?: Record<string, string>
  initialImageMetadata?: Record<string, PostRenderedImageMetadata>
  initialLanguage?: SiteLanguage
}

type FetchStaticAdminProfile = () => Promise<AdminProfile>

const IS_QA_CLIENT_FETCH_MODE = process.env.ENABLE_QA_ROUTES === "true"

const isObjectLike = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null

export const toSerializableState = (value: unknown): unknown => {
  const ancestors = new WeakSet<object>()

  const convert = (current: unknown, key: string): unknown => {
    if (current === undefined || current === null) return null
    if (isObjectLike(current)) {
      const toJson = (current as { toJSON?: unknown }).toJSON
      if (typeof toJson === "function") {
        current = (toJson as (k: string) => unknown).call(current, key)
        if (current === undefined || current === null) return null
      }
    }

    const valueType = typeof current
    if (valueType === "boolean" || valueType === "string") return current
    if (valueType === "number") return Number.isFinite(current as number) ? current : null
    if (valueType !== "object") return current

    const obj = current as object
    if (obj instanceof Boolean) return obj.valueOf()
    if (obj instanceof String) return obj.valueOf()
    if (obj instanceof Number) {
      const num = obj.valueOf()
      return Number.isFinite(num) ? num : null
    }
    if (ancestors.has(obj)) return null
    ancestors.add(obj)

    try {
      if (Array.isArray(current)) {
        const len = current.length
        const result = new Array<unknown>(len)
        for (let i = 0; i < len; i += 1) {
          const item = current[i]
          const itemType = typeof item
          if (itemType === "function" || itemType === "symbol") {
            result[i] = null
          } else {
            const convertedItem = convert(item, String(i))
            const convertedType = typeof convertedItem
            result[i] =
              convertedType === "function" || convertedType === "symbol"
                ? null
                : convertedItem
          }
        }
        return result
      }

      const record = current as Record<string, unknown>
      const keys = Object.keys(record)
      const out: Record<string, unknown> = {}
      for (let i = 0; i < keys.length; i += 1) {
        const propKey = keys[i]!
        const propVal = record[propKey]
        const propType = typeof propVal
        if (propType === "function" || propType === "symbol") continue
        const convertedVal = convert(propVal, propKey)
        const convertedType = typeof convertedVal
        if (convertedType === "function" || convertedType === "symbol") continue
        if (propKey === "__proto__") {
          Object.defineProperty(out, propKey, {
            value: convertedVal,
            enumerable: true,
            writable: true,
            configurable: true,
          })
        } else {
          out[propKey] = convertedVal
        }
      }
      return out
    } finally {
      ancestors.delete(obj)
    }
  }

  const rootType = typeof value
  if (rootType === "function" || rootType === "symbol") return undefined
  return convert(value, "")
}

const fetchPublicAdminProfile: FetchStaticAdminProfile = async () => {
  return await apiFetch<AdminProfile>("/member/api/v1/members/adminProfile")
}

type DetailRequestLike =
  | IncomingMessage
  | {
      headers?: Record<string, string | string[] | undefined>
      socket?: { remoteAddress?: string }
    }

const MAX_POST_IMAGE_METADATA_ENTRIES = 128

const buildInitialPostImageMetadata = (
  imageMetadata?: Record<string, PostImageMetadata>
): Record<string, PostRenderedImageMetadata> => {
  if (!imageMetadata || typeof imageMetadata !== "object") return {}
  const resolved: Record<string, PostRenderedImageMetadata> = {}
  let count = 0
  for (const [rawKey, entry] of Object.entries(imageMetadata)) {
    const key = typeof rawKey === "string" ? rawKey.trim() : ""
    if (!key || !entry || typeof entry !== "object") continue
    const width =
      typeof entry.width === "number" && Number.isFinite(entry.width) ? Math.trunc(entry.width) : 0
    const height =
      typeof entry.height === "number" && Number.isFinite(entry.height) ? Math.trunc(entry.height) : 0
    if (width <= 0 || height <= 0) continue
    const thumbHash = typeof entry.thumbHash === "string" ? entry.thumbHash.trim() : ""
    const blurDataUrl = thumbHash ? decodeThumbHashBase64ToDataUrl(thumbHash) : null
    resolved[key] = blurDataUrl ? { width, height, blurDataUrl } : { width, height }
    count += 1
    if (count >= MAX_POST_IMAGE_METADATA_ENTRIES) break
  }
  return resolved
}

export const buildCanonicalPostDetailServerProps = async (
  routeParam: string,
  res: Pick<ServerResponse, "setHeader">,
  req?: DetailRequestLike,
): Promise<GetServerSidePropsResult<DetailPageProps>> => {
  res.setHeader("Cache-Control", "private, no-store")
  registerServerApiFetchMetrics()

  const runProps = async (): Promise<GetServerSidePropsResult<DetailPageProps>> => {
    const queryClient = createQueryClient()
    const trimmedParam = typeof routeParam === "string" ? routeParam.trim() : ""
    const isNumericId = isValidPublicPostId(trimmedParam)
    const normalizedSlugParam = isNumericId ? "" : trimmedParam.normalize("NFC")

    if (!IS_QA_CLIENT_FETCH_MODE && !isNumericId && !isValidCanonicalPostSlug(normalizedSlugParam)) {
      return { notFound: true }
    }

    const resolvePostPromise = async () => {
      if (IS_QA_CLIENT_FETCH_MODE) {
        return { kind: "found", post: null } as const
      }
      if (isNumericId) {
        const post = await getPostDetailById(trimmedParam)
        if (!post) return { kind: "not_found" } as const
        const canonicalSlug = post.slug.trim().normalize("NFC")
        if (post.published === true && !post.tempDraft && canonicalSlug) {
          return { kind: "redirect", targetSlug: canonicalSlug } as const
        }
        return { kind: "found", post } as const
      }
      return await resolvePostDetailOrRedirectBySlug(normalizedSlugParam)
    }

    const [resolution, adminProfileSeed] = await Promise.all([
      resolvePostPromise(),
      resolveStaticAdminProfileSeed(fetchPublicAdminProfile),
    ])

    let postDetail: Awaited<ReturnType<typeof getPostDetailById>> = null
    switch (resolution.kind) {
      case "not_found":
        return { notFound: true }
      case "redirect":
        return {
          redirect: {
            destination: toCanonicalPostPath("", resolution.targetSlug),
            statusCode: 301,
          },
        }
      case "found":
        postDetail = resolution.post
        break
      default: {
        const _exhaustive: never = resolution
        return _exhaustive
      }
    }

    if (!IS_QA_CLIENT_FETCH_MODE && !postDetail) return { notFound: true }
    const initialAdminProfile = adminProfileSeed.profile
    const initialAdminProfileSource = adminProfileSeed.source
    queryClient.setQueryData(queryKey.adminProfile(), initialAdminProfile)

    const [initialInternalLinkTargets, initialSeries] = await Promise.all([
      (async (): Promise<Record<string, string>> => {
        if (!postDetail?.content?.includes("[[")) return {}
        try {
          const { getFeedPostsPage } = await import("src/apis/backend/posts")
          const { getPublicWikilinkCatalogPosts } = await import(
            "src/apis/backend/posts/PostApiWikilinkRequests"
          )
          const { buildPostInternalLinkTargets } = await import("src/libs/markdown/internalWikilinkResolver")
          try {
            const catalogEntries = await getPublicWikilinkCatalogPosts()
            if (catalogEntries.length > 0) {
              return buildPostInternalLinkTargets(postDetail.content, catalogEntries)
            }
          } catch {
            // Fall back to first feed page when catalog endpoint is unavailable in older origins or mocks.
          }
          const catalogPage = await getFeedPostsPage({ page: 1, pageSize: 30, order: "desc" })
          return buildPostInternalLinkTargets(postDetail.content, catalogPage.posts)
        } catch {
          return {}
        }
      })(),
      (async () => {
        if (!postDetail?.seriesName?.trim() || postDetail.listed === false) return null
        try {
          const { getPostSeries } = await import("src/apis/backend/posts/PostApiSeriesRequests")
          return await getPostSeries(postDetail.id)
        } catch {
          return null
        }
      })(),
    ])

    if (postDetail) {
      if (trimmedParam) {
        queryClient.setQueryData(queryKey.post(trimmedParam), postDetail)
      }
      if (normalizedSlugParam && normalizedSlugParam !== trimmedParam) {
        queryClient.setQueryData(queryKey.post(normalizedSlugParam), postDetail)
      }
      if (postDetail.id && postDetail.id !== trimmedParam) {
        queryClient.setQueryData(queryKey.post(postDetail.id), postDetail)
      }
      if (postDetail.slug?.trim() && postDetail.slug.trim() !== trimmedParam) {
        queryClient.setQueryData(queryKey.post(postDetail.slug.trim()), postDetail)
      }
      if (initialSeries && postDetail.seriesName?.trim()) {
        queryClient.setQueryData(
          queryKey.postSeries(postDetail.id, postDetail.seriesName),
          initialSeries
        )
      }
    }
    const initialImageMetadata = buildInitialPostImageMetadata(postDetail?.imageMetadata)
    const rawCookie = req?.headers?.cookie
    const cookieHeader = Array.isArray(rawCookie) ? rawCookie.join("; ") : rawCookie
    const initialLanguage = parseLanguagePreference(cookieHeader) ?? undefined
    return {
      props: {
        dehydratedState: toSerializableState(dehydrate(queryClient)),
        initialAdminProfile,
        initialAdminProfileSource,
        ...(Object.keys(initialInternalLinkTargets).length > 0 ? { initialInternalLinkTargets } : {}),
        ...(Object.keys(initialImageMetadata).length > 0 ? { initialImageMetadata } : {}),
        ...(initialLanguage ? { initialLanguage } : {}),
      },
    }
  }

  if (req && !hasActiveSsrApiFetchContext()) {
    const incomingReq = {
      headers: req.headers ?? {},
      socket: req.socket,
    } as IncomingMessage
    const requestId = getRequestIdForRequest(incomingReq)
    const clientIp = resolveTrustedClientIp(incomingReq)
    const trustedClientIp = isTrustedProxyPeerIp(incomingReq.socket?.remoteAddress)
    return await runWithSsrApiFetchContext(
      { requestId, ...(clientIp ? { clientIp } : {}), trustedClientIp },
      runProps
    )
  }

  return await runProps()
}
