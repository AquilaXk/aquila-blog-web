import type { GetServerSideProps } from "next"
import { CONFIG } from "site.config"
import { getFeedPostsPage } from "src/apis/backend/posts"
import {
  buildRssFeedXml,
  collectRssFeedPosts,
  RSS_FEED_CONTENT_TYPE,
  type RssFeedPostPageLoader,
} from "src/libs/rssFeed"
import { createPublicDocumentServerSideProps } from "src/libs/server/publicDocumentGssp"
import { withSsrMetrics } from "src/libs/server/withSsrMetrics"

export const createFeedServerSideProps = (
  loadPage: RssFeedPostPageLoader = getFeedPostsPage,
  { selfPath = "/feed" }: { selfPath?: string } = {}
): GetServerSideProps =>
  createPublicDocumentServerSideProps({
    contentType: RSS_FEED_CONTENT_TYPE,
    logTag: "rss-feed",
    render: async () => {
      const posts = await collectRssFeedPosts(loadPage)
      return buildRssFeedXml(posts, {
        siteUrl: CONFIG.link,
        title: CONFIG.blog.title,
        description: CONFIG.blog.description,
        lang: CONFIG.lang,
        selfPath,
      })
    },
  })

export const getServerSideProps = withSsrMetrics("system", createFeedServerSideProps())

const FeedPage = () => null

export default FeedPage
