import styled from "@emotion/styled"
import { breakpoint, control } from "src/design-system/tokens"

export const SeriesArchiveShell = styled.div`
  width: 100%;
  min-width: 0;
  color: var(--aq-text);
  padding: 0 0 2.5rem;

  .seriesPageHeader {
    display: flex;
    align-items: flex-end;
    justify-content: space-between;
    gap: 1.25rem;
    padding: 1.5rem 0;
    border-bottom: 1px solid var(--aq-border);

    @media (max-width: ${breakpoint.md - 1}px) {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  .seriesPageTitleGroup {
    display: grid;
    gap: 0.45rem;
    min-width: 0;
    max-width: 40rem;
  }

  .seriesPageKicker {
    font-size: 0.78rem;
    line-height: 1.2;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--aq-accent-link, var(--aq-accent));
  }

  .seriesPageHeading {
    margin: 0;
    font-size: 1.75rem;
    line-height: 1.2;
    font-weight: 800;
    letter-spacing: -0.03em;
    color: var(--aq-text);
    text-wrap: balance;

    @media (min-width: ${breakpoint.sm}px) {
      font-size: 2.125rem;
      line-height: 1.18;
    }
  }

  .seriesPageDesc {
    margin: 0;
    font-size: 0.96875rem;
    line-height: 1.6;
    color: var(--aq-text-secondary);
    word-break: keep-all;
    text-wrap: pretty;
  }

  .seriesPageCount {
    flex-shrink: 0;
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
  }

  .seriesBody {
    padding: 2rem 0 2.5rem;
    display: grid;
    gap: 1.5rem;
  }

  .seriesGroupCard {
    padding: 1.5rem;
    border: 1px solid var(--aq-border);
    border-radius: 0.375rem;
    background: var(--aq-surface);
    scroll-margin-top: calc(var(--app-header-height, 65px) + 1.25rem);
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
    gap: 1.15rem;

    &:target {
      border-color: var(--aq-accent);
    }

    @media (max-width: ${breakpoint.sm - 1}px) {
      padding: 1.15rem;
    }
  }

  .seriesCardHead {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 1rem;
    padding-bottom: 1rem;
    border-bottom: 1px solid var(--aq-border);

    @media (max-width: ${breakpoint.md - 1}px) {
      flex-direction: column;
      align-items: flex-start;
    }
  }

  .seriesCardTitleBlock {
    display: grid;
    gap: 0.3rem;
    min-width: 0;
  }

  .seriesCardMetaRow {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
    font-size: 0.78rem;
    line-height: 1.3;
    font-weight: 600;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
  }

  .seriesCardIndex {
    font-family: var(--aq-font-mono);
    font-size: 0.75rem;
    letter-spacing: 0.04em;
    color: var(--aq-accent-link, var(--aq-accent));
    font-weight: 700;
  }

  .seriesCardTitle {
    margin: 0;
    font-size: 1.375rem;
    line-height: 1.35;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--aq-text);
    overflow-wrap: break-word;
    word-break: keep-all;
    text-wrap: balance;
  }

  .seriesStartLink {
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 36px;
    padding: 0 0.875rem;
    border: 1px solid var(--aq-border-strong);
    border-radius: 0.375rem;
    background: var(--aq-surface-subtle);
    color: var(--aq-text);
    font-size: 0.8125rem;
    font-weight: 600;
    text-decoration: none;
    white-space: nowrap;
    transition: border-color 140ms ease, color 140ms ease, background-color 140ms ease;

    @media (hover: hover) {
      &:hover {
        border-color: var(--aq-accent);
        color: var(--aq-accent-link, var(--aq-accent));
        background: var(--aq-surface);
      }
    }

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
    }

    @media (pointer: coarse) {
      min-height: ${control.lg}px;
    }
  }

  .seriesEpisodeList {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    min-width: 0;
  }

  .seriesEpisodeItem {
    min-width: 0;
  }

  .seriesEpisodeItem + .seriesEpisodeItem {
    border-top: 1px solid var(--aq-border);
  }

  .seriesEpisodeLink {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: baseline;
    gap: 0.75rem;
    margin: 0 -0.625rem;
    padding: 0.75rem 0.625rem;
    border-radius: 0.375rem;
    color: var(--aq-text);
    text-decoration: none;
    transition: color 140ms ease, background-color 140ms ease;

    @media (max-width: ${breakpoint.sm - 1}px) {
      grid-template-columns: auto minmax(0, 1fr);
      margin: 0 -0.375rem;
      padding: 0.75rem 0.375rem;
    }

    @media (hover: hover) {
      &:hover {
        background: var(--aq-surface-subtle);
        color: var(--aq-accent-link, var(--aq-accent));
      }
    }

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 0.375rem;
    }

    @media (pointer: coarse) {
      min-height: ${control.lg}px;
      align-items: center;
    }
  }

  .episodeOrder {
    font-family: var(--aq-font-mono);
    font-size: 0.8125rem;
    font-weight: 600;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
    min-width: 1.75rem;
  }

  .episodeTitle {
    font-size: 0.96875rem;
    line-height: 1.5;
    font-weight: 600;
    color: currentColor;
    overflow-wrap: break-word;
    word-break: keep-all;
  }

  .episodeDate {
    font-size: 0.8125rem;
    color: var(--aq-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;

    @media (max-width: ${breakpoint.sm - 1}px) {
      grid-column: 2;
      font-size: 0.75rem;
    }
  }

  .seriesTagRow {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    padding-top: 0.125rem;

    @media (pointer: coarse) {
      row-gap: 0;
    }
  }

  .seriesTagChip {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--aq-text-secondary);
    text-decoration: none;

    &:focus-visible {
      outline: 2px solid var(--aq-focus-ring);
      outline-offset: 2px;
      border-radius: 0.25rem;
    }

    @media (pointer: coarse) {
      min-width: ${control.lg}px;
      min-height: ${control.lg}px;
    }
  }

  .seriesTagVisual {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 24px;
    padding: 0.15rem 0.5rem;
    border: 1px solid transparent;
    border-radius: 0.25rem;
    background: var(--aq-surface-subtle);
    color: var(--aq-text-secondary);
    font-size: 0.78rem;
    line-height: 1.4;
    font-weight: 500;
    transition: border-color 120ms ease, background-color 120ms ease, color 120ms ease;
  }

  @media (hover: hover) {
    .seriesTagChip:hover .seriesTagVisual {
      border-color: var(--aq-border);
      background: var(--aq-page-bg);
      color: var(--aq-accent-link, var(--aq-accent));
    }
  }

  .seriesSkeletonList {
    display: grid;
    gap: 1.25rem;
  }

  .seriesSkeletonCard {
    min-height: 11rem;
    border: 1px solid var(--aq-border);
    border-radius: 0.375rem;
    background: var(--aq-surface);
  }
`
