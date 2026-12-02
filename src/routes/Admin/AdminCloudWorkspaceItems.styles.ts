/**
 * 참조 구현:
 * - strapi/strapi packages/core/upload/admin/src/pages/Assets/components/AssetsGrid.tsx (MIT License, Copyright (c) 2015-present Strapi Solutions SAS)
 */
import styled from "@emotion/styled"
import { focusVisibleRing } from "src/design-system/focusRing"
import {
  adminBorder as border,
  adminCardShadow,
  adminSurface as surface,
  adminSurfaceMuted as surfaceMuted,
  adminTeal as accentTeal,
  adminTextPrimary as textPrimary,
  adminTextSecondary as textSecondary,
} from "src/routes/Admin/adminColorTokens"

export const FileTableScroll = styled.div`
  min-width: 0;
  overflow-x: visible;
`

export const SelectBoxCell = styled.td`
  width: 2.75rem;
`

export const RowCheckbox = styled.input`
  width: 1rem;
  height: 1rem;
  margin: 0;
  cursor: pointer;
  accent-color: ${accentTeal};
  ${focusVisibleRing}
  @media (pointer: coarse) {
    min-width: 22px;
    min-height: 22px;
  }
`

export const FileTypeIcon = styled.span`
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 28px;
  min-height: 18px;
  border: 0;
  border-radius: 4px;
  padding: 0.1rem 0.42rem;
  background: ${surfaceMuted};
  color: ${textPrimary};
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.66rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  white-space: nowrap;
`

export const FileIdentity = styled.div`
  display: grid;
  grid-template-columns: 2.6rem minmax(0, 1fr);
  gap: 0.6rem;
  align-items: center;
  min-width: 0;
`

export const FileNameStack = styled.div`
  display: grid;
  gap: 0.18rem;
  min-width: 0;
`

export const FileMetaLine = styled.span`
  display: flex;
  align-items: center;
  gap: 0.38rem;
  min-width: 0;
  color: ${textSecondary};
  font-size: 0.74rem;
  font-weight: 600;
  > span:not([data-folder-badge]) {
    flex-shrink: 0;
    white-space: nowrap;
  }
  > span[data-folder-badge="true"] {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`

export const FileNameButton = styled.button`
  border: 0;
  border-radius: 4px;
  padding: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  align-items: center;
  width: 100%;
  min-width: 0;
  background: transparent;
  color: ${textPrimary};
  cursor: pointer;
  font-size: 0.86rem;
  font-weight: 700;
  text-align: left;
  ${focusVisibleRing}
  strong {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  @media (pointer: coarse) {
    min-height: 44px;
  }
`

export const EmptyState = styled.div`
  display: grid;
  place-items: center;
  gap: 0.45rem;
  min-height: 10rem;
  padding: 1.4rem;
  text-align: center;
  color: ${textSecondary};
  strong {
    color: ${textPrimary};
    font-size: 0.92rem;
  }
  p {
    margin: 0;
    color: ${textSecondary};
    font-size: 0.8rem;
    line-height: 1.5;
  }
`

export const AssetGridCardCheckboxOverlay = styled.label`
  position: absolute;
  top: 0.5rem;
  left: 0.5rem;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border: 1px solid ${border};
  border-radius: 5px;
  background: ${surface};
  box-shadow: ${adminCardShadow};
  cursor: pointer;
  opacity: 0;
  transition: opacity 140ms ease;
  &[data-checked="true"] {
    opacity: 1;
  }
  @media (pointer: coarse) {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
    opacity: 1;
  }
`
