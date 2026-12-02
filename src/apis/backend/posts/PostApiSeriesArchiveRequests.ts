import type { components } from "@shared/contracts"
import { apiFetch } from "../client"
import { asOpenApiPath } from "../openapiContract"
import { recordRuntimeEndpoint } from "./PostApiRequestModel"

const POSTS_SERIES_ARCHIVE_API_PATH = asOpenApiPath("/post/api/v1/posts/series")

type PublicSeriesArchiveListResBody = components["schemas"]["PublicSeriesArchiveListResBody"]

export type PublicSeriesArchiveResponse = PublicSeriesArchiveListResBody

export const getPublicSeriesArchive = async (
  signal?: AbortSignal
): Promise<PublicSeriesArchiveResponse> => {
  recordRuntimeEndpoint(POSTS_SERIES_ARCHIVE_API_PATH, "page")
  const response = await apiFetch<PublicSeriesArchiveListResBody>(POSTS_SERIES_ARCHIVE_API_PATH, {
    signal,
  })
  return {
    series: Array.isArray(response?.series) ? response.series : [],
    totalSeriesCount:
      typeof response?.totalSeriesCount === "number" && Number.isFinite(response.totalSeriesCount)
        ? Math.max(0, Math.trunc(response.totalSeriesCount))
        : 0,
    totalPostCount:
      typeof response?.totalPostCount === "number" && Number.isFinite(response.totalPostCount)
        ? Math.max(0, Math.trunc(response.totalPostCount))
        : 0,
  }
}
