import { useQueryClient } from "@tanstack/react-query"
import { useRouter } from "next/router"
import {
  useDeferredValue, useCallback, useEffect, useMemo, useRef, useState, useTransition,
} from "react"
import { layoutBreakpoint } from "src/design-system/tokens"
import useAuthSession from "src/hooks/useAuthSession"
import { normalizeCategoryValue } from "src/libs/utils"
import {
  toFlags, toVisibility, type EditorMode, type PostVisibility, type PublishActionType,
} from "./editorStudioState"
import { useEditorStudioDraftLifecycle } from "./useEditorStudioDraftLifecycle"
import {
  hydrateCreatedEditorPostHandoff, syncCreatedPostBrowserRoute,
  type CreatedEditorPostHandoff, type CreatedEditorPostHandoffInput,
} from "./editorCreatedPostHandoff"
import { useEditorStudioKeyboardShortcuts } from "./useEditorStudioKeyboardShortcuts"
import { useEditorStudioPersistence } from "./useEditorStudioPersistence"
import { useEditorStudioRouting } from "./useEditorStudioRouting"
import { useEditorStudioThumbnailControls } from "./useEditorStudioThumbnailControls"
import { useEditorStudioThumbnailPreview } from "./useEditorStudioThumbnailPreview"
import { useEditorStudioMetaCatalog } from "./useEditorStudioMetaCatalog"
import { useEditorStudioPublishModalFlow } from "./useEditorStudioPublishModalFlow"
import { useEditorStudioPublishingMetadata } from "./useEditorStudioPublishingMetadata"
import { useEditorStudioServerTempDraftAutosave } from "./useEditorStudioServerTempDraftAutosave"
import {
  requestToggleEditorViewMode,
  useEditorStudioWorkspaceControllerRuntime,
} from "./useEditorStudioWorkspaceControllerRuntime"
import { EditorStudioWorkspaceControllerRootView } from "./EditorStudioWorkspaceControllerRootView"
import {
  buildEditorStateFingerprint, buildLocalDraftFingerprint, composeEditorContent,
  computeContentFingerprint, dedupeStrings, detectPublishPlaceholderIssue,
  extractFirstMarkdownImage, normalizeSafeImageUrl, normalizeSafePreviewThumbnailUrl,
  resolveEditorMetaSnapshot, type ResolvedEditorMetaSnapshot,
} from "./editorStudioMetaModel"
import { replaceShallowRoutePreservingScroll } from "src/libs/router"
import type { AdminPageProps } from "src/libs/server/adminPage"
import {
  DEFAULT_THUMBNAIL_FOCUS_X, DEFAULT_THUMBNAIL_FOCUS_Y, DEFAULT_THUMBNAIL_ZOOM, stripThumbnailFocusFromUrl,
} from "src/libs/thumbnailFocus"
import { persistLocalDraft, readLocalDraft, removeLocalDraft } from "./editorStudioStorageModel"
import {
  ADMIN_POSTS_WORKSPACE_ROUTE, EDITOR_NEW_ROUTE_PATH, buildEffectiveThumbnailUrl,
  buildEmptyEditorMetaSnapshot, extractImageFileFromClipboard, generateIdempotencyKey,
  isBlankServerTempDraft, normalizeEditorReturnRoute, pretty, requestTempPostWithConflictRetry,
  toEditorPostRoute, uploadWithConflictRetry, type NoticeState, type PostForEditor,
  type CanonicalSummaryState, type SummaryIntent, type RsData,
} from "./EditorStudioWorkspaceControllerRootModel"

type MarkdownEditorFlush = () => string
type MarkdownEditorChangeMeta = {
  editorFocused: boolean
}

type EditorStudioWorkspaceControllerProps = AdminPageProps

export const EditorStudioWorkspaceController = ({
  initialMember,
}: EditorStudioWorkspaceControllerProps) => {
  const router = useRouter()
  const queryClient = useQueryClient()
  const { me, authStatus } = useAuthSession()
  const sessionMember = me || initialMember
  const [result, setResult] = useState<string>("")
  const [loadingKey, setLoadingKey] = useState<string>("")
  const [postId, setPostId] = useState("")
  const [postVersion, setPostVersion] = useState<number | null>(null)
  const [editorMode, setEditorMode] = useState<EditorMode>("create")
  const [isTempDraftMode, setIsTempDraftMode] = useState(false)
  const [postTitle, setPostTitle] = useState("")
  const [postContent, setPostContent] = useState("")
  const deferredPostContent = useDeferredValue(postContent)
  const [, startPostContentTransition] = useTransition()
  const [postSummary, setPostSummary] = useState("")
  const [postSummarySource, setPostSummarySource] = useState<CanonicalSummaryState["summarySource"]>("NONE")
  const [summaryIntent, setSummaryIntent] = useState<SummaryIntent>({ kind: "auto" })
  const [postThumbnailUrl, setPostThumbnailUrl] = useState("")
  const [postThumbnailFocusX, setPostThumbnailFocusX] = useState(DEFAULT_THUMBNAIL_FOCUS_X)
  const [postThumbnailFocusY, setPostThumbnailFocusY] = useState(DEFAULT_THUMBNAIL_FOCUS_Y)
  const [postThumbnailZoom, setPostThumbnailZoom] = useState(DEFAULT_THUMBNAIL_ZOOM)
  const [postTags, setPostTags] = useState<string[]>([])
  const [postCategory, setPostCategory] = useState("")
  const [tagDraft, setTagDraft] = useState("")
  const [postVisibility, setPostVisibility] = useState<PostVisibility>("PUBLIC_LISTED")
  const {
    postScheduledAt, setPostScheduledAt, postSeriesName, setPostSeriesName,
    postSeriesOrder, setPostSeriesOrder, postCanonicalUrl, setPostCanonicalUrl,
    postSlug, setPostSlug,
    seriesCatalog, refreshAdminSeriesCatalog, adminTempDrafts, isTempDraftsLoading,
    isTempDraftDrawerOpen, handleOpenTempDraftDrawer, handleCloseTempDraftDrawer,
    handleSelectTempDraft, handleCreateNewTempDraft, handleDeleteAdminTempDraft,
  } = useEditorStudioPublishingMetadata({
    router, postId, toEditorPostRoute, editorNewRoutePath: EDITOR_NEW_ROUTE_PATH,
    isAuthenticatedAdmin: Boolean(sessionMember),
  })
  const [publishNotice, setPublishNotice] = useState<NoticeState>({
    tone: "idle",
    text: "",
  })
  const [publishModalNotice, setPublishModalNotice] = useState<NoticeState>({
    tone: "idle",
    text: "",
  })
  const postContentLiveRef = useRef(postContent)
  const flushEditorMarkdownRef = useRef<MarkdownEditorFlush | null>(null)
  const deferredContentDerivedCacheRef = useRef<{
    fingerprint: string
    firstImage: string
  }>({
    fingerprint: "",
    firstImage: "",
  })
  const [isPublishModalOpen, setIsPublishModalOpen] = useState(false)
  const [isMobileThumbnailEditorOpen, setIsMobileThumbnailEditorOpen] = useState(false)
  const [isMobileMetaEditorOpen, setIsMobileMetaEditorOpen] = useState(false)
  const [publishActionType, setPublishActionType] = useState<PublishActionType>("create")
  const [previewThumbnailSourceUrl, setPreviewThumbnailSourceUrl] = useState("")
  const [localDraftSavedAt, setLocalDraftSavedAt] = useState("")
  const [isCompactMobileLayout, setIsCompactMobileLayout] = useState(false)

  useEffect(() => {
    postContentLiveRef.current = postContent
  }, [postContent])

  const handleMarkdownEditorChange = useCallback((nextMarkdown: string, meta?: MarkdownEditorChangeMeta) => {
    const previousMarkdown = postContentLiveRef.current
    if (nextMarkdown === previousMarkdown) {
      return
    }

    if (meta?.editorFocused) {
      postContentLiveRef.current = nextMarkdown
      startPostContentTransition(() => {
        setPostContent(nextMarkdown)
      })
      return
    }

    postContentLiveRef.current = nextMarkdown
    setPostContent(nextMarkdown)
  }, [startPostContentTransition])

  const handleFlushMarkdownReady = useCallback((flush: MarkdownEditorFlush | null) => {
    flushEditorMarkdownRef.current = flush
  }, [])

  const getCurrentPostContent = useCallback(() => {
    const flushedMarkdown = flushEditorMarkdownRef.current?.()
    if (typeof flushedMarkdown === "string") {
      postContentLiveRef.current = flushedMarkdown
      return flushedMarkdown
    }
    return postContentLiveRef.current
  }, [])

  const isDedicatedEditorRoute = router.pathname.startsWith("/admin/editor")
  const isDedicatedNewEditorRoute =
    isDedicatedEditorRoute && (router.pathname === EDITOR_NEW_ROUTE_PATH || router.pathname === "/admin/editor")
  const [isNewEditorBootstrapPending, setIsNewEditorBootstrapPending] = useState(isDedicatedNewEditorRoute)
  const redirectingRef = useRef(false)
  const autoLoadedPostIdRef = useRef<string | null>(null)
  const autoCreatedTempDraftRef = useRef(false)
  const tempPostRequestRef = useRef<Promise<RsData<PostForEditor>> | null>(null)
  const lastWriteFingerprintRef = useRef<string>("")
  const lastWriteIdempotencyKeyRef = useRef<string>("")
  const lastLocalDraftFingerprintRef = useRef("")
  const serverBaselineEditorFingerprintRef = useRef("")
  const {
    disabled, handleFocusPreviousFromBody, handleFocusTitle, handleTitleChange,
    handleTitleFieldRef, handleTitleKeyDown, refreshPublicPostReadViews, setPublishStatus,
  } = useEditorStudioWorkspaceControllerRuntime({
    isPublishModalOpen, loadingKey, postId, postTitle, queryClient, setEditorMode,
    setIsTempDraftMode, setLoadingKey, setPostId, setPostTitle, setPostVersion,
    setPublishModalNotice, setPublishNotice, setResult,
  })

  useEffect(() => {
    if (typeof window === "undefined") return

    const media = window.matchMedia(`(max-width: ${layoutBreakpoint.editorCompact}px)`)
    const sync = () => {
      setIsCompactMobileLayout(media.matches)
    }

    sync()

    if (typeof media.addEventListener === "function") {
      media.addEventListener("change", sync)
      return () => media.removeEventListener("change", sync)
    }

    media.addListener(sync)
    return () => media.removeListener(sync)
  }, [])

  const activateComposeSurface = useCallback(() => {
    if (!router.isReady) return
    const nextQuery = { ...router.query }
    delete nextQuery.surface
    void replaceShallowRoutePreservingScroll(router, { query: nextQuery })
  }, [router])

  const syncEditorMeta = useCallback((content: string, canonicalSummary: CanonicalSummaryState) => {
    const snapshot = resolveEditorMetaSnapshot(content)
    postContentLiveRef.current = snapshot.body
    setPostContent(snapshot.body)
    setPostSummary(canonicalSummary.summary)
    setPostSummarySource(canonicalSummary.summarySource)
    setSummaryIntent(canonicalSummary.intent)
    setPostThumbnailUrl(snapshot.thumbnailUrl)
    setPostThumbnailFocusX(snapshot.thumbnailFocusX)
    setPostThumbnailFocusY(snapshot.thumbnailFocusY)
    setPostThumbnailZoom(snapshot.thumbnailZoom)
    setPreviewThumbnailSourceUrl(snapshot.thumbnailUrl)
    setPostTags(snapshot.tags)
    setPostCategory(snapshot.category)
    return snapshot
  }, [])

  const {
    clearLocalDraft, cancelPendingAutosave, dismissedLocalDraft, dismissLocalDraftRestoreSuggestion,
    handleLoadOrCreateTempPost, localDraftCandidate, localDraftCandidates, localDraftSource,
    loadPostForEditor, reloadLatestServerPost, applyRestoredRevisionPost, restoredLocalDraft,
    restoreLocalDraft, saveLocalDraft, selectLocalDraftCandidate, discardLocalDraftCandidate,
    signalLocalDraftBaselineReady, beginLocalDraftPostLoad, endLocalDraftPostLoad,
  } = useEditorStudioDraftLifecycle({
    router, toEditorPostRoute, postId, postVersion, loadingKey, postTitle, postContent,
    getCurrentPostContent, postSummary, postSummarySource, summaryIntent,
    postThumbnailUrl, postThumbnailFocusX, postThumbnailFocusY, postThumbnailZoom,
    postTags, postCategory, postVisibility, postScheduledAt, postSeriesName, postSeriesOrder, postCanonicalUrl, postSlug,
    editorMode, setEditorMode, setIsTempDraftMode, setPostId, setPostVersion, setPreviewThumbnailSourceUrl,
    setPostTitle, setPostContent, setPostSummary, setPostSummarySource, setSummaryIntent,
    setPostThumbnailUrl, setPostThumbnailFocusX, setPostThumbnailFocusY, setPostThumbnailZoom,
    setPostTags, setPostCategory, setPostVisibility,
    setPostScheduledAt, setPostSeriesName, setPostSeriesOrder, setPostCanonicalUrl, setPostSlug,
    setLocalDraftSavedAt, setLoadingKey, setResult,
    setIsNewEditorBootstrapPending,
    activateComposeSurface,
    setPublishStatus,
    dedupeStrings,
    normalizeCategoryValue,
    buildLocalDraftFingerprint,
    persistLocalDraft,
    readLocalDraft,
    removeLocalDraft,
    buildEditorStateFingerprint,
    pretty,
    resolveEditorMetaSnapshot,
    syncEditorMeta,
    buildEmptyEditorMetaSnapshot,
    isBlankServerTempDraft: (post, snapshot) =>
      isBlankServerTempDraft(
        post as Pick<PostForEditor, "title" | "published" | "listed" | "tempDraft">,
        snapshot as ResolvedEditorMetaSnapshot
      ),
    toVisibility,
    requestTempPostWithConflictRetry: async (resolveExistingTempPost) =>
      (await requestTempPostWithConflictRetry(
        async () => (await resolveExistingTempPost()) as PostForEditor | null
      )) as RsData<PostForEditor>,
    defaultThumbnailFocusX: DEFAULT_THUMBNAIL_FOCUS_X,
    defaultThumbnailFocusY: DEFAULT_THUMBNAIL_FOCUS_Y,
    defaultThumbnailZoom: DEFAULT_THUMBNAIL_ZOOM,
    lastLocalDraftFingerprintRef,
    lastWriteFingerprintRef,
    lastWriteIdempotencyKeyRef,
    serverBaselineEditorFingerprintRef,
    tempPostRequestRef,
  })

  const deferredContentDerived = useMemo(() => {
    const fingerprint = computeContentFingerprint(deferredPostContent)
    const cached = deferredContentDerivedCacheRef.current
    if (cached.fingerprint === fingerprint) {
      return cached
    }

    const next = {
      fingerprint,
      firstImage: extractFirstMarkdownImage(deferredPostContent),
    }
    deferredContentDerivedCacheRef.current = next
    return next
  }, [deferredPostContent])

  const handlePostSummaryChange = useCallback((summary: string) => {
    if (summary.trim()) {
      setPostSummary(summary)
      setPostSummarySource("MANUAL")
      setSummaryIntent({ kind: "manual", summary })
    } else {
      setPostSummary("")
      setPostSummarySource("NONE")
      setSummaryIntent({ kind: "auto" })
    }
  }, [])

  const manualThumbnailUrl = useMemo(
    () => stripThumbnailFocusFromUrl(normalizeSafeImageUrl(postThumbnailUrl)),
    [postThumbnailUrl]
  )
  const resolvedPreviewThumbnail = useMemo(() => {
    if (manualThumbnailUrl) return manualThumbnailUrl
    return stripThumbnailFocusFromUrl(normalizeSafeImageUrl(deferredContentDerived.firstImage))
  }, [deferredContentDerived.firstImage, manualThumbnailUrl])
  const effectiveThumbnailUrl = useMemo(() => {
    if (!manualThumbnailUrl) return ""
    return buildEffectiveThumbnailUrl({
      postThumbnailFocusX,
      postThumbnailFocusY,
      postThumbnailZoom,
      resolvedPreviewThumbnail: manualThumbnailUrl,
    })
  }, [manualThumbnailUrl, postThumbnailFocusX, postThumbnailFocusY, postThumbnailZoom])
  const safePreviewThumbnail = useMemo(() => {
    const preferredSource = previewThumbnailSourceUrl || resolvedPreviewThumbnail
    return normalizeSafePreviewThumbnailUrl(preferredSource)
  }, [previewThumbnailSourceUrl, resolvedPreviewThumbnail])

  const {
    commitPreviewThumbTransform,
    finalizePreviewThumbPointer,
    handlePreviewThumbPointerDown,
    handlePreviewThumbPointerMove,
    isPreviewThumbDragging,
    isPreviewThumbnailError,
    previewThumbFrameRef,
    previewThumbTransformRef,
    setIsPreviewThumbnailError,
  } = useEditorStudioThumbnailPreview({
    safePreviewThumbnail,
    isPublishModalOpen,
    isComposeAssistOpen: false,
    postThumbnailFocusX,
    postThumbnailFocusY,
    postThumbnailZoom,
    setPostThumbnailFocusX,
    setPostThumbnailFocusY,
    setPostThumbnailZoom,
  })

  const {
    applyFirstBodyImageToThumbnail,
    handleThumbnailUrlModalChange,
    openThumbnailFileInput,
    resetThumbnailToAutoMode,
    setThumbnailImageFileName,
    thumbnailImageFileInputRef,
    thumbnailImageFileName,
  } = useEditorStudioThumbnailControls({
    postContent,
    setPostThumbnailUrl,
    setPostThumbnailFocusX,
    setPostThumbnailFocusY,
    setPostThumbnailZoom,
    setPreviewThumbnailSourceUrl,
    extractFirstMarkdownImage,
    normalizeSafeImageUrl,
  })

  const {
    addTagsToPost,
    addTagToPost,
    commitPostCategory,
    customCategoryCatalog,
    customTagCatalog,
    handlePostCategoryChange,
    removeTagFromPost,
  } = useEditorStudioMetaCatalog({
    postCategory,
    setPostCategory,
    setPostTags,
    setTagDraft,
  })

  const handlePostCreatedRouteSync = useCallback(
    (createdPostId: string, handoffInput: CreatedEditorPostHandoffInput) =>
      syncCreatedPostBrowserRoute({
        router, createdPostId, handoffInput, editorNewRoutePath: EDITOR_NEW_ROUTE_PATH,
        toEditorPostRoute, normalizeEditorReturnRoute, autoLoadedPostIdRef,
      }),
    [router]
  )

  const applyCreatedPostHandoff = useCallback(
    (handoff: CreatedEditorPostHandoff) => {
      hydrateCreatedEditorPostHandoff(handoff, {
        beginLocalDraftPostLoad, endLocalDraftPostLoad, cancelPendingAutosave, signalLocalDraftBaselineReady,
        serverBaselineEditorFingerprintRef, lastLocalDraftFingerprintRef, lastWriteFingerprintRef,
        lastWriteIdempotencyKeyRef, postContentLiveRef, setPostId, setPostVersion, setEditorMode,
        setIsTempDraftMode, setPostTitle, setPostContent, setPostSummary, setPostSummarySource,
        setSummaryIntent, setPostThumbnailUrl, setPostThumbnailFocusX, setPostThumbnailFocusY,
        setPostThumbnailZoom, setPreviewThumbnailSourceUrl, setPostTags, setPostCategory, setPostVisibility,
        setPostScheduledAt, setPostSeriesName, setPostSeriesOrder, setPostCanonicalUrl, setPostSlug, setLocalDraftSavedAt,
        setPublishStatus, setResult,
      })
    },
    [
      beginLocalDraftPostLoad, cancelPendingAutosave, endLocalDraftPostLoad,
      setPostCanonicalUrl, setPostScheduledAt, setPostSeriesName, setPostSeriesOrder, setPostSlug,
      setPublishStatus, signalLocalDraftBaselineReady,
    ]
  )

  const {
    clearLastSaveError, handleSaveServerTempDraft, handleMarkdownEditorFileUpload,
    handleMarkdownEditorImageUpload, handleModifyPost, handlePublishTempDraft,
    handleThumbnailImageFileChange, handleThumbnailPaste, handleWritePost, lastSaveError,
  } = useEditorStudioPersistence({
    editorMode, postId, postVersion, postTitle, postTags, tagDraft, postCategory,
    customCategoryCatalog, postSummary, postSummarySource, summaryIntent,
    postThumbnailUrl, postThumbnailFocusX, postThumbnailFocusY, postThumbnailZoom,
    postVisibility, postScheduledAt, postSeriesName, postSeriesOrder, postCanonicalUrl, postSlug, setPostSlug,
    effectiveThumbnailUrl, loadingKey, getCurrentPostContent,
    lastWriteFingerprintRef, lastWriteIdempotencyKeyRef, lastLocalDraftFingerprintRef, serverBaselineEditorFingerprintRef,
    defaultThumbnailFocusX: DEFAULT_THUMBNAIL_FOCUS_X,
    defaultThumbnailFocusY: DEFAULT_THUMBNAIL_FOCUS_Y,
    defaultThumbnailZoom: DEFAULT_THUMBNAIL_ZOOM,
    setEditorMode, setIsTempDraftMode, setPostId, setPostVersion,
    setPostSummary, setPostSummarySource, setSummaryIntent, setLocalDraftSavedAt,
    setPublishStatus, setLoadingKey, setResult,
    setPostThumbnailUrl, setPostThumbnailFocusX, setPostThumbnailFocusY, setPostThumbnailZoom,
    setPreviewThumbnailSourceUrl, setIsPreviewThumbnailError, setThumbnailImageFileName,
    addTagsToPost, commitPostCategory, setTagDraft, setPostCategory,
    composeEditorContent, toFlags, buildEditorStateFingerprint, dedupeStrings,
    detectPublishPlaceholderIssue: (content, lang = "ko") => detectPublishPlaceholderIssue(content, lang) || "",
    refreshPublicPostReadViews, pretty, generateIdempotencyKey, signalLocalDraftBaselineReady,
    onPostCreatedRouteSync: handlePostCreatedRouteSync, cancelPendingAutosave, saveLocalDraft,
    uploadWithConflictRetry, normalizeSafeImageUrl, extractImageFileFromClipboard,
  })

  useEditorStudioKeyboardShortcuts({
    isTempDraftMode, editorMode, postId, postVersion, postTitle, postSummary,
    postSummarySource, effectiveThumbnailUrl, getCurrentPostContent, composeEditorContent,
    postTags, tagDraft, postCategory, addTagsToPost, setTagDraft, saveLocalDraft,
    onSaveServerTempDraft: handleSaveServerTempDraft,
    setPostVersion, setPublishStatus, loadingKey, setLoadingKey,
    isPublishModalOpen,
    onOpenPublishModal: () => setIsPublishModalOpen(true),
    onTogglePreviewMode: requestToggleEditorViewMode,
    postScheduledAt, postSeriesName, postSeriesOrder, postCanonicalUrl, postSlug, setPostSlug,
  })

  useEditorStudioServerTempDraftAutosave({
    isTempDraftMode, editorMode, postId, loadingKey, postTitle, postContent, postSummary,
    postSummarySource, summaryIntent, postThumbnailUrl, postThumbnailFocusX,
    postThumbnailFocusY, postThumbnailZoom, postTags, postCategory, postVisibility,
    postScheduledAt, postSeriesName, postSeriesOrder, postCanonicalUrl, postSlug,
    serverBaselineEditorFingerprintRef, onSaveServerTempDraft: handleSaveServerTempDraft,
  })

  useEffect(() => {
    if (sessionMember && postVersion !== null) void refreshAdminSeriesCatalog()
  }, [postVersion, refreshAdminSeriesCatalog, sessionMember])

  useEffect(() => {
    clearLastSaveError()
  }, [clearLastSaveError, postId])

  const handleReloadLatestServerPost = useCallback(async () => {
    const reloaded = await reloadLatestServerPost()
    if (reloaded) {
      clearLastSaveError()
      setIsPublishModalOpen(false)
    }
  }, [clearLastSaveError, reloadLatestServerPost, setIsPublishModalOpen])

  const handleApplyRestoredRevision = useCallback(
    async (restoredPost?: unknown) => {
      await applyRestoredRevisionPost(restoredPost)
      clearLastSaveError()
      setIsPublishModalOpen(false)
    },
    [applyRestoredRevisionPost, clearLastSaveError, setIsPublishModalOpen]
  )

  const { handleExitDedicatedEditor } = useEditorStudioRouting({
    router, authStatus, sessionMember, postId, isDedicatedEditorRoute,
    isDedicatedNewEditorRoute, adminPostsWorkspaceRoute: ADMIN_POSTS_WORKSPACE_ROUTE,
    editorNewRoutePath: EDITOR_NEW_ROUTE_PATH, toEditorPostRoute, normalizeEditorReturnRoute,
    pretty, setResult, setPostId, setIsNewEditorBootstrapPending, redirectingRef,
    autoLoadedPostIdRef, autoCreatedTempDraftRef, restoreLocalDraft, applyCreatedPostHandoff,
    loadPostForEditor, handleLoadOrCreateTempPost,
  })

  const { closePublishModal, handleConfirmPublish, openPublishModal } = useEditorStudioPublishModalFlow({
    activateComposeSurface, addTagsToPost, commitPostCategory, handleModifyPost,
    handlePublishTempDraft, handleWritePost, isPreviewThumbnailError, loadingKey,
    publishActionType, safePreviewThumbnail, setIsMobileMetaEditorOpen,
    setIsMobileThumbnailEditorOpen, setIsPublishModalOpen, setPublishActionType,
    setPublishModalNotice, setTagDraft, tagDraft,
  })

  const handlePostVisibilityChange = useCallback(
    (nextVisibility: PostVisibility) => {
      setPostVisibility(nextVisibility)
      if (nextVisibility === "PRIVATE") setPostScheduledAt("")
    },
    [setPostScheduledAt]
  )

  return (
    <EditorStudioWorkspaceControllerRootView
      props={{
        addTagsToPost, addTagToPost, applyFirstBodyImageToThumbnail, clearLocalDraft, discardLocalDraftCandidate,
        closePublishModal, commitPreviewThumbTransform, customCategoryCatalog, customTagCatalog, deferredContentDerived,
        dismissedLocalDraft, dismissLocalDraftRestoreSuggestion, disabled, editorMode, finalizePreviewThumbPointer,
        getCurrentPostContent, handleMarkdownEditorChange, handleMarkdownEditorFileUpload,
        handleMarkdownEditorImageUpload, handleConfirmPublish, handleExitDedicatedEditor, handleFlushMarkdownReady,
        commitPostCategory, handlePostCategoryChange, handlePostSummaryChange, handlePreviewThumbPointerDown,
        handlePreviewThumbPointerMove, handleReloadLatestServerPost, handleApplyRestoredRevision, handleThumbnailImageFileChange, handleThumbnailPaste,
        handleThumbnailUrlModalChange, handleTitleChange, handleTitleFieldRef, handleTitleKeyDown, handleFocusPreviousFromBody, handleFocusTitle,
        isCompactMobileLayout, isDedicatedEditorRoute, isDedicatedNewEditorRoute, isMobileMetaEditorOpen,
        isMobileThumbnailEditorOpen, isNewEditorBootstrapPending, isPreviewThumbDragging, isPreviewThumbnailError,
        isPublishModalOpen, isTempDraftMode, lastLocalDraftFingerprintRef, lastSaveError, loadingKey, localDraftCandidate,
        localDraftCandidates, localDraftSavedAt, localDraftSource, openPublishModal, openThumbnailFileInput,
        postCategory, postContent, postId, postSummary, postSummarySource, summaryIntent, postTags,
        postThumbnailFocusX, postThumbnailFocusY, postThumbnailUrl, postThumbnailZoom, postTitle, postVersion, postVisibility,
        postScheduledAt, setPostScheduledAt, postSeriesName, setPostSeriesName,
        postSeriesOrder, setPostSeriesOrder, postCanonicalUrl, setPostCanonicalUrl, postSlug, setPostSlug, seriesCatalog,
        adminTempDrafts, isTempDraftsLoading, isTempDraftDrawerOpen, handleOpenTempDraftDrawer,
        handleCloseTempDraftDrawer, handleSelectTempDraft, handleCreateNewTempDraft, handleDeleteAdminTempDraft,
        publishActionType, publishModalNotice, publishNotice, previewThumbFrameRef, previewThumbTransformRef,
        resetThumbnailToAutoMode, removeTagFromPost, restoreLocalDraft, saveLocalDraft, selectLocalDraftCandidate,
        restoredLocalDraft, result, safePreviewThumbnail, serverBaselineEditorFingerprintRef, sessionMember,
        setIsMobileMetaEditorOpen, setIsMobileThumbnailEditorOpen, setIsPreviewThumbnailError,
        setPostVisibility: handlePostVisibilityChange,
        setTagDraft, tagDraft, thumbnailImageFileInputRef, thumbnailImageFileName,
      }}
    />
  )
}

export default EditorStudioWorkspaceController
