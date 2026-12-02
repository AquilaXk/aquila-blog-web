import { useCallback, useMemo } from "react"
import type { SiteLanguage } from "src/libs/language"
import { createMarkdownDocumentInsights } from "src/libs/markdown/markdownDocumentInsights"
import {
  DEFAULT_THUMBNAIL_FOCUS_X,
  DEFAULT_THUMBNAIL_FOCUS_Y,
  DEFAULT_THUMBNAIL_ZOOM,
} from "src/libs/thumbnailFocus"
import { adminT } from "./adminI18n"
import {
  countMarkdownLinkWarnings,
  countMarkdownTotalLinks,
} from "./editorStudioDedicatedSurfaceModel"
import { buildEditorStateFingerprint, detectPublishPlaceholderIssue } from "./editorStudioMetaModel"
import { scanMarkdownPrePublishWarnings } from "./editorStudioPublishWarnings"
import { deriveEditorPersistenceState, derivePublishActionViewModel } from "./editorStudioState"
import { isEditorUnsavedDirtyByFingerprint } from "./editorStudioUnsavedExitGuard"
import { resolveSelectedLocalDraftKey, type EditorStudioWorkspaceControllerRootViewBag } from "./EditorStudioWorkspaceControllerRootViewTypes"
import { isLocalDraftRestoreSuggestionEligible } from "./useEditorStudioDraftLifecycleModel"
import { useEditorStudioUnsavedExitGuard } from "./useEditorStudioUnsavedExitGuard"

export const useEditorStudioRootViewState = ({
  props,
  language,
  isMarkdownUploading,
}: {
  props: EditorStudioWorkspaceControllerRootViewBag
  language: SiteLanguage
  isMarkdownUploading: boolean
}) => {
  const {
    editorMode,
    postId,
    postTitle,
    postContent,
    postSummary,
    postSummarySource,
    summaryIntent,
    postThumbnailUrl,
    postThumbnailFocusX,
    postThumbnailFocusY,
    postThumbnailZoom,
    postTags,
    postCategory,
    postVisibility,
    postScheduledAt,
    postSeriesName,
    postSeriesOrder,
    postCanonicalUrl,
    postSlug,
    getCurrentPostContent,
    serverBaselineEditorFingerprintRef,
    lastLocalDraftFingerprintRef,
    localDraftSavedAt,
    loadingKey,
    publishNotice,
    publishModalNotice,
    publishActionType,
    isPublishModalOpen,
    isTempDraftMode,
    localDraftCandidates,
    localDraftCandidate,
    localDraftSource,
    restoredLocalDraft,
    dismissedLocalDraft,
    sessionMember,
    handleExitDedicatedEditor,
  } = props

  const pristineCreateFingerprint = useMemo(
    () =>
      buildEditorStateFingerprint({
        title: "",
        content: "",
        summary: "",
        summarySource: "NONE",
        summaryIntent: { kind: "auto" },
        thumbnailUrl: "",
        thumbnailFocusX: DEFAULT_THUMBNAIL_FOCUS_X,
        thumbnailFocusY: DEFAULT_THUMBNAIL_FOCUS_Y,
        thumbnailZoom: DEFAULT_THUMBNAIL_ZOOM,
        tags: [],
        category: "",
        visibility: "PUBLIC_LISTED",
        scheduledAt: "",
        seriesName: "",
        seriesOrder: null,
        canonicalUrl: "",
        slug: "",
      }),
    []
  )
  const editorStateFingerprint = useMemo(
    () =>
      buildEditorStateFingerprint({
        title: postTitle,
        content: postContent,
        summary: postSummary,
        summarySource: postSummarySource,
        summaryIntent,
        thumbnailUrl: postThumbnailUrl,
        thumbnailFocusX: postThumbnailFocusX,
        thumbnailFocusY: postThumbnailFocusY,
        thumbnailZoom: postThumbnailZoom,
        tags: postTags,
        category: postCategory,
        visibility: postVisibility,
        scheduledAt: postScheduledAt,
        seriesName: postSeriesName,
        seriesOrder: postSeriesOrder,
        canonicalUrl: postCanonicalUrl,
        slug: postSlug,
      }),
    [
      postCanonicalUrl,
      postCategory,
      postContent,
      postScheduledAt,
      postSeriesName,
      postSeriesOrder,
      postSlug,
      postSummary,
      postSummarySource,
      summaryIntent,
      postTags,
      postThumbnailFocusX,
      postThumbnailFocusY,
      postThumbnailZoom,
      postThumbnailUrl,
      postTitle,
      postVisibility,
    ]
  )
  const hasSelectedManagedPost = editorMode === "edit" && postId.trim().length > 0
  const hasEditorDraftContent = Boolean(postTitle.trim() || postContent.trim())
  const hasEditorMinimumFields = Boolean(postTitle.trim() && postContent.trim())
  const publishPlaceholderIssue = useMemo(
    () => (hasEditorMinimumFields ? detectPublishPlaceholderIssue(postContent, language) : null),
    [hasEditorMinimumFields, language, postContent]
  )
  const publishReadinessSummary = useMemo(() => {
    if (!isPublishModalOpen) return undefined
    const insights = createMarkdownDocumentInsights(postContent)
    return {
      hasTitle: postTitle.trim().length > 0,
      wordCount: insights.wordCount,
      hasBody: postContent.trim().length > 0,
      hasManualSummary: postSummarySource === "MANUAL" && postSummary.trim().length > 0,
      tagCount: postTags.length,
      linkWarningCount: countMarkdownLinkWarnings(postContent),
      totalLinkCount: countMarkdownTotalLinks(postContent),
      prePublishWarnings: scanMarkdownPrePublishWarnings(postContent),
    }
  }, [isPublishModalOpen, postContent, postSummary, postSummarySource, postTags.length, postTitle])
  const editorPersistenceState = deriveEditorPersistenceState({
    editorMode,
    hasSelectedManagedPost,
    hasEditorDraftContent,
    editorStateFingerprint,
    serverBaselineFingerprint: serverBaselineEditorFingerprintRef.current,
    localDraftFingerprint: lastLocalDraftFingerprintRef.current,
    localDraftSavedAt,
    loadingKey,
    publishNoticeTone: publishNotice.tone,
    language,
  })
  const isEditorSaving =
    loadingKey === "writePost" || loadingKey === "modifyPost" || loadingKey === "publishTempPost"
  const isEditorUnsavedDirty = isEditorUnsavedDirtyByFingerprint({
    isSaving: isEditorSaving,
    editorMode,
    hasSelectedManagedPost,
    editorStateFingerprint,
    serverBaselineFingerprint: serverBaselineEditorFingerprintRef.current,
    localDraftFingerprint: lastLocalDraftFingerprintRef.current,
    localDraftSavedAt,
    pristineCreateFingerprint,
  })
  const eligibleLocalDraftCandidates = localDraftCandidates.filter((candidate) =>
    isLocalDraftRestoreSuggestionEligible({
      candidate,
      currentSource: localDraftSource,
      editorFingerprint: editorStateFingerprint,
      serverBaselineFingerprint: serverBaselineEditorFingerprintRef.current,
      restored: restoredLocalDraft,
      dismissed: dismissedLocalDraft,
    })
  )
  const isLocalDraftRestoreSuggestionVisible = eligibleLocalDraftCandidates.length > 0
  const selectedLocalDraftCandidateKey = resolveSelectedLocalDraftKey(
    eligibleLocalDraftCandidates,
    localDraftCandidate
  )
  const getIsEditorUnsavedDirty = useCallback(() => {
    const liveContent = getCurrentPostContent()
    return isEditorUnsavedDirtyByFingerprint({
      isSaving: isEditorSaving,
      editorMode,
      hasSelectedManagedPost,
      editorStateFingerprint: buildEditorStateFingerprint({
        title: postTitle,
        content: liveContent,
        summary: postSummary,
        summarySource: postSummarySource,
        summaryIntent,
        thumbnailUrl: postThumbnailUrl,
        thumbnailFocusX: postThumbnailFocusX,
        thumbnailFocusY: postThumbnailFocusY,
        thumbnailZoom: postThumbnailZoom,
        tags: postTags,
        category: postCategory,
        visibility: postVisibility,
        scheduledAt: postScheduledAt,
        seriesName: postSeriesName,
        seriesOrder: postSeriesOrder,
        canonicalUrl: postCanonicalUrl,
        slug: postSlug,
      }),
      serverBaselineFingerprint: serverBaselineEditorFingerprintRef.current,
      localDraftFingerprint: lastLocalDraftFingerprintRef.current,
      localDraftSavedAt,
      pristineCreateFingerprint,
    })
  }, [
    editorMode,
    getCurrentPostContent,
    hasSelectedManagedPost,
    isEditorSaving,
    lastLocalDraftFingerprintRef,
    localDraftSavedAt,
    postCanonicalUrl,
    postCategory,
    postScheduledAt,
    postSeriesName,
    postSeriesOrder,
    postSlug,
    postSummary,
    postSummarySource,
    summaryIntent,
    postTags,
    postThumbnailFocusX,
    postThumbnailFocusY,
    postThumbnailZoom,
    postThumbnailUrl,
    postTitle,
    postVisibility,
    pristineCreateFingerprint,
    serverBaselineEditorFingerprintRef,
  ])
  const { requestGuardedAction, dialog: unsavedExitDialog } = useEditorStudioUnsavedExitGuard({
    enabled: Boolean(sessionMember),
    isDirty: isEditorUnsavedDirty,
    getIsDirty: getIsEditorUnsavedDirty,
  })
  const handleGuardedExitDedicatedEditor = useCallback(() => {
    requestGuardedAction(() => {
      handleExitDedicatedEditor()
    })
  }, [handleExitDedicatedEditor, requestGuardedAction])
  const {
    publishActionTitle,
    publishActionButtonText: basePublishActionButtonText,
    publishActionButtonDisabled,
    publishActionTriggerDisabled,
  } = derivePublishActionViewModel({
    publishActionType,
    editorMode,
    loadingKey,
    hasEditorMinimumFields,
    hasPlaceholderIssue: Boolean(publishPlaceholderIssue),
    isTempDraftMode,
    isMarkdownUploading,
    language,
  })
  const isScheduledSubmitReady = Boolean(postScheduledAt.trim()) && postVisibility !== "PRIVATE"
  const isSubmittingWriteAction =
    loadingKey === "writePost" || loadingKey === "modifyPost" || loadingKey === "publishTempPost"
  const publishActionButtonText =
    isScheduledSubmitReady && !isSubmittingWriteAction
      ? adminT(editorMode === "edit" && !isTempDraftMode ? "editorActionUpdateSchedule" : "editorActionSchedule", language)
      : basePublishActionButtonText
  const shouldShowPublishModalNotice =
    publishModalNotice.tone !== "idle" && publishModalNotice.text.trim().length > 0
  const shouldShowPublishNotice =
    publishNotice.tone !== "idle" && publishNotice.text.trim().length > 0

  return {
    hasSelectedManagedPost,
    publishReadinessSummary,
    composeStatusText: editorPersistenceState.text,
    composeStatusTone: editorPersistenceState.tone,
    isEditorSaving,
    eligibleLocalDraftCandidates,
    isLocalDraftRestoreSuggestionVisible,
    selectedLocalDraftCandidateKey,
    unsavedExitDialog,
    handleGuardedExitDedicatedEditor,
    publishActionTitle,
    publishActionButtonText,
    publishActionButtonDisabled,
    publishActionTriggerDisabled,
    shouldShowPublishModalNotice,
    shouldShowPublishNotice,
  }
}
