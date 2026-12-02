import styled from "@emotion/styled"
import { useEffect } from "react"
import { useLanguage } from "src/libs/language"
import { adminT } from "./adminI18n"
import {
  adminBorder,
  adminBorderStrong,
  adminFocusRing,
  adminStatusDangerText,
  adminSurface,
  adminTextPrimary,
} from "./adminColorTokens"
import {
  CANONICAL_URL_MAX_LENGTH,
  SERIES_NAME_MAX_LENGTH,
  normalizeSafeCanonicalUrl,
} from "./editorStudioMetaModel"
import { POST_SLUG_MAX_LENGTH } from "src/libs/utils/postSlugPolicy"
import { resolvePostSlugValidationError } from "./useEditorStudioPersistenceHelpers"
import { toLocalDateTimeInputValue, fromLocalDateTimeInputValue } from "./useEditorStudioPublishingMetadata"
import { EditorInspectorTagInputRow, EditorSectionEyebrow, SecondaryButton } from "./EditorStudioDedicatedEditorSurfaceParts"

const PublishingFieldGroup = styled.div`
  display: grid;
  gap: 0.65rem;

  label {
    display: grid;
    gap: 0.35rem;
  }

  input:not([type="checkbox"]):not([type="radio"]) {
    width: 100%;
    min-width: 0;
    min-height: 38px;
    border: 1px solid ${adminBorder};
    border-radius: 6px;
    background: ${adminSurface};
    color: ${adminTextPrimary};
    font-size: 0.85rem;
    padding: 8px 10px;
    box-sizing: border-box;

    &:focus-visible {
      outline: none;
      border-color: ${adminBorderStrong};
      box-shadow: ${({ theme }) => adminFocusRing(theme)};
    }

    @media (pointer: coarse), (max-width: 820px) {
      min-height: 44px;
      font-size: 1rem;
    }
  }
`

const CompactRow = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr) 84px;
  gap: 0.45rem;
`

const FieldErrorText = styled.small`
  color: ${adminStatusDangerText};
`

type Props = {
  postVisibility: string
  postScheduledAt: string
  postSeriesName: string
  postSeriesOrder: number | null
  postCanonicalUrl: string
  postSlug?: string
  seriesCatalog: string[]
  onScheduledAtChange: (value: string) => void
  onSeriesNameChange: (value: string) => void
  onSeriesOrderChange: (value: number | null) => void
  onCanonicalUrlChange: (value: string) => void
  onSlugChange?: (value: string) => void
}

export const EditorStudioInspectorPublishingFields = ({
  postVisibility,
  postScheduledAt,
  postSeriesName,
  postSeriesOrder,
  postCanonicalUrl,
  postSlug = "",
  seriesCatalog,
  onScheduledAtChange,
  onSeriesNameChange,
  onSeriesOrderChange,
  onCanonicalUrlChange,
  onSlugChange,
}: Props) => {
  const { language } = useLanguage()
  const isPrivate = postVisibility === "PRIVATE"
  const isInvalidCanonical = Boolean(postCanonicalUrl.trim()) && !normalizeSafeCanonicalUrl(postCanonicalUrl)
  const slugError = resolvePostSlugValidationError(postSlug, language)

  useEffect(() => {
    if (isPrivate && postScheduledAt.trim()) {
      onScheduledAtChange("")
    }
  }, [isPrivate, onScheduledAtChange, postScheduledAt])

  return (
    <PublishingFieldGroup data-testid="editor-inspector-publishing">
      <EditorSectionEyebrow aria-hidden="true">
        {adminT("editorSectionPublishingEyebrow", language)}
      </EditorSectionEyebrow>
      <label>
        <span>{adminT("editorScheduleInputLabel", language)}</span>
        <EditorInspectorTagInputRow>
          <input
            type="datetime-local"
            disabled={isPrivate}
            value={toLocalDateTimeInputValue(postScheduledAt)}
            onChange={(event) => onScheduledAtChange(fromLocalDateTimeInputValue(event.target.value))}
          />
          <SecondaryButton
            type="button"
            disabled={!postScheduledAt.trim()}
            onClick={() => onScheduledAtChange("")}
          >
            {adminT("editorScheduleClear", language)}
          </SecondaryButton>
        </EditorInspectorTagInputRow>
        {isPrivate ? <small>{adminT("editorSchedulePrivateHint", language)}</small> : null}
      </label>

      <label>
        <span>{adminT("editorSeriesNameLabel", language)}</span>
        <CompactRow>
          <input
            type="text"
            list="inspector-series-suggestions"
            maxLength={SERIES_NAME_MAX_LENGTH}
            placeholder={adminT("editorSeriesNamePlaceholder", language)}
            value={postSeriesName}
            onChange={(event) => onSeriesNameChange(event.target.value)}
          />
          <input
            type="number"
            min={1}
            step={1}
            aria-label={adminT("editorSeriesOrderLabel", language)}
            placeholder={adminT("editorSeriesOrderPlaceholder", language)}
            disabled={!postSeriesName.trim()}
            value={postSeriesOrder ?? ""}
            onChange={(event) => {
              const raw = event.target.value.trim()
              if (!raw) {
                onSeriesOrderChange(null)
                return
              }
              const parsed = Number(raw)
              if (Number.isFinite(parsed) && parsed >= 1) {
                onSeriesOrderChange(Math.trunc(parsed))
              }
            }}
          />
        </CompactRow>
        <datalist id="inspector-series-suggestions">
          {seriesCatalog.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </label>

      <label>
        <span>{adminT("editorCanonicalUrlLabel", language)}</span>
        <input
          type="url"
          maxLength={CANONICAL_URL_MAX_LENGTH}
          placeholder={adminT("editorCanonicalUrlPlaceholder", language)}
          value={postCanonicalUrl}
          onChange={(event) => onCanonicalUrlChange(event.target.value)}
        />
        {isInvalidCanonical ? (
          <FieldErrorText role="alert">{adminT("editorCanonicalUrlInvalid", language)}</FieldErrorText>
        ) : null}
      </label>

      {onSlugChange ? (
        <label>
          <span>{adminT("editorSlugLabel", language)}</span>
          <input
            type="text"
            maxLength={POST_SLUG_MAX_LENGTH}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder={adminT("editorSlugPlaceholder", language)}
            value={postSlug}
            onChange={(event) => onSlugChange(event.target.value)}
          />
          {slugError ? <FieldErrorText role="alert">{slugError}</FieldErrorText> : null}
        </label>
      ) : null}
    </PublishingFieldGroup>
  )
}
