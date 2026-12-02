import type { GetServerSideProps } from "next"
import { CONFIG } from "site.config"
import { getFeedPostsPage } from "src/apis/backend/posts"
import { buildJsonFeed, JSON_FEED_CONTENT_TYPE } from "src/libs/jsonFeed"
import { collectRssFeedPosts, type RssFeedPostPageLoader } from "src/libs/rssFeed"
import { createPublicDocumentServerSideProps } from "src/libs/server/publicDocumentGssp"
import { withSsrMetrics } from "src/libs/server/withSsrMetrics"

export const createJsonFeedServerSideProps = (
  loadPage: RssFeedPostPageLoader = getFeedPostsPage
): GetServerSideProps =>
  createPublicDocumentServerSideProps({
    contentType: JSON_FEED_CONTENT_TYPE,
    logTag: "json-feed",
    render: async () => {
      const posts = await collectRssFeedPosts(loadPage)
      return buildJsonFeed(posts, {
        siteUrl: CONFIG.link,
        title: CONFIG.blog.title,
        description: CONFIG.blog.description,
        lang: CONFIG.lang,
        authorName: CONFIG.profile.name,
        authorUrl: `${CONFIG.link}/about`,
        selfPath: "/feed.json",
      })
    },
  })

export const getServerSideProps = withSsrMetrics("system", createJsonFeedServerSideProps())

const JsonFeedPage = () => null

export default JsonFeedPage
