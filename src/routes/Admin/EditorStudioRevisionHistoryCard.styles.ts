/**
 * 참조 구현:
 * - TryGhost/Ghost apps/admin/src/editor/post-settings-sidebar.tsx (MIT License, Copyright (c) Ghost Foundation)
 * - TryGhost/Koenig & payloadcms/payload (MIT License)
 */
import styled from "@emotion/styled"
import {
  adminBorder,
  adminBorderSubtle,
  adminSurface,
  adminSurfaceMuted,
  adminTextMuted,
  adminTextPrimary,
  adminTextSecondary,
} from "./adminColorTokens"

export const RevisionCardDetails = styled.details`
  margin: 0;
  border: 0;
  border-bottom: 1px solid ${adminBorderSubtle};
  border-radius: 0;
  background: transparent;

  &[open] > summary .chevronWrap {
    transform: rotate(0deg);
  }
`

export const RevisionCardSummary = styled.summary`
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 0;
  cursor: pointer;
  user-select: none;

  &::-webkit-details-marker {
    display: none;
  }

  .summaryLead {
    display: inline-flex;
    align-items: center;
    gap: 0.5ch;
    font: 600 12.5px/1.2 var(--aq-font-sans);
    color: ${adminTextPrimary};
  }

  .chevronWrap {
    display: inline-flex;
    align-items: center;
    color: ${adminTextMuted};
    transform: rotate(-90deg);

    @media (prefers-reduced-motion: no-preference) {
      transition: transform 0.18s ease;
    }
  }

  .summaryBadge {
    padding: 2px 7px;
    border-radius: 4px;
    border: 1px solid ${adminBorder};
    background: ${adminSurfaceMuted};
    color: ${adminTextSecondary};
    font: 600 10.5px/1.2 ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-variant-numeric: tabular-nums;
  }
`

export const RevisionCardBody = styled.div`
  display: grid;
  gap: 8px;
  padding: 0 0 14px;

  .revisionToolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;

    small {
      margin: 0;
      font-size: 0.72rem;
      color: ${adminTextMuted};
    }
  }

  .revisionError {
    margin: 0;
    font-size: 0.75rem;
    color: ${({ theme }) => theme.colors.red11};
  }

  .revisionStatus {
    margin: 0;
    font-size: 0.75rem;
    color: ${adminTextPrimary};
  }

  .revisionEmpty {
    margin: 0;
    font-size: 0.75rem;
    color: ${adminTextMuted};
  }

  .revisionList {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 6px;
    max-height: 13rem;
    overflow-y: auto;
  }

  .revisionItemBlock {
    display: grid;
    gap: 6px;
  }

  .revisionItem {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 7px 9px;
    border-radius: 6px;
    border: 1px solid ${adminBorderSubtle};
    background: ${adminSurface};
  }

  .revisionActions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .revisionMeta {
    min-width: 0;
    display: grid;
    gap: 2px;

    strong {
      font-size: 0.75rem;
      font-weight: 600;
      color: ${adminTextPrimary};
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    span {
      font-size: 0.68rem;
      color: ${adminTextMuted};
      font-variant-numeric: tabular-nums;
    }
  }
`
