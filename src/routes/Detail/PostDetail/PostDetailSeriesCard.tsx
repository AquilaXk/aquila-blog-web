import styled from "@emotion/styled"
import { useQuery } from "@tanstack/react-query"
import Link from "next/link"
import { queryKey } from "src/constants/queryKey"
import { useLanguage } from "src/libs/language"
import { toCanonicalPostPath } from "src/libs/utils/postPath"
import { getPostSeries, type PublicSeriesPostItem } from "src/apis/backend/posts/PostApiSeriesRequests"

export type PostDetailSeriesCardProps = {
  seriesName: string | null
  items: PublicSeriesPostItem[]
  currentPostId: string
}

export type PostDetailSeriesLookupCardProps = {
  seriesName: string
  postId: string
}

const SeriesCard = styled.section`
  margin-top: 2rem;
  padding: 1.15rem 1.25rem;
  border: 1px solid var(--aq-border);
  border-radius: 0.375rem;
  background: var(--aq-surface);
  scroll-margin-top: calc(var(--app-header-height, 65px) + 1.5rem);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  box-sizing: border-box;
  gap: 0.75rem;
`

const SeriesHeader = styled.div`
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem 0.75rem;
  min-width: 0;
  padding-bottom: 0.75rem;
  border-bottom: 1px solid var(--aq-border);

  .seriesHeaderMain {
    min-width: 0;
    flex: 1 1 12rem;
  }

  .seriesKicker {
    display: block;
    color: var(--aq-muted);
    font-size: 0.75rem;
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
  }

  h2 {
    margin: 0.2rem 0 0;
    font-size: 1rem;
    line-height: 1.4;
    font-weight: 700;
    color: var(--aq-text);
    overflow-wrap: break-word;
    word-break: keep-all;
    text-wrap: balance;
  }

  .seriesHeaderRight {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    flex-shrink: 0;
  }

  .seriesCount {
    flex-shrink: 0;
    font-family: var(--aq-font-mono);
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
  }

  .seriesArchiveLink {
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--aq-accent-link, var(--aq-accent));
    text-decoration: none;
    white-space: nowrap;

    &:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 2px;
    }

    @media (pointer: coarse) {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
    }
  }
`

const SeriesList = styled.ol`
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-width: 0;
  gap: 0.2rem;

  li {
    min-width: 0;
  }
`

const SeriesItemLink = styled(Link, {
  shouldForwardProp: (prop) => prop !== "$active",
})<{ $active: boolean }>`
  display: flex;
  align-items: center;
  gap: 0.65rem;
  min-width: 0;
  max-width: 100%;
  box-sizing: border-box;
  min-height: 36px;
  padding: 0.35rem 0.6rem;
  border-radius: 0.25rem;
  text-decoration: none;
  font-size: 0.88rem;
  line-height: 1.45;
  color: ${({ $active }) => ($active ? "var(--aq-accent-link, var(--aq-accent))" : "var(--aq-text-secondary)")};
  font-weight: ${({ $active }) => ($active ? 700 : 500)};
  background: ${({ $active }) => ($active ? "var(--aq-surface-subtle)" : "transparent")};

  .orderBadge {
    flex-shrink: 0;
    min-width: 1.5rem;
    color: var(--aq-muted);
    font-family: var(--aq-font-mono);
    font-size: 0.78rem;
    font-variant-numeric: tabular-nums;
  }

  .itemTitle {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (hover: hover) {
    &:hover {
      background: var(--aq-surface-subtle);
      color: var(--aq-text);
    }
  }

  &:focus-visible {
    outline: 2px solid var(--aq-focus-ring);
    outline-offset: 2px;
  }

  @media (pointer: coarse) {
    min-height: 44px;
  }
`

export const PostDetailSeriesCard = ({
  seriesName,
  items,
  currentPostId,
}: PostDetailSeriesCardProps) => {
  const { language, t } = useLanguage()
  if (!seriesName || items.length === 0) return null
  const isEn = language === "en"
  const currentIdx = items.findIndex((item) => item.id === currentPostId)

  return (
    <SeriesCard
      id="post-series-card"
      aria-label={isEn ? `Series: ${seriesName}` : `연재 시리즈: ${seriesName}`}
      data-testid="post-series-card"
    >
      <SeriesHeader>
        <div className="seriesHeaderMain">
          <span className="seriesKicker">{t("seriesKicker")}</span>
          <h2>{seriesName}</h2>
        </div>
        <div className="seriesHeaderRight">
          <span className="seriesCount">
            {currentIdx >= 0 ? `${currentIdx + 1} / ${items.length}` : `${items.length}`}
          </span>
          <Link
            href={`/series#${encodeURIComponent(seriesName)}`}
            className="seriesArchiveLink"
          >
            {t("seriesViewAll")}
          </Link>
        </div>
      </SeriesHeader>
      <SeriesList>
        {items.map((item, idx) => {
          const isActive = item.id === currentPostId
          const orderNum = item.seriesOrder ?? idx + 1
          return (
            <li key={item.id}>
              <SeriesItemLink
                href={toCanonicalPostPath(item.id)}
                $active={isActive}
                aria-current={isActive ? "page" : undefined}
              >
                <span className="orderBadge">{String(orderNum).padStart(2, "0")}.</span>
                <span className="itemTitle">{item.title}</span>
              </SeriesItemLink>
            </li>
          )
        })}
      </SeriesList>
    </SeriesCard>
  )
}

export const PostDetailSeriesLookupCard = ({
  seriesName,
  postId,
}: PostDetailSeriesLookupCardProps) => {
  const seriesQuery = useQuery({
    queryKey: queryKey.postSeries(postId, seriesName),
    queryFn: ({ signal }) => getPostSeries(postId, signal),
    enabled: Boolean(postId && seriesName),
    staleTime: 300_000,
    retry: 1,
  })
  const items = seriesQuery.data?.items ?? []
  const resolvedSeriesName = seriesQuery.data?.seriesName ?? seriesName
  if (!resolvedSeriesName || items.length === 0) return null
  return (
    <PostDetailSeriesCard
      seriesName={resolvedSeriesName}
      items={items}
      currentPostId={postId}
    />
  )
}
