import { normalizeKeywordQuery } from "src/libs/query/normalize"
import { asOpenApiPath } from "../openapiContract"
import type { ExplorePostsPage, ExplorePostsParams } from "./PostApiDtos"
import { PAGE_SIZE, toSortParam, toValidPage, toValidPageSize } from "./PostApiRequestModel"
import { fetchPostsPageResult } from "./PostApiRequests"

const POSTS_SEARCH_API_PATH = asOpenApiPath("/post/api/v1/posts/search")

const buildSearchPath = ({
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

export const getSearchPostsPage = async ({
  kw = "",
  order = "desc",
  sortMode = "latest",
  page = 1,
  pageSize = PAGE_SIZE,
  signal,
}: ExplorePostsParams = {}): Promise<ExplorePostsPage> =>
  fetchPostsPageResult({
    endpoint: buildSearchPath({ kw, order, sortMode, page, pageSize }),
    page,
    pageSize,
    signal,
  })
