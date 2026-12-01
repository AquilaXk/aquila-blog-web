import styled from "@emotion/styled"
import Link from "next/link"
import React from "react"
import { control } from "src/design-system/tokens"
import { useLanguage } from "src/libs/language"

export type PostHeaderSeriesBadgeProps = {
  seriesName: string
  seriesOrder: number | null
}

const PostHeaderSeriesBadge: React.FC<PostHeaderSeriesBadgeProps> = ({
  seriesName,
  seriesOrder,
}) => {
  const { language, t } = useLanguage()
  const isEn = language === "en"

  return (
    <SeriesRow data-ui="post-header-series">
      <a
        href="#post-series-card"
        className="headerSeriesJump"
        aria-label={isEn ? "Jump to series table of contents" : "이 글이 속한 연재 목차로 이동"}
      >
        <span className="headerSeriesPill">
          <span className="headerSeriesDot" aria-hidden="true" />
          <span className="headerSeriesTitle">{seriesName}</span>
          {seriesOrder ? <span className="headerSeriesOrder">#{seriesOrder}</span> : null}
        </span>
      </a>
      <span className="headerSeriesSep" aria-hidden="true">·</span>
      <Link
        href={`/series#${encodeURIComponent(seriesName)}`}
        className="headerSeriesArchiveLink"
        aria-label={isEn ? "Open series archive" : "전체 연재 시리즈 아카이브로 이동"}
      >
        <span>{t("seriesViewAll")}</span>
        <span aria-hidden="true">→</span>
      </Link>
    </SeriesRow>
  )
}

export default PostHeaderSeriesBadge

const SeriesRow = styled.div`
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.25rem 0.5rem;
  margin-bottom: 0.625rem;
  max-width: 100%;

  .headerSeriesJump {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    text-decoration: none;
    color: var(--aq-text);

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 0.375rem;
    }

    @media (pointer: coarse) {
      min-height: ${control.lg}px;
    }
  }

  .headerSeriesPill {
    display: inline-flex;
    align-items: center;
    gap: 0.375rem;
    max-width: 100%;
    min-height: 28px;
    padding: 0.2rem 0.625rem;
    border: 1px solid var(--aq-border);
    border-radius: 0.375rem;
    background: var(--aq-surface-subtle);
    color: var(--aq-text);
    font-size: 0.8125rem;
    line-height: 1.3;
    font-weight: 600;
    transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;
  }

  .headerSeriesJump:hover .headerSeriesPill {
    border-color: var(--aq-border-strong);
    background: var(--aq-surface);
    color: var(--aq-accent-link, var(--aq-accent));
  }

  .headerSeriesDot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--aq-accent);
    flex-shrink: 0;
  }

  .headerSeriesTitle {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .headerSeriesOrder {
    font-family: var(--aq-font-mono);
    font-size: 0.75rem;
    color: var(--aq-accent-link, var(--aq-accent));
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }

  .headerSeriesSep {
    color: var(--aq-subtle);
    font-size: 0.8125rem;
    user-select: none;
  }

  .headerSeriesArchiveLink {
    display: inline-flex;
    align-items: center;
    gap: 0.2rem;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--aq-muted);
    text-decoration: none;
    transition: color 140ms ease;

    @media (hover: hover) {
      &:hover {
        color: var(--aq-accent-link, var(--aq-accent));
      }
    }

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 3px;
    }

    @media (pointer: coarse) {
      min-height: ${control.lg}px;
      padding: 0 0.25rem;
    }
  }
`
