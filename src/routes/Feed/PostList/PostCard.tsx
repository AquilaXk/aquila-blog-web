/**
 * 참조 구현:
 * - timlrx/tailwind-nextjs-starter-blog (layouts/ListLayoutWithTags.tsx, components/Tag.tsx, MIT License)
 */
import { CONFIG } from "site.config"
import { formatDate, splitCategoryDisplay } from "src/libs/utils"
import type { TPost } from "src/types"
import styled from "@emotion/styled"
import { uiTokens } from "@shared/ui-tokens"
import { toCanonicalPostPath } from "src/libs/utils/postPath"
import Link from "next/link"
import { memo, useCallback, useEffect, useMemo, useRef, type MouseEvent } from "react"
import Router from "next/router"
import { useLanguage } from "src/libs/language"
import { getNavigatorConnection } from "src/routes/Feed/FeedExplorerRestoreModel"
import { splitHighlightSegments } from "src/components/quick-search/quickSearchHighlight"
import type { FeedSortMode } from "src/routes/Feed/FeedSortMenuModel"

const prefetchedPaths = new Set<string>()

const renderHighlightedText = (text: string, query: string | undefined) => {
  if (!query || !query.trim()) return text
  const segments = splitHighlightSegments(text, query)
  if (segments.length === 1 && !segments[0].highlighted) return text
  return segments.map((segment, index) =>
    segment.highlighted ? <mark key={index}>{segment.text}</mark> : segment.text
  )
}

export const resolvePostCardReadingMinutes = (data: TPost): number | null => {
  if (
    typeof data.readingMinutes === "number" &&
    Number.isFinite(data.readingMinutes) &&
    data.readingMinutes > 0
  ) {
    return Math.max(1, Math.trunc(data.readingMinutes))
  }
  const content = (data as TPost & { content?: string }).content
  if (typeof content === "string" && content.trim().length > 0) {
    const compactLength = content.replace(/\s+/g, "").length
    return compactLength > 0 ? Math.max(1, Math.ceil(compactLength / 500)) : null
  }
  return null
}

export const canPrefetchOnCurrentNetwork = () => {
  if (typeof navigator === "undefined") return true
  if (navigator.onLine === false) return false
  if (typeof document !== "undefined" && document.visibilityState === "hidden") return false
  const connection = getNavigatorConnection()
  if (!connection) return true
  if (connection.saveData) return false
  if (connection.effectiveType === "slow-2g" || connection.effectiveType === "2g") return false
  return true
}

type Props = {
  data: TPost
  layout?: "regular" | "pinned"
  searchQuery?: string
  sortMode?: FeedSortMode
}

const PostCard: React.FC<Props> = ({
  data,
  layout = "regular",
  searchQuery,
  sortMode = "latest",
}) => {
  const { language, t } = useLanguage()
  const postPath = toCanonicalPostPath(data.id)
  const isEn = language === "en"
  const currentLang = isEn ? "en-US" : (CONFIG.lang || "ko-KR")
  const rawDate = data.createdAt || data.date?.start_date || data.createdTime || ""
  const createdAtText = useMemo(() => formatDate(rawDate, currentLang), [rawDate, currentLang])
  const readingMinutes = useMemo(() => resolvePostCardReadingMinutes(data), [data])
  const seriesName = typeof data.seriesName === "string" ? data.seriesName.trim() : ""
  const seriesOrder =
    typeof data.seriesOrder === "number" && Number.isInteger(data.seriesOrder) && data.seriesOrder >= 1
      ? data.seriesOrder
      : null
  const tags = useMemo(() => {
    if (!Array.isArray(data.tags)) return []
    const visibleTags: string[] = []
    const seen = new Set<string>()
    for (const rawTag of data.tags) {
      const trimmed = rawTag?.trim()
      if (!trimmed || trimmed.toLowerCase() === "pinned") continue
      const label = splitCategoryDisplay(trimmed).label.trim()
      if (!label || label.toLowerCase() === "pinned" || seen.has(label)) continue
      seen.add(label)
      visibleTags.push(label)
    }
    return visibleTags
  }, [data.tags])
  const hasFooterMeta = Boolean(readingMinutes || seriesName || tags.length > 0)

  const prefetchTimerRef = useRef<number | null>(null)

  const clearPrefetchTimer = useCallback(() => {
    if (prefetchTimerRef.current !== null) {
      window.clearTimeout(prefetchTimerRef.current)
      prefetchTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => clearPrefetchTimer()
  }, [clearPrefetchTimer])

  const schedulePrefetch = useCallback(() => {
    if (prefetchedPaths.has(postPath)) return
    if (!canPrefetchOnCurrentNetwork()) return
    clearPrefetchTimer()
    prefetchTimerRef.current = window.setTimeout(() => {
      prefetchTimerRef.current = null
      if (prefetchedPaths.has(postPath)) return
      prefetchedPaths.add(postPath)
      if (typeof Router.prefetch === "function") {
        void Router.prefetch(postPath)
      }
    }, 65)
  }, [clearPrefetchTimer, postPath])

  const handleNavigate = useCallback(
    (event: MouseEvent<HTMLAnchorElement>) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return
      }
      event.preventDefault()
      clearPrefetchTimer()
      void Router.push(postPath)
    },
    [clearPrefetchTimer, postPath]
  )

  return (
    <StyledWrapper data-layout={layout} data-ui="feed-post-card">
      <article>
        <dl className="dateList">
          <dt className="srOnly">{t("metaDate")}</dt>
          <dd className="publishedDate meta">
            {createdAtText ? <time dateTime={rawDate}>{createdAtText}</time> : null}
            {sortMode === "views" && typeof data.hitCount === "number" ? (
              <span className="sortMetric">
                {createdAtText ? " · " : ""}
                {t("postViewsMeta")} {data.hitCount}
              </span>
            ) : null}
            {sortMode === "likes" && typeof data.likesCount === "number" ? (
              <span className="sortMetric">
                {createdAtText ? " · " : ""}
                {t("postLikesMeta")} {data.likesCount}
              </span>
            ) : null}
          </dd>
        </dl>
        <div className="contentBlock">
          <Link
            href={postPath}
            className="postTitleLink"
            onClick={handleNavigate}
            onMouseEnter={schedulePrefetch}
            onMouseLeave={clearPrefetchTimer}
            onTouchStart={schedulePrefetch}
            onTouchEnd={clearPrefetchTimer}
            onTouchCancel={clearPrefetchTimer}
            onFocus={schedulePrefetch}
            onBlur={clearPrefetchTimer}
          >
            <h2>{renderHighlightedText(data.title, searchQuery)}</h2>
          </Link>
          {data.summary ? (
            <p className="summary">{renderHighlightedText(data.summary, searchQuery)}</p>
          ) : null}
          {hasFooterMeta ? (
            <div className="cardFooterMeta" data-ui="feed-card-footer-meta">
              {readingMinutes ? (
                <span className="readingTimeChip" data-ui="feed-card-reading-time">
                  {isEn
                    ? `${readingMinutes}${t("postReadingMinutes")}`
                    : `약 ${readingMinutes}${t("postReadingMinutes")}`}
                </span>
              ) : null}
              {readingMinutes && (seriesName || tags.length > 0) ? (
                <span className="metaDivider" aria-hidden="true">·</span>
              ) : null}
              {seriesName ? (
                <Link
                  href={`/series#${encodeURIComponent(seriesName)}`}
                  className="seriesBadge"
                  data-ui="feed-card-series-badge"
                >
                  <span className="seriesBadgeVisual">
                    <span className="seriesDot" aria-hidden="true" />
                    <span className="seriesName">{seriesName}</span>
                    {seriesOrder ? <span className="seriesOrder">#{seriesOrder}</span> : null}
                  </span>
                </Link>
              ) : null}
              {tags.length > 0 ? (
                <div className="tagRow">
                  {tags.map((tag) => (
                    <Link
                      key={tag}
                      href={`/?tag=${encodeURIComponent(tag)}`}
                      className="tagLink"
                    >
                      <span className="tagChipVisual">{tag}</span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </article>
    </StyledWrapper>
  )
}

export default memo(PostCard)

const StyledWrapper = styled.div`
  position: relative;
  min-width: 0;
  color: var(--aq-text);

  a:not(.postTitleLink),
  button {
    position: relative;
    z-index: 1;
  }

  &[data-layout="pinned"] {
    padding: 1.25rem 0;
    border-bottom: 1px solid var(--aq-border);
  }

  article {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    min-width: 0;
    background: transparent;
    border: 0;
  }

  .srOnly {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .dateList {
    margin: 0;
  }

  .publishedDate {
    margin: 0;
    font-size: 0.875rem;
    line-height: 1.45;
    font-weight: 500;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
  }

  .sortMetric {
    font-variant-numeric: tabular-nums;
  }

  .contentBlock {
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
    min-width: 0;
  }

  .postTitleLink {
    display: block;
    color: var(--aq-text);
    text-decoration: none;

    &::after {
      content: "";
      position: absolute;
      inset: 0;
    }

    &:hover h2 {
      color: var(--aq-accent-link, var(--aq-accent));
    }

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 4px;
      border-radius: 4px;
    }
  }

  h2 {
    margin: 0;
    color: var(--aq-text);
    font-size: 1.5rem;
    line-height: 1.3;
    font-weight: 700;
    letter-spacing: -0.025em;
    overflow-wrap: break-word;
    word-break: keep-all;
    text-wrap: balance;
    transition: color 120ms ease;
  }

  .summary {
    margin: 0;
    color: var(--aq-text-secondary);
    font-size: 1rem;
    line-height: 1.625;
    font-weight: 400;
    max-width: none;
    word-break: keep-all;
    overflow-wrap: break-word;
    text-wrap: pretty;
    display: -webkit-box;
    -webkit-line-clamp: ${uiTokens.feed.card.summaryLines};
    -webkit-box-orient: vertical;
    line-clamp: ${uiTokens.feed.card.summaryLines};
    overflow: hidden;
  }

  .cardFooterMeta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem 0.5rem;
    margin-top: 0.15rem;
    min-width: 0;

    @media (pointer: coarse) {
      row-gap: 0;
    }
  }

  .readingTimeChip {
    display: inline-flex;
    align-items: center;
    font-size: 0.8125rem;
    line-height: 1.45;
    font-weight: 500;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
  }

  .metaDivider {
    color: var(--aq-subtle);
    font-size: 0.8125rem;
    user-select: none;
  }

  .seriesBadge {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    text-decoration: none;
    color: var(--aq-text);

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 0.25rem;
    }

    @media (pointer: coarse) {
      min-height: 44px;
    }
  }

  .seriesBadgeVisual {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    max-width: 100%;
    padding: 0.15rem 0.5rem;
    border-radius: 0.25rem;
    border: 1px solid var(--aq-border);
    background: var(--aq-surface-subtle);
    color: var(--aq-text);
    font-size: 0.78rem;
    line-height: 1.45;
    font-weight: 600;
    transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;

    .seriesDot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--aq-accent);
      flex-shrink: 0;
    }

    .seriesName {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .seriesOrder {
      flex-shrink: 0;
      font-family: var(--aq-font-mono);
      font-size: 0.75rem;
      color: var(--aq-accent-link, var(--aq-accent));
      font-variant-numeric: tabular-nums;
    }
  }

  @media (hover: hover) {
    .seriesBadge:hover .seriesBadgeVisual {
      border-color: var(--aq-border-strong);
      background: var(--aq-surface);
      color: var(--aq-accent-link, var(--aq-accent));
    }
  }

  .tagRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.35rem;

    @media (pointer: coarse) {
      row-gap: 0;
    }
  }

  .tagLink {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    text-decoration: none;
    color: var(--aq-text-secondary);

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 0.25rem;
    }

    @media (pointer: coarse) {
      min-width: 44px;
      min-height: 44px;
    }
  }

  .tagChipVisual {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 24px;
    padding: 0.125rem 0.45rem;
    border-radius: 0.25rem;
    border: 1px solid transparent;
    background: var(--aq-surface-subtle);
    font-size: 0.78rem;
    line-height: 1.4;
    font-weight: 500;
    color: var(--aq-text-secondary);
    transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;
  }

  @media (hover: hover) {
    .tagLink:hover .tagChipVisual {
      border-color: var(--aq-border);
      background: var(--aq-surface);
      color: var(--aq-accent-link, var(--aq-accent));
    }
  }

  mark {
    background: var(--aq-accent-muted);
    color: var(--aq-accent-link, var(--aq-accent));
    border-radius: 3px;
    padding: 0 0.14em;
    font-weight: 700;
  }

  @media (prefers-reduced-motion: reduce) {
    h2,
    .seriesBadgeVisual,
    .tagChipVisual {
      transition: none;
    }
  }
`
