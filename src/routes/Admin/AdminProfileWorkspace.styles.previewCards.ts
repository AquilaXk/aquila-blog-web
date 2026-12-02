/**
 * 참조 구현:
 * - TryGhost/Ghost apps/admin/src/settings/main-content.tsx (MIT License, Copyright (c) Ghost Foundation)
 */
import styled from "@emotion/styled"
import {
  adminSurfaceMuted,
  adminTextPrimary,
  adminTextSecondary,
} from "src/routes/Admin/adminColorTokens"

export const PreviewProfileCard = styled.div`
  display: grid;
  gap: 0.55rem;
  min-width: 0;

  .identityRow {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    gap: 0.6rem;
    align-items: center;
  }

  .identityCopy {
    display: grid;
    gap: 0.12rem;
    min-width: 0;
  }

  .avatar {
    width: 42px;
    height: 42px;
    border-radius: 50%;
    overflow: hidden;
    border: 0;
    background: ${adminSurfaceMuted};

    & > span {
      width: 100% !important;
      height: 100% !important;
    }

    img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
  }

  strong {
    color: ${adminTextPrimary};
    font-size: 0.86rem;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  span {
    color: ${adminTextSecondary};
    font-weight: 600;
    font-size: 0.74rem;
    overflow-wrap: anywhere;
  }

  p {
    margin: 0;
    color: ${adminTextSecondary};
    line-height: 1.45;
    font-size: 0.78rem;
    overflow-wrap: anywhere;
  }
`

export const PreviewAboutCard = styled.div`
  display: grid;
  gap: 0.5rem;
  min-width: 0;

  header {
    display: grid;
    gap: 0.1rem;
  }

  header span {
    color: ${adminTextSecondary};
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  header strong,
  h4 {
    color: ${adminTextPrimary};
    font-size: 0.82rem;
    margin: 0;
    overflow-wrap: anywhere;
  }

  p {
    margin: 0;
    color: ${adminTextSecondary};
    font-size: 0.76rem;
    line-height: 1.48;
    overflow-wrap: anywhere;
  }

  .sections {
    display: grid;
    gap: 0.5rem;
  }

  section {
    display: grid;
    gap: 0.22rem;
    font-size: 0.76rem;
  }

  ul {
    margin: 0;
    padding-left: 1rem;
    color: ${adminTextSecondary};
    display: grid;
    gap: 0.14rem;
  }
`

export const PreviewHomeCard = styled.div`
  display: grid;
  gap: 0.35rem;
  min-width: 0;

  span {
    color: ${adminTextSecondary};
    font-size: 0.68rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
  }

  strong,
  h4 {
    margin: 0;
    font-size: 0.82rem;
    color: ${adminTextPrimary};
    overflow-wrap: anywhere;
  }

  p {
    margin: 0;
    color: ${adminTextSecondary};
    font-size: 0.76rem;
    line-height: 1.48;
    overflow-wrap: anywhere;
  }
`

export const PreviewLinksCard = styled.div`
  display: grid;
  gap: 0.6rem;
  min-width: 0;

  section {
    display: grid;
    gap: 0.3rem;
  }

  strong {
    font-size: 0.78rem;
    color: ${adminTextPrimary};
  }

  ul {
    margin: 0;
    padding: 0;
    list-style: none;
    display: grid;
    gap: 0.3rem;
  }

  li {
    display: inline-flex;
    align-items: center;
    gap: 0.42rem;
    font-size: 0.76rem;
    color: ${adminTextSecondary};
    min-width: 0;

    span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
  }

  p {
    margin: 0;
    color: ${adminTextSecondary};
    font-size: 0.75rem;
    line-height: 1.45;
  }
`
