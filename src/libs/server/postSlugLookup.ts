import type { PostDetail } from "src/types"
import { ApiError, apiFetch } from "src/apis/backend/client"
import type { ApiPostWithContentDto } from "src/apis/backend/posts/PostApiDtos"
import { mapPostDetail } from "src/apis/backend/posts/PostApiMappers"
import { isValidCanonicalPostSlug } from "src/libs/utils/postSlugPolicy"

const BACKEND_SLUG_PATH_PREFIX = "/post/api/v1/posts/slug/"

export type ServerSlugLookupResult =
  | { kind: "found"; post: PostDetail }
  | { kind: "redirect"; targetSlug: string }
  | { kind: "not_found" }

const decodeSlugSegmentSafe = (rawSegment: string): string => {
  const cleaned = rawSegment.split(/[?#]/, 1)[0]?.replace(/^\/+|\/+$/g, "") ?? ""
  if (!cleaned) return ""
  try {
    return decodeURIComponent(cleaned).trim().normalize("NFC")
  } catch {
    return ""
  }
}

const extractRedirectTargetSlug = (
  canonicalPostSlug: string | null,
  rawLocation: string | null
): string => {
  if (canonicalPostSlug) {
    const fromHeader = decodeSlugSegmentSafe(canonicalPostSlug)
    if (isValidCanonicalPostSlug(fromHeader)) return fromHeader
  }

  const trimmedLocation = rawLocation?.trim() || ""
  if (!trimmedLocation) return ""
  let pathname = trimmedLocation
  if (/^https?:\/\//i.test(trimmedLocation)) {
    try {
      pathname = new URL(trimmedLocation).pathname
    } catch {
      return ""
    }
  }
  const slugIndex = pathname.indexOf(BACKEND_SLUG_PATH_PREFIX)
  if (slugIndex === -1) return ""
  const fromLocation = decodeSlugSegmentSafe(
    pathname.slice(slugIndex + BACKEND_SLUG_PATH_PREFIX.length)
  )
  return isValidCanonicalPostSlug(fromLocation) ? fromLocation : ""
}

export const resolvePostDetailOrRedirectBySlug = async (
  rawSlug: string
): Promise<ServerSlugLookupResult> => {
  const trimmed = rawSlug.trim()
  if (!trimmed) return { kind: "not_found" }
  const normalizedSlug = trimmed.normalize("NFC")
  if (!isValidCanonicalPostSlug(normalizedSlug)) {
    return { kind: "not_found" }
  }

  const endpoint = `${BACKEND_SLUG_PATH_PREFIX}${encodeURIComponent(normalizedSlug)}`
  let canonicalHeader: string | null = null
  let locationHeader: string | null = null
  try {
    const dto = await apiFetch<ApiPostWithContentDto>(endpoint, {
      redirect: "manual",
      onNonOkResponse: (response) => {
        if (response.status >= 300 && response.status < 400) {
          canonicalHeader = response.headers.get("x-canonical-post-slug")
          locationHeader = response.headers.get("location")
        }
      },
    })
    const post = await mapPostDetail(dto, { allowTrustedContentHtml: true })
    const canonicalSlug = post.slug.trim().normalize("NFC")
    if (
      canonicalSlug &&
      canonicalSlug !== normalizedSlug &&
      isValidCanonicalPostSlug(canonicalSlug) &&
      post.published === true &&
      !post.tempDraft
    ) {
      return { kind: "redirect", targetSlug: canonicalSlug }
    }
    return { kind: "found", post }
  } catch (error) {
    if (error instanceof ApiError) {
      if (
        error.status === 301 ||
        error.status === 302 ||
        error.status === 307 ||
        error.status === 308
      ) {
        const targetSlug = extractRedirectTargetSlug(canonicalHeader, locationHeader)
        if (!targetSlug || targetSlug === normalizedSlug) {
          return { kind: "not_found" }
        }
        return { kind: "redirect", targetSlug }
      }
      if (error.status === 401 || error.status === 403 || error.status === 404) {
        return { kind: "not_found" }
      }
    }
    throw error
  }
}
