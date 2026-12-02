import type { GetServerSideProps } from "next"
import { CONFIG } from "site.config"
import { getFeedPostsPage } from "src/apis/backend/posts"
import { buildLlmsTxt, LLMS_TXT_CONTENT_TYPE } from "src/libs/llmsTxt"
import { collectRssFeedPosts, type RssFeedPostPageLoader } from "src/libs/rssFeed"
import { createPublicDocumentServerSideProps } from "src/libs/server/publicDocumentGssp"
import { withSsrMetrics } from "src/libs/server/withSsrMetrics"

export const createLlmsTxtServerSideProps = (
  loadPage: RssFeedPostPageLoader = getFeedPostsPage
): GetServerSideProps =>
  createPublicDocumentServerSideProps({
    contentType: LLMS_TXT_CONTENT_TYPE,
    logTag: "llms-txt",
    render: async () => {
      const posts = await collectRssFeedPosts(loadPage)
      return buildLlmsTxt(posts, {
        siteUrl: CONFIG.link,
        title: CONFIG.blog.title,
        description: CONFIG.blog.description,
      })
    },
  })

export const getServerSideProps = withSsrMetrics("system", createLlmsTxtServerSideProps())

const LlmsTxtPage = () => null

export default LlmsTxtPage
