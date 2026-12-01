import Link from "next/link"
import React, { memo } from "react"
import type { AdminProfile } from "src/hooks/useAdminProfile"
import { useLanguage } from "src/libs/language"

type FeedExplorerHeroProps = {
  adminProfile?: AdminProfile | null
  currentTag?: string
  hasFilter: boolean
}

export const resolveHomeHeroDescription = (adminProfile?: AdminProfile | null): string => {
  if (!adminProfile) return ""
  if (typeof adminProfile.homeIntroDescription === "string") {
    return adminProfile.homeIntroDescription.trim()
  }
  return adminProfile.profileBio?.trim() || ""
}

export const FeedExplorerEntryLinks: React.FC = memo(() => {
  const { t } = useLanguage()
  return (
    <div className="feedEntryLinks" data-ui="feed-entry-links">
      <Link href="/series" className="entryLink">
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
        </svg>
        <span>{t("feedHeroSeriesLink")}</span>
      </Link>
      {/* /feed writes raw RSS XML directly to res; keep full document navigation. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/feed" className="entryLink">
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          focusable="false"
        >
          <path d="M4 11a9 9 0 0 1 9 9" />
          <path d="M4 4a16 16 0 0 1 16 16" />
          <circle cx="5" cy="19" r="1" />
        </svg>
        <span>{t("feedHeroRssLink")}</span>
      </a>
    </div>
  )
})
FeedExplorerEntryLinks.displayName = "FeedExplorerEntryLinks"

const FeedExplorerHeroInner: React.FC<FeedExplorerHeroProps> = ({
  adminProfile,
  currentTag,
  hasFilter,
}) => {
  const { t } = useLanguage()
  const heroDescription = hasFilter ? "" : resolveHomeHeroDescription(adminProfile)
  const authorName = adminProfile?.nickname?.trim() || adminProfile?.name?.trim() || ""
  const authorRole = adminProfile?.profileRole?.trim() || ""
  const showAuthorLine = !hasFilter && Boolean(authorName || authorRole)

  return (
    <div className="feedTitle" data-ui="feed-intro-hero">
      {showAuthorLine ? (
        <div className="feedAuthorLine">
          {authorName ? <span className="feedAuthorName">{authorName}</span> : null}
          {authorName && authorRole ? <span className="feedAuthorSep" aria-hidden="true">·</span> : null}
          {authorRole ? <span className="feedAuthorRole">{authorRole}</span> : null}
        </div>
      ) : null}
      <h1 className="feedHeading">{currentTag ? currentTag : t("recentPosts")}</h1>
      {heroDescription ? (
        <p className="heroDescription" data-ui="feed-intro-description">
          {heroDescription}
        </p>
      ) : null}
    </div>
  )
}

export const FeedExplorerHero = memo(FeedExplorerHeroInner)
FeedExplorerHero.displayName = "FeedExplorerHero"
