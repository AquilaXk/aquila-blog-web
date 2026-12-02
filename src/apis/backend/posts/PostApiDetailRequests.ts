import type { PostDetail } from "src/types"
import { ApiError, apiFetch } from "../client"
import type { ApiPostWithContentDto } from "./PostApiDtos"
import { mapPostDetail } from "./PostApiMappers"

export const getPostDetailById = async (idOrSlug: string): Promise<PostDetail | null> => {
  const trimmed = idOrSlug.trim()
  if (!trimmed) return null

  let endpoint: string
  if (/^[1-9]\d{0,18}$/.test(trimmed)) {
    endpoint = `/post/api/v1/posts/${trimmed}`
  } else {
    if (/[/?#]/.test(trimmed) || trimmed.toLowerCase().endsWith(".md")) return null
    endpoint = `/post/api/v1/posts/slug/${encodeURIComponent(trimmed.normalize("NFC"))}`
  }

  // 공개 범위는 변경될 수 있으므로 요청 간 본문·진행 중 응답을 공유하지 않는다.
  try {
    const post = await apiFetch<ApiPostWithContentDto>(endpoint)
    return await mapPostDetail(post, { allowTrustedContentHtml: true })
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null
    throw error
  }
}
