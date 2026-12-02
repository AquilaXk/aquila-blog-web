import { GetServerSideProps } from "next"
import { CONFIG } from "site.config"
import { isPublicSurfaceHost } from "src/libs/publicSurfaceUrl"
import {
  buildBlogSitemapFields,
  buildSitemapXml,
  collectSitemapPosts,
  SITEMAP_XML_CONTENT_TYPE,
} from "src/libs/sitemapPosts"
import { withSsrMetrics } from "src/libs/server/withSsrMetrics"

/**
 * 이 sitemap은 블로그 표면 하나만 설명한다 - `loc`가 전부 `CONFIG.link` 파생이다.
 * 같은 이미지가 회사·제품 호스트도 서빙하므로, 그 호스트에서 이 경로가 200을 내면 한 사이트가
 * 다른 호스트의 URL 목록을 자기 sitemap으로 광고하는 상태가 된다. 그래서 전용 호스트에서는 404다.
 * 그 호스트들의 robots.txt는 Caddy vhost가 응답하며 이 sitemap을 광고하지 않는다.
 */
export const getServerSideProps: GetServerSideProps = withSsrMetrics("system", async (ctx) => {
  const requestHost = ctx.req.headers.host
  if (isPublicSurfaceHost("company", requestHost) || isPublicSurfaceHost("product", requestHost)) {
    return { notFound: true }
  }

  try {
    const posts = await collectSitemapPosts()
    const fields = buildBlogSitemapFields(posts, CONFIG.link, `${CONFIG.since}-01-01T00:00:00.000Z`)
    const xml = buildSitemapXml(fields)

    ctx.res.statusCode = 200
    ctx.res.setHeader("Content-Type", SITEMAP_XML_CONTENT_TYPE)
    ctx.res.setHeader(
      "Cache-Control",
      "public, s-maxage=600, stale-while-revalidate=3600, stale-if-error=86400"
    )
    ctx.res.write(xml)
    ctx.res.end()

    return { props: {} }
  } catch (error) {
    console.error("Failed to generate sitemap.xml", error)
    ctx.res.statusCode = 503
    ctx.res.setHeader("Retry-After", "300")
    ctx.res.setHeader("Cache-Control", "no-store")
    ctx.res.end("Service Unavailable")
    return { props: {} }
  }
})

const Sitemap = () => null

export default Sitemap
