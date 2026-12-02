import { useCallback, useEffect, useRef } from "react"
import { apiFetch } from "src/apis/backend/client"
import { useLanguage } from "src/libs/language"
import { replaceRoute } from "src/libs/router"
import { clearCreatedEditorPostHandoff } from "./editorCreatedPostHandoff"
import {
  editorDraftLoadNewPostFailed, editorDraftNotice, editorDraftReloadLatestFailed,
} from "./editorStudioDraftNoticeMessages"
import { isServerTempDraftPost, isTempDraftCandidate, isTempDraftTitlePlaceholder } from "./editorTempDraft"
import { unwrapTempDraftRecoveryResponse, useEditorStudioLocalDraftLifecycle } from "./useEditorStudioDraftLifecycleModel"
import { resolvePersistedSummaryResult } from "./EditorStudioWorkspaceControllerRootModel"
import type {
  AdminPostListItem,
  EditorFingerprintPayload,
  PageDto,
  PostForEditor,
  PublishNotice,
  UseEditorStudioDraftLifecycleParams,
} from "./useEditorStudioDraftLifecycleContracts"

import type { RsData } from "src/types"

export const useEditorStudioDraftLifecycle = ({
  activateComposeSurface, buildEditorStateFingerprint, buildEmptyEditorMetaSnapshot,
  buildLocalDraftFingerprint, dedupeStrings, defaultThumbnailFocusX, defaultThumbnailFocusY,
  defaultThumbnailZoom, editorMode, isBlankServerTempDraft,
  lastLocalDraftFingerprintRef, lastWriteFingerprintRef, lastWriteIdempotencyKeyRef,
  loadingKey, normalizeCategoryValue, persistLocalDraft, postCategory, postContent,
  getCurrentPostContent, postId, postSummary, postSummarySource, summaryIntent,
  postTags, postThumbnailFocusX, postThumbnailFocusY, postThumbnailUrl, postThumbnailZoom,
  postTitle, postVersion, postVisibility, postScheduledAt = "", postSeriesName = "",
  postSeriesOrder = null, postCanonicalUrl = "", postSlug = "", pretty, readLocalDraft, removeLocalDraft,
  requestTempPostWithConflictRetry, resolveEditorMetaSnapshot, router,
  serverBaselineEditorFingerprintRef, setEditorMode, setIsNewEditorBootstrapPending,
  setIsTempDraftMode, setLoadingKey, setLocalDraftSavedAt,
  setPostCategory, setPostContent,
  setPostId, setPostSummary, setPostSummarySource, setSummaryIntent, setPostTags,
  setPostThumbnailFocusX, setPostThumbnailFocusY, setPostThumbnailUrl, setPostThumbnailZoom,
  setPostTitle, setPostVersion, setPostVisibility, setPostScheduledAt, setPostSeriesName,
  setPostSeriesOrder, setPostCanonicalUrl, setPostSlug, setPreviewThumbnailSourceUrl,
  setPublishStatus, setResult, syncEditorMeta, tempPostRequestRef, toEditorPostRoute,
  toVisibility,
}: UseEditorStudioDraftLifecycleParams) => {
  const { language } = useLanguage()
  const loadGenerationRef = useRef(0)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const {
    localDraftFingerprint, localDraftSource, localDraftCandidate, localDraftCandidates,
    selectLocalDraftCandidate, discardLocalDraftCandidate, restoredLocalDraft,
    dismissedLocalDraft, dismissLocalDraftRestoreSuggestion, signalLocalDraftRemoved,
    saveLocalDraft, preserveLocalDraftForConflictReload, restoreLocalDraft: restoreStoredLocalDraft, clearLocalDraft,
    cancelPendingAutosave,
    signalLocalDraftBaselineReady, beginLocalDraftPostLoad, endLocalDraftPostLoad,
  } = useEditorStudioLocalDraftLifecycle({
    buildLocalDraftFingerprint, dedupeStrings, editorMode, lastLocalDraftFingerprintRef,
    lastWriteFingerprintRef, lastWriteIdempotencyKeyRef, loadingKey, normalizeCategoryValue,
    persistLocalDraft, postCategory, postContent, getCurrentPostContent, postId, postSummary,
    postSummarySource, summaryIntent, postTags, postThumbnailFocusX, postThumbnailFocusY,
    postThumbnailUrl, postThumbnailZoom, postTitle, postVersion, postVisibility,
    postScheduledAt, postSeriesName, postSeriesOrder, postCanonicalUrl, postSlug, readLocalDraft,
    removeLocalDraft, setEditorMode, setIsTempDraftMode, setLocalDraftSavedAt,
    setPostCategory, setPostContent, setPostId, setPostSummary,
    setPostSummarySource, setSummaryIntent, setPostTags, setPostThumbnailFocusX,
    setPostThumbnailFocusY, setPostThumbnailUrl, setPostThumbnailZoom, setPostTitle,
    setPostVersion, setPostVisibility, setPostScheduledAt, setPostSeriesName,
    setPostSeriesOrder, setPostCanonicalUrl, setPostSlug, setPreviewThumbnailSourceUrl, setPublishStatus,
  })

  const restoreLocalDraft = useCallback(() => {
    loadGenerationRef.current += 1
    setLoadingKey("")
    restoreStoredLocalDraft()
  }, [restoreStoredLocalDraft, setLoadingKey])

  const switchToCreateMode = useCallback((options?: { keepContent?: boolean }) => {
    clearCreatedEditorPostHandoff()
    loadGenerationRef.current += 1
    setLoadingKey("")
    const keepContent = options?.keepContent ?? true
    activateComposeSurface()
    setEditorMode("create")
    setIsTempDraftMode(false)
    setPostId("")
    setPostVersion(null)
    setPreviewThumbnailSourceUrl("")
    serverBaselineEditorFingerprintRef.current = ""
    lastWriteFingerprintRef.current = ""
    lastWriteIdempotencyKeyRef.current = ""
    if (!keepContent) {
      setPostTitle("")
      setPostContent("")
      setPostSummary("")
      setPostSummarySource("NONE")
      setSummaryIntent({ kind: "auto" })
      setPostThumbnailUrl("")
      setPostThumbnailFocusX(defaultThumbnailFocusX)
      setPostThumbnailFocusY(defaultThumbnailFocusY)
      setPostThumbnailZoom(defaultThumbnailZoom)
      setPostTags([])
      setPostCategory("")
      setPostScheduledAt?.("")
      setPostSeriesName?.("")
      setPostSeriesOrder?.(null)
      setPostCanonicalUrl?.("")
      setPostSlug?.("")
    }
    setPublishStatus(
      {
        tone: "idle",
        text: "",
      },
      "page"
    )
  }, [
    activateComposeSurface, defaultThumbnailFocusX, defaultThumbnailFocusY,
    defaultThumbnailZoom, lastWriteFingerprintRef,
    lastWriteIdempotencyKeyRef, serverBaselineEditorFingerprintRef, setEditorMode,
    setIsTempDraftMode, setLoadingKey, setPostCanonicalUrl, setPostCategory,
    setPostContent, setPostId, setPostScheduledAt, setPostSeriesName, setPostSeriesOrder,
    setPostSlug, setPostSummary, setPostSummarySource, setSummaryIntent,
    setPostTags, setPostThumbnailFocusX, setPostThumbnailFocusY, setPostThumbnailUrl,
    setPostThumbnailZoom, setPostTitle, setPostVersion, setPreviewThumbnailSourceUrl,
    setPublishStatus,
  ])

  const applyLoadedPostContext = useCallback((post: PostForEditor) => {
    activateComposeSurface()
    setPostId(String(post.id))
    setPostVersion(typeof post.version === "number" ? post.version : null)
    setEditorMode("edit")
    setIsTempDraftMode(isTempDraftCandidate(post))
    lastWriteFingerprintRef.current = ""
    lastWriteIdempotencyKeyRef.current = ""
  }, [
    activateComposeSurface, lastWriteFingerprintRef,
    lastWriteIdempotencyKeyRef, setEditorMode, setIsTempDraftMode,
    setPostId, setPostVersion,
  ])

  const resolveLoadedPostState = useCallback(
    (post: PostForEditor) => {
      const rawSnapshot = resolveEditorMetaSnapshot(post.content ?? "")
      const isTempDraft = isTempDraftCandidate(post)
      const shouldMaskTempTitle =
        isTempDraft && isTempDraftTitlePlaceholder(post.title ?? "")
      const shouldMaskTempPlaceholder = isBlankServerTempDraft(post, rawSnapshot)
      const title = shouldMaskTempTitle ? "" : post.title ?? ""
      const visibility =
        isTempDraft && !post.published && !post.listed
          ? "PUBLIC_LISTED"
          : toVisibility(!!post.published, !!post.listed, post.scheduledAt)
      const resolvedSummary = resolvePersistedSummaryResult(
        { summary: "", summarySource: "NONE", intent: { kind: "unchanged" } },
        { summary: post.summary, source: post.summarySource },
      )
      if (!resolvedSummary.ok) {
        throw new Error("canonical summary response is malformed")
      }

      const canonicalSummary = resolvedSummary.state
      const snapshot = shouldMaskTempPlaceholder
        ? (syncEditorMeta("", { summary: "", summarySource: "NONE", intent: { kind: "auto" } }) ??
          buildEmptyEditorMetaSnapshot())
        : syncEditorMeta(post.content ?? "", canonicalSummary)
      const resolvedSlug = shouldMaskTempPlaceholder
        ? ""
        : (typeof post.slug === "string" ? post.slug.trim() : "")
      return {
        shouldMaskTempPlaceholder,
        title,
        visibility,
        scheduledAt: typeof post.scheduledAt === "string" ? post.scheduledAt : "",
        seriesName: typeof post.seriesName === "string" ? post.seriesName : "",
        seriesOrder: typeof post.seriesOrder === "number" ? post.seriesOrder : null,
        canonicalUrl: typeof post.canonicalUrl === "string" ? post.canonicalUrl : "",
        slug: resolvedSlug,
        fingerprintPayload: {
          title,
          content: snapshot.body,
          summary: shouldMaskTempPlaceholder ? "" : canonicalSummary.summary,
          summarySource: shouldMaskTempPlaceholder ? "NONE" : canonicalSummary.summarySource,
          summaryIntent: shouldMaskTempPlaceholder ? { kind: "auto" as const } : canonicalSummary.intent,
          thumbnailUrl: snapshot.thumbnailUrl,
          thumbnailFocusX: snapshot.thumbnailFocusX,
          thumbnailFocusY: snapshot.thumbnailFocusY,
          thumbnailZoom: snapshot.thumbnailZoom,
          tags: snapshot.tags,
          category: snapshot.category,
          visibility,
          scheduledAt: typeof post.scheduledAt === "string" ? post.scheduledAt : "",
          seriesName: typeof post.seriesName === "string" ? post.seriesName : "",
          seriesOrder: typeof post.seriesOrder === "number" ? post.seriesOrder : null,
          canonicalUrl: typeof post.canonicalUrl === "string" ? post.canonicalUrl : "",
          slug: resolvedSlug,
        } satisfies EditorFingerprintPayload,
      }
    },
    [
      buildEmptyEditorMetaSnapshot,
      isBlankServerTempDraft,
      resolveEditorMetaSnapshot,
      syncEditorMeta,
      toVisibility,
    ],
  )

  const applyResolvedServerPost = useCallback(
    (resolvedPost: PostForEditor) => {
      const loadedPostState = resolveLoadedPostState(resolvedPost)
      setPostTitle(loadedPostState.title)
      setPostVisibility(loadedPostState.visibility)
      setPostScheduledAt?.(loadedPostState.scheduledAt)
      setPostSeriesName?.(loadedPostState.seriesName)
      setPostSeriesOrder?.(loadedPostState.seriesOrder)
      setPostCanonicalUrl?.(loadedPostState.canonicalUrl)
      setPostSlug?.(loadedPostState.slug)
      serverBaselineEditorFingerprintRef.current = buildEditorStateFingerprint(
        loadedPostState.fingerprintPayload
      )
      applyLoadedPostContext(resolvedPost)
      signalLocalDraftBaselineReady()
      setResult(pretty(resolvedPost))
      return loadedPostState
    },
    [
      applyLoadedPostContext, buildEditorStateFingerprint, pretty, resolveLoadedPostState,
      serverBaselineEditorFingerprintRef, setPostCanonicalUrl, setPostScheduledAt,
      setPostSeriesName, setPostSeriesOrder, setPostSlug, setPostTitle, setPostVisibility, setResult,
      signalLocalDraftBaselineReady,
    ]
  )

  const loadPostForEditor = useCallback(async (
    targetPostId: string = postId,
  ) => {
    clearCreatedEditorPostHandoff()
    const generation = ++loadGenerationRef.current
    const isCurrentLoad = () => mountedRef.current && generation === loadGenerationRef.current
    beginLocalDraftPostLoad()
    try {
      setLoadingKey("postOne")
      const normalizedTargetPostId = targetPostId.trim()
      const post = await apiFetch<PostForEditor>(`/post/api/v1/adm/posts/${normalizedTargetPostId}`)
      if (!isCurrentLoad()) return
      applyResolvedServerPost(post)
    } catch (error) {
      if (!isCurrentLoad()) return
      const message = error instanceof Error ? error.message : String(error)
      setResult(pretty({ error: message }))
    } finally {
      endLocalDraftPostLoad()
      if (isCurrentLoad()) setLoadingKey("")
    }
  }, [
    applyResolvedServerPost, beginLocalDraftPostLoad, endLocalDraftPostLoad,
    postId, pretty, setLoadingKey, setResult,
  ])

  const reloadLatestServerPost = useCallback(async (targetPostId: string = postId): Promise<boolean> => {
    const normalizedTargetPostId = targetPostId.trim()
    if (!normalizedTargetPostId) return false
    if (!preserveLocalDraftForConflictReload(normalizedTargetPostId)) return false

    const generation = ++loadGenerationRef.current
    const isCurrentLoad = () => mountedRef.current && generation === loadGenerationRef.current
    beginLocalDraftPostLoad()
    try {
      setLoadingKey("postOne")
      setPublishStatus({ tone: "loading", text: editorDraftNotice(language, "reloadLatestLoading") }, "page")
      const resolvedPost = await apiFetch<PostForEditor>(`/post/api/v1/adm/posts/${normalizedTargetPostId}`)
      if (!isCurrentLoad()) return false
      applyResolvedServerPost(resolvedPost)
      setPublishStatus({ tone: "success", text: editorDraftNotice(language, "reloadLatestDone") }, "page")
      return true
    } catch (error) {
      if (!isCurrentLoad()) return false
      const message = error instanceof Error ? error.message : String(error)
      const errorNotice: PublishNotice = {
        tone: "error",
        text: editorDraftReloadLatestFailed(language, message),
      }
      setPublishStatus(errorNotice)
      setPublishStatus(errorNotice, "page")
      setResult(pretty({ error: message }))
      return false
    } finally {
      endLocalDraftPostLoad()
      if (isCurrentLoad()) setLoadingKey("")
    }
  }, [
    applyResolvedServerPost, beginLocalDraftPostLoad, endLocalDraftPostLoad, language, postId,
    preserveLocalDraftForConflictReload, pretty, setLoadingKey, setPublishStatus, setResult,
  ])

  const applyRestoredRevisionPost = useCallback(
    async (restoredPost?: unknown) => {
      const targetPostId = postId.trim()
      cancelPendingAutosave()
      if (restoredPost && typeof restoredPost === "object" && "id" in restoredPost) {
        const post = restoredPost as PostForEditor
        beginLocalDraftPostLoad()
        try {
          applyResolvedServerPost(post)
          try {
            removeLocalDraft({ kind: "post", postId: String(post.id) })
          } catch {
            // Keep restored server state even if storage cleanup fails
          }
          setLocalDraftSavedAt("")
          setPublishStatus({ tone: "success", text: editorDraftNotice(language, "revisionRestored") }, "page")
        } finally {
          endLocalDraftPostLoad()
        }
        return
      }
      if (!targetPostId) return
      await loadPostForEditor(targetPostId)
      try {
        removeLocalDraft({ kind: "post", postId: targetPostId })
      } catch {
        // ignore storage error
      }
      setLocalDraftSavedAt("")
    },
    [
      applyResolvedServerPost, beginLocalDraftPostLoad, cancelPendingAutosave, endLocalDraftPostLoad,
      language, loadPostForEditor, postId, removeLocalDraft, setLocalDraftSavedAt, setPublishStatus,
    ]
  )

  const loadExistingTempPostForRecovery = useCallback(async (): Promise<PostForEditor | null> => {
    try {
      try {
        const response = await apiFetch<RsData<PostForEditor | null> | PostForEditor>(
          "/post/api/v1/posts/temp"
        )
        const directTemp = unwrapTempDraftRecoveryResponse<PostForEditor>(response)
        if (directTemp) return directTemp
      } catch {
        // Fallback to paged scan when direct temp endpoint is unavailable or 404
      }
      const data = await apiFetch<PageDto<AdminPostListItem>>(
        "/post/api/v1/adm/posts?page=1&pageSize=20&kw=&sort=MODIFIED_AT"
      )
      const tempRow = (data.content || []).find((row) => isServerTempDraftPost(row) && !row.deletedAt)
      if (!tempRow?.id) return null
      return await apiFetch<PostForEditor>(`/post/api/v1/adm/posts/${tempRow.id}`)
    } catch {
      return null
    }
  }, [])

  const handleLoadOrCreateTempPost = useCallback(async (options?: {
    redirectToEditor?: boolean
    source?: string
    returnTo?: string
  }) => {
    clearCreatedEditorPostHandoff()
    const generation = ++loadGenerationRef.current
    const isCurrentLoad = () => mountedRef.current && generation === loadGenerationRef.current
    beginLocalDraftPostLoad()
    try {
      setLoadingKey("postTemp")
      setPublishStatus({ tone: "loading", text: editorDraftNotice(language, "prepareNewPost") }, "page")
      if (!tempPostRequestRef.current) {
        tempPostRequestRef.current = requestTempPostWithConflictRetry(loadExistingTempPostForRecovery).finally(() => {
          tempPostRequestRef.current = null
        })
      }
      const response = await tempPostRequestRef.current
      if (!isCurrentLoad()) return
      const tempPost = response.data
      if (options?.redirectToEditor && tempPost.id) {
        const query = new URLSearchParams()
        if (options.source) query.set("source", options.source)
        if (options.returnTo) query.set("returnTo", options.returnTo)
        const destination =
          query.size > 0
            ? `${toEditorPostRoute(tempPost.id)}?${query.toString()}`
            : toEditorPostRoute(tempPost.id)
        await replaceRoute(router, destination)
        return
      }
      const loadedPostState = applyResolvedServerPost(tempPost)
      setIsTempDraftMode(true)
      setPublishStatus(
        {
          tone: "success",
          text: editorDraftNotice(language, loadedPostState.shouldMaskTempPlaceholder ? "newPostReady" : "tempDraftLoaded"),
        },
        "page"
      )
      setResult(pretty(response))
    } catch (error) {
      if (!isCurrentLoad()) return
      const message = error instanceof Error ? error.message : String(error)
      setPublishStatus({ tone: "error", text: editorDraftLoadNewPostFailed(language, message) }, "page")
      setResult(pretty({ error: message }))
      setIsNewEditorBootstrapPending(false)
    } finally {
      endLocalDraftPostLoad()
      if (isCurrentLoad()) setLoadingKey("")
    }
  }, [
    applyResolvedServerPost,
    beginLocalDraftPostLoad,
    endLocalDraftPostLoad,
    language,
    pretty,
    requestTempPostWithConflictRetry,
    router,
    setIsNewEditorBootstrapPending,
    setIsTempDraftMode,
    setLoadingKey,
    setPublishStatus,
    setResult,
    tempPostRequestRef,
    toEditorPostRoute,
    loadExistingTempPostForRecovery,
  ])

  return {
    localDraftFingerprint,
    localDraftSource,
    localDraftCandidate,
    localDraftCandidates,
    selectLocalDraftCandidate,
    discardLocalDraftCandidate,
    restoredLocalDraft,
    dismissedLocalDraft,
    dismissLocalDraftRestoreSuggestion,
    signalLocalDraftRemoved,
    saveLocalDraft,
    preserveLocalDraftForConflictReload,
    restoreLocalDraft,
    clearLocalDraft,
    cancelPendingAutosave,
    signalLocalDraftBaselineReady,
    beginLocalDraftPostLoad,
    endLocalDraftPostLoad,
    switchToCreateMode,
    loadPostForEditor,
    reloadLatestServerPost,
    applyRestoredRevisionPost,
    handleLoadOrCreateTempPost,
  }
}
