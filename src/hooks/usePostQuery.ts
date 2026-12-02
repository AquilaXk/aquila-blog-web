import { useQuery } from "@tanstack/react-query"
import { useRouter } from "next/router"
import { getPostDetailById } from "src/apis/backend/posts/PostApiDetailRequests"
import { withoutTrustedContentHtml } from "src/apis/backend/posts/contentHtmlTrust"
import { queryKey } from "src/constants/queryKey"
import { PostDetail } from "src/types"

const normalizePostRouteSegment = (rawSegment: string): string => {
  const trimmed = rawSegment.trim()
  if (!trimmed) return ""
  try {
    return decodeURIComponent(trimmed).trim().normalize("NFC")
  } catch {
    return trimmed.normalize("NFC")
  }
}

const extractPostRouteParamFromAsPath = (asPath: string): string => {
  const pathname = asPath.split(/[?#]/, 1)[0] || ""
  const canonicalMatch = pathname.match(/^\/posts\/([^/?#]+)(?:\/)?$/)
  if (!canonicalMatch?.[1]) return ""
  return normalizePostRouteSegment(canonicalMatch[1])
}

export const resolvePostQueryData = (
  post: PostDetail | null | undefined,
  isRefetchError: boolean,
): PostDetail | null | undefined =>
  post && isRefetchError ? withoutTrustedContentHtml(post) : post

const usePostQuery = () => {
  const router = useRouter()
  const routeId =
    typeof router.query.id === "string"
      ? normalizePostRouteSegment(router.query.id)
      : extractPostRouteParamFromAsPath(router.asPath || "")
  const hasRouteId = routeId.length > 0
  const query = useQuery<PostDetail | null>({
    queryKey: queryKey.post(routeId),
    queryFn: () => getPostDetailById(routeId),
    enabled: hasRouteId,
    retry: 1,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  })

  return {
    post: resolvePostQueryData(query.data, query.isRefetchError) ?? undefined,
    isLoading: !hasRouteId || query.isLoading || (query.isFetching && query.data === undefined),
    isNotFound: hasRouteId && query.status === "success" && query.data === null,
    isError: query.isError,
    isPending: !hasRouteId || query.isPending,
    refetch: query.refetch,
  }
}

export default usePostQuery
