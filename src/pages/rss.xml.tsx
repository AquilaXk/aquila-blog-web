import { createFeedServerSideProps } from "src/pages/feed"
import { withSsrMetrics } from "src/libs/server/withSsrMetrics"

export const getServerSideProps = withSsrMetrics(
  "system",
  createFeedServerSideProps(undefined, { selfPath: "/rss.xml" })
)

const RssXmlAliasPage = () => null

export default RssXmlAliasPage
