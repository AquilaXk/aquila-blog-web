import type { GetServerSideProps } from "next"
import { CONFIG } from "site.config"
import { apiFetch } from "src/apis/backend/client"
import MetaConfig, { resolveMetadataImageUrl } from "src/components/MetaConfig"
import type { AdminProfile } from "src/hooks/useAdminProfile"
import type { StaticAdminProfileSeedSource } from "src/libs/adminProfileSource"
import { parseLanguagePreference, useLanguage, type SiteLanguage } from "src/libs/language"
import { buildPostOgImagePath, OG_IMAGE_HEIGHT, OG_IMAGE_WIDTH } from "src/libs/og/ogUrl"
import { isPublicSurfaceHost } from "src/libs/publicSurfaceUrl"
import { buildSeriesPageJsonLd } from "src/libs/seoJsonLd"
import { resolveStaticAdminProfileSeed } from "src/libs/server/adminProfile"
import { registerServerApiFetchMetrics } from "src/libs/server/apiFetchMetrics"
import { hasServerAuthCookie } from "src/libs/server/authSession"
import { withSsrMetrics } from "src/libs/server/withSsrMetrics"
import {
  buildSeriesArchiveGroups,
  collectPublicSeriesPosts,
  type SeriesArchiveGroup,
} from "src/routes/Series/SeriesArchiveModel"
import {
  SERIES_ARCHIVE_COPY,
  SeriesArchivePageView,
  type SeriesArchiveStatus,
} from "src/routes/Series/SeriesArchivePageView"
import type { NextPageWithLayout } from "src/types"

const IS_QA_STATIC_SHELL_MODE = process.env.ENABLE_QA_ROUTES === "true"

const fetchPublicAdminProfile = async (): Promise<AdminProfile> =>
  await apiFetch<AdminProfile>("/member/api/v1/members/adminProfile")

type SeriesPageProps = {
  initialSeriesGroups: SeriesArchiveGroup[]
  initialStatus: SeriesArchiveStatus
  initialAdminProfile: AdminProfile | null
  initialAdminProfileSource: StaticAdminProfileSeedSource
  initialLanguage?: SiteLanguage
}

export const getServerSideProps: GetServerSideProps = withSsrMetrics(
  "public",
  async ({ req, res }) => {
    const requestHost = req.headers.host
    if (
      isPublicSurfaceHost("company", requestHost) ||
      isPublicSurfaceHost("product", requestHost)
    ) {
      return { notFound: true }
    }

    registerServerApiFetchMetrics()
    const rawCookie = req.headers.cookie
    const cookieHeader = Array.isArray(rawCookie) ? rawCookie.join("; ") : rawCookie
    const initialLanguage = parseLanguagePreference(cookieHeader) ?? undefined
    const hasAuthCookie = hasServerAuthCookie(req)

    const [adminProfileSeed, seriesSnapshot] = await Promise.all([
      resolveStaticAdminProfileSeed(fetchPublicAdminProfile),
      (async (): Promise<{ groups: SeriesArchiveGroup[]; status: SeriesArchiveStatus }> => {
        if (
          IS_QA_STATIC_SHELL_MODE ||
          (!process.env.BACKEND_INTERNAL_URL && process.env.NODE_ENV === "production")
        ) {
          return { groups: [], status: "shell" }
        }
        try {
          const posts = await collectPublicSeriesPosts()
          return { groups: buildSeriesArchiveGroups(posts), status: "ready" }
        } catch {
          return { groups: [], status: "degraded" }
        }
      })(),
    ])

    if (seriesSnapshot.status === "ready" && !hasAuthCookie && initialLanguage !== "en") {
      res.setHeader(
        "Cache-Control",
        "public, s-maxage=120, stale-while-revalidate=600, stale-if-error=3600"
      )
    } else {
      res.setHeader("Cache-Control", "private, no-store")
    }

    return {
      props: {
        initialSeriesGroups: seriesSnapshot.groups,
        initialStatus: seriesSnapshot.status,
        initialAdminProfile: adminProfileSeed.profile,
        initialAdminProfileSource: adminProfileSeed.source,
        ...(initialLanguage ? { initialLanguage } : {}),
      },
    }
  }
)

const SeriesPage: NextPageWithLayout<SeriesPageProps> = ({
  initialSeriesGroups,
  initialStatus,
  initialAdminProfile,
}) => {
  const { language } = useLanguage()
  const copy = SERIES_ARCHIVE_COPY[language]
  const blogTitle = initialAdminProfile?.blogTitle || CONFIG.blog.title || "AquilaLog"
  const pageTitle = `${copy.title} - ${blogTitle}`
  const pageDescription = copy.description
  const ogImage = resolveMetadataImageUrl(
    buildPostOgImagePath({
      title: copy.title,
    }),
    CONFIG.link
  )

  return (
    <>
      <MetaConfig
        title={pageTitle}
        description={pageDescription}
        type="website"
        url={`${CONFIG.link}/series`}
        locale={language === "en" ? "en_US" : "ko_KR"}
        image={ogImage}
        imageWidth={OG_IMAGE_WIDTH}
        imageHeight={OG_IMAGE_HEIGHT}
        jsonLd={[
          buildSeriesPageJsonLd({
            siteUrl: CONFIG.link,
            title: pageTitle,
            description: pageDescription,
            groups: initialSeriesGroups,
            language,
          }),
        ]}
      />
      <SeriesArchivePageView
        initialSeriesGroups={initialSeriesGroups}
        initialStatus={initialStatus}
      />
    </>
  )
}

export default SeriesPage
