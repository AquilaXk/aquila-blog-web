/**
 * 참조 구현:
 * - TryGhost/Ghost apps/admin/src/editor/{post-settings-sidebar.tsx,editor-screen.tsx} (MIT License, Copyright (c) Ghost Foundation)
 */
import type { ChangeEventHandler, KeyboardEventHandler, ReactNode, Ref } from "react"
import { EditorIconClose, EditorIconPlus } from "src/components/markdown-editor/MarkdownEditorIcons"
import { useLanguage, type SiteLanguage } from "src/libs/language"
import { EditorMobileSheetContainer } from "./EditorMobileSheetContainer"
import { adminT } from "./adminI18n"
import {
  EditorInspector,
  EditorInspectorTagInputRow,
  EditorPanelHeader,
  EditorSectionEyebrow,
  EditorTagRow,
  SecondaryButton,
  SelectedTagChip,
} from "./EditorStudioDedicatedEditorSurfaceParts"
export { LocalDraftRestoreSuggestion } from "./EditorStudioLocalDraftRestoreCard"
import { EditorStudioCloudAssetPicker } from "./EditorStudioCloudAssetPicker"
import { EditorStudioRevisionHistoryCard } from "./EditorStudioRevisionHistoryCard"
import { formatCategoryDraftInputValue } from "./editorStudioDedicatedSurfaceModel"
import type { ApiPostDto } from "src/apis/backend/posts/PostApiDtos"
import { PREVIEW_SUMMARY_MAX_LENGTH } from "./editorStudioMetaModel"
import { getPublishVisibilityOptions } from "./EditorStudioWorkspaceControllerRootModel"
import { EditorStudioInspectorPublishingFields } from "./EditorStudioInspectorPublishingFields"
import type { PostVisibility } from "./editorStudioState"
import type { NoticeTone } from "./EditorStudioDedicatedOutlineAndHud"

export {
  EditorStudioDedicatedEditorLoadingState,
  activateEditorOutlineItem,
  renderEditorFloatingStatusHud,
  renderEditorOutlinePanel,
  renderFloatingMiniTocSpine,
  renderPublishNoticeBanner,
  type NoticeTone,
} from "./EditorStudioDedicatedOutlineAndHud"

export type EditorStudioDedicatedEditorSurfaceProps = {
  defaultPanelUiMask?: number
  thumbnailImageFileInputRef: Ref<HTMLInputElement>
  onThumbnailImageFileChange: ChangeEventHandler<HTMLInputElement>
  onExit: () => void
  saveStateText: string
  saveStateTone: string
  primaryActionDisabled: boolean
  primaryActionLabel: string
  onPrimaryAction: () => void
  postTags: string[]
  tagDraft: string
  onTagDraftChange: (value: string) => void
  onAddTags: (values: string[]) => void
  onAddTag: (value: string) => void
  onRemoveTag: (value: string) => void
  titleInputRef: (node: HTMLTextAreaElement | null) => void
  onOutlineBodyHeadingActivate: (selection: { from: number; to: number }) => void
  activeCursorOffset?: number | null
  activeSelectionRange?: { from: number; to: number } | null
  postTitle: string
  onPostTitleChange: ChangeEventHandler<HTMLTextAreaElement>
  onPostTitleKeyDown: KeyboardEventHandler<HTMLTextAreaElement>
  postContent: string
  postSummary: string
  onPostSummaryChange: (value: string) => void
  postCategory: string
  onPostCategoryChange: (value: string) => void
  onCommitPostCategory: () => void
  categorySuggestions: string[]
  tagSuggestions?: string[]
  postVisibility: PostVisibility
  onPostVisibilityChange: (value: PostVisibility) => void
  editorCanvas: ReactNode
  showPublishNotice: boolean
  publishNoticeTone: NoticeTone
  publishNoticeText: string
  onReloadLatestServerPost?: (() => void) | null
  isLocalDraftRestoreSuggestionVisible: boolean
  isLocalDraftRestoreSuggestionActionsDisabled: boolean
  onRestoreLocalDraft: () => void
  localDraftCandidates: Array<{ key: string; label: string }>
  selectedLocalDraftCandidateKey: string
  onSelectLocalDraftCandidate: (key: string) => void
  onDiscardLocalDraftCandidate: () => void
  onDismissLocalDraftRestoreSuggestion: () => void
  onClearLocalDraft: () => void
  publishModal: ReactNode
  onUploadPostImage?: (
    file: File
  ) => Promise<{ alt?: string; title?: string; url?: string; src?: string }>
  onUploadPostAttachment?: (file: File) => Promise<{ url?: string; name?: string }>
  onInsertMarkdownSnippet?: (snippet: string) => void
  postThumbnailUrl?: string
  safePreviewThumbnail?: string
  isThumbnailUploading?: boolean
  isThumbnailUploadDisabled?: boolean
  onOpenThumbnailFileInput?: () => void
  onResetThumbnailToAutoMode?: () => void
  managedPostId?: number | null
  postId?: string
  postVersion?: number | null
  isTempDraftMode?: boolean
  onRevisionRestored?: (restoredPost?: unknown) => Promise<void> | void
  postScheduledAt?: string
  onPostScheduledAtChange?: (value: string) => void
  postSeriesName?: string
  onPostSeriesNameChange?: (value: string) => void
  postSeriesOrder?: number | null
  onPostSeriesOrderChange?: (value: number | null) => void
  postCanonicalUrl?: string
  onPostCanonicalUrlChange?: (value: string) => void
  postSlug?: string
  onPostSlugChange?: (value: string) => void
  seriesCatalog?: string[]
  adminTempDrafts?: ApiPostDto[]
  isTempDraftsLoading?: boolean
  isTempDraftDrawerOpen?: boolean
  onOpenTempDraftDrawer?: () => void
  onCloseTempDraftDrawer?: () => void
  onCreateNewTempDraft?: () => Promise<void>
  onSelectTempDraft?: (draftId: string | number) => Promise<void>
  onDeleteTempDraft?: (draftId: string | number) => Promise<void>
}

export const renderEditorInspectorPanel = ({
  language = "ko",
  isInspectorOpen,
  onCloseInspector,
  postSummary,
  onPostSummaryChange,
  postTags,
  onRemoveTag,
  tagDraft,
  onTagDraftChange,
  onTagDraftKeyDown,
  onAddTag,
  linkWarningCount,
  postVisibility,
  onPostVisibilityChange,
  postCategory,
  onPostCategoryChange,
  onCommitPostCategory,
  decodedCategorySuggestions,
  onUploadPostImage,
  onUploadPostAttachment,
  onInsertMarkdownSnippet,
  managedPostId,
  postVersion = null,
  actionsDisabled,
  onRevisionRestored,
  currentTitle = "",
  currentTags = [],
  currentContent = "",
  postScheduledAt = "",
  onPostScheduledAtChange,
  postSeriesName = "",
  onPostSeriesNameChange,
  postSeriesOrder = null,
  onPostSeriesOrderChange,
  postCanonicalUrl = "",
  onPostCanonicalUrlChange,
  postSlug = "",
  onPostSlugChange,
  seriesCatalog = [],
}: {
  language?: SiteLanguage
  isInspectorOpen: boolean
  onCloseInspector: () => void
  postSummary: string
  onPostSummaryChange: (value: string) => void
  postTags: string[]
  onRemoveTag: (value: string) => void
  tagDraft: string
  onTagDraftChange: (value: string) => void
  onTagDraftKeyDown: KeyboardEventHandler<HTMLInputElement>
  onAddTag: (value: string) => void
  linkWarningCount: number
  postVisibility: PostVisibility
  onPostVisibilityChange: (value: PostVisibility) => void
  postCategory: string
  onPostCategoryChange: (value: string) => void
  onCommitPostCategory: () => void
  decodedCategorySuggestions: string[]
  onUploadPostImage?: EditorStudioDedicatedEditorSurfaceProps["onUploadPostImage"]
  onUploadPostAttachment?: EditorStudioDedicatedEditorSurfaceProps["onUploadPostAttachment"]
  onInsertMarkdownSnippet?: EditorStudioDedicatedEditorSurfaceProps["onInsertMarkdownSnippet"]
  managedPostId: number | null
  postVersion?: number | null
  actionsDisabled: boolean
  onRevisionRestored?: (restoredPost?: unknown) => Promise<void> | void
  currentTitle?: string
  currentTags?: string[]
  currentContent?: string
  postScheduledAt?: string
  onPostScheduledAtChange?: (value: string) => void
  postSeriesName?: string
  onPostSeriesNameChange?: (value: string) => void
  postSeriesOrder?: number | null
  onPostSeriesOrderChange?: (value: number | null) => void
  postCanonicalUrl?: string
  onPostCanonicalUrlChange?: (value: string) => void
  postSlug?: string
  onPostSlugChange?: (value: string) => void
  seriesCatalog?: string[]
}) => {
  if (!isInspectorOpen) return null
  const visibilityOptions = getPublishVisibilityOptions(language)
  const linkWarningMessage =
    language === "en"
      ? `${linkWarningCount} incomplete link(s) detected. Please complete the URL.`
      : `링크 주소가 비어 있거나 http:// 또는 https://만 입력된 링크가 ${linkWarningCount}개 있습니다. 주소를 완성해 주세요.`
  return (
    <EditorMobileSheetContainer open={isInspectorOpen} onClose={onCloseInspector} closeLabel={adminT("editorSettingsCloseAria", language)}>
      {({ panelRef, panelProps }) => (
        <EditorInspector ref={panelRef} data-testid="editor-inspector-aside" aria-label={adminT("editorPublishSettingsAria", language)} {...panelProps}>
        <EditorPanelHeader>
          <h3>{adminT("editorSettingsHeading", language)}</h3>
          <button type="button" aria-label={adminT("editorSettingsCloseAria", language)} onClick={onCloseInspector}>
            <EditorIconClose size={14} />
          </button>
        </EditorPanelHeader>
        <label>
          <EditorSectionEyebrow aria-hidden="true">
            {adminT("editorSectionVisibilityEyebrow", language)}
          </EditorSectionEyebrow>
          <span>{adminT("editorVisibilityLabel", language)}</span>
          <select
            value={postVisibility}
            onChange={(event) => onPostVisibilityChange(event.target.value as PostVisibility)}
          >
            {visibilityOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <section>
          <EditorSectionEyebrow aria-hidden="true">
            {adminT("editorSectionTaxonomyEyebrow", language)}
          </EditorSectionEyebrow>
          <span>{adminT("editorTagsHeading", language)}</span>
          <EditorTagRow aria-label={adminT("editorPublishTagsAria", language)}>
            {postTags.map((tag) => (
              <SelectedTagChip key={`inspector-${tag}`}>
                <span className="label">{tag}</span>
                <button
                  type="button"
                  onClick={() => onRemoveTag(tag)}
                  aria-label={`${tag} ${adminT("editorTagDeleteSuffix", language)}`}
                >
                  <EditorIconClose size={11} />
                </button>
              </SelectedTagChip>
            ))}
          </EditorTagRow>
          <EditorInspectorTagInputRow>
            <input
              list="editor-tag-suggestions"
              placeholder={adminT("editorTagAddPlaceholder", language)}
              value={tagDraft}
              onChange={(event) => onTagDraftChange(event.target.value)}
              onKeyDown={onTagDraftKeyDown}
            />
            <button type="button" onClick={() => onAddTag(tagDraft)} aria-label={adminT("editorTagAddAria", language)}>
              <EditorIconPlus size={14} />
            </button>
          </EditorInspectorTagInputRow>
        </section>
        <label>
          <span>{adminT("editorCategoryOptional", language)}</span>
          <EditorInspectorTagInputRow>
            <input
              list="editor-category-suggestions"
              placeholder={adminT("editorCategoryPlaceholder", language)}
              value={formatCategoryDraftInputValue(postCategory)}
              onChange={(event) => onPostCategoryChange(event.target.value)}
              onBlur={onCommitPostCategory}
            />
            <SecondaryButton
              type="button"
              aria-label={adminT("editorCategoryClearAria", language)}
              onClick={() => onPostCategoryChange("")}
              disabled={!postCategory}
            >
              {adminT("editorCategoryClear", language)}
            </SecondaryButton>
          </EditorInspectorTagInputRow>
          <datalist id="editor-category-suggestions">
            {decodedCategorySuggestions.map((category) => (
              <option key={category} value={category} />
            ))}
          </datalist>
          <small>{adminT("editorCategoryHint", language)}</small>
        </label>
        <label>
          <EditorSectionEyebrow aria-hidden="true">
            {adminT("editorSectionExcerptEyebrow", language)}
          </EditorSectionEyebrow>
          <span>{adminT("editorSummaryLabel", language)}</span>
          <textarea
            value={postSummary}
            maxLength={PREVIEW_SUMMARY_MAX_LENGTH}
            onChange={(event) => onPostSummaryChange(event.target.value)}
          />
          <small>
            {postSummary.length}/{PREVIEW_SUMMARY_MAX_LENGTH}
          </small>
        </label>
        <EditorStudioCloudAssetPicker
          onUploadPostImage={onUploadPostImage}
          onUploadPostAttachment={onUploadPostAttachment}
          onInsertMarkdownSnippet={onInsertMarkdownSnippet}
        />
        <EditorStudioRevisionHistoryCard
          postId={managedPostId}
          postVersion={postVersion}
          disabled={actionsDisabled}
          onRevisionRestored={onRevisionRestored}
          currentTitle={currentTitle}
          currentTags={currentTags}
          currentContent={currentContent}
        />
        {onPostScheduledAtChange && onPostSeriesNameChange && onPostSeriesOrderChange && onPostCanonicalUrlChange ? (
          <EditorStudioInspectorPublishingFields
            postVisibility={postVisibility}
            postScheduledAt={postScheduledAt}
            postSeriesName={postSeriesName}
            postSeriesOrder={postSeriesOrder}
            postCanonicalUrl={postCanonicalUrl}
            postSlug={postSlug}
            seriesCatalog={seriesCatalog}
            onScheduledAtChange={onPostScheduledAtChange}
            onSeriesNameChange={onPostSeriesNameChange}
            onSeriesOrderChange={onPostSeriesOrderChange}
            onCanonicalUrlChange={onPostCanonicalUrlChange}
            onSlugChange={onPostSlugChange}
          />
        ) : null}
        {linkWarningCount > 0 ? <p role="alert">{linkWarningMessage}</p> : null}
        </EditorInspector>
      )}
    </EditorMobileSheetContainer>
  )
}
