import { useCallback, type MutableRefObject } from "react"
import { apiFetch } from "src/apis/backend/client"
import type { SiteLanguage } from "src/libs/language"
import type { RsData } from "src/types"
import { adminT } from "./adminI18n"
import type { EditorFailureRecovery } from "./editorFailureRecoveryModel"
import { resolvePostSaveRefresh } from "./editorPostSaveRefresh"
import { captureLocalDraftCleanup } from "./editorStudioStorageModel"
import type { CanonicalSummaryState } from "./EditorStudioWorkspaceControllerRootModel"
import type { LocalDraftBaselineReadySignal } from "./editorStudioDraftAutosaveDecisionModel"
import type { StudioSetState } from "./editorStudioDraftLifecycleTypes"
import { resolveCanonicalCategoryFromCatalog } from "./useEditorStudioMetaCatalog"
import {
  armLocalDraftFingerprintBaseline,
  executeServerTempDraftSave,
  type EditorFingerprintPayload,
  type PostWriteResult,
  type UseEditorStudioPersistenceParams,
} from "./useEditorStudioPersistenceHelpers"

export type UseEditorStudioTempDraftPersistenceParams = {
  isEn: boolean
  language: SiteLanguage
  editorMode: "create" | "edit"
  postId: string
  loadingKey: string
  postTitle: string
  postVersion: number | null
  postSummary: string
  postSummarySource: CanonicalSummaryState["summarySource"]
  postTags: string[]
  postCategory: string
  customCategoryCatalog?: readonly string[]
  effectiveThumbnailUrl: string
  postScheduledAt: string
  postSeriesName: string
  postSeriesOrder: number | null
  postCanonicalUrl: string
  postSlug?: string
  setPostSlug?: StudioSetState<string>
  tempDraftSaveInFlightRef: MutableRefObject<boolean>
  serverBaselineEditorFingerprintRef: MutableRefObject<string>
  lastLocalDraftFingerprintRef: MutableRefObject<string>
  getCurrentPostContent: () => string
  composeEditorContent: (
    content: string,
    tags: string[],
    meta: { category: string; thumbnail: string }
  ) => string
  dedupeStrings: (items: string[]) => string[]
  buildEditorStateFingerprint: (payload: EditorFingerprintPayload) => string
  buildSuccessfulWriteFingerprintPayload: (
    content: string,
    canonicalSummary: CanonicalSummaryState,
    tags: string[],
    category: string
  ) => EditorFingerprintPayload
  buildModifyPostRequestBody: (content: string, tags: string[], category: string) => Record<string, unknown>
  applyCanonicalWriteResponse: (response: RsData<PostWriteResult>) => CanonicalSummaryState | null
  resolveAuthoringMetadataForWrite: () => { tags: string[]; category: string }
  validateContentPreflight: (currentPostContent: string) => boolean
  reportValidationError: (message: string) => false
  reportSaveFailure: (error: unknown, action: "write" | "modify" | "publish-temp") => false
  refreshPublicPostReadViews: (
    postId: string,
    ...slugCandidates: Array<string | null | undefined>
  ) => Promise<void>
  saveLocalDraft?: UseEditorStudioPersistenceParams["saveLocalDraft"]
  cancelPendingAutosave?: () => void
  signalLocalDraftBaselineReady: (signal?: LocalDraftBaselineReadySignal) => void
  setPostVersion: StudioSetState<number | null>
  setIsTempDraftMode: StudioSetState<boolean>
  setLocalDraftSavedAt: StudioSetState<string>
  setLoadingKey: StudioSetState<string>
  setLastSaveError: (error: EditorFailureRecovery["result"] | null) => void
  setPublishStatus: (status: { tone: "idle" | "loading" | "success" | "error"; text: string }, target?: "modal" | "page") => void
  setResult: StudioSetState<string>
  pretty: (value: unknown) => string
}

export const useEditorStudioTempDraftPersistence = ({
  isEn,
  language,
  editorMode,
  postId,
  loadingKey,
  postTitle,
  postVersion,
  postSummary,
  postSummarySource,
  postTags,
  postCategory,
  customCategoryCatalog,
  effectiveThumbnailUrl,
  postScheduledAt,
  postSeriesName,
  postSeriesOrder,
  postCanonicalUrl,
  postSlug = "",
  setPostSlug,
  tempDraftSaveInFlightRef,
  serverBaselineEditorFingerprintRef,
  lastLocalDraftFingerprintRef,
  getCurrentPostContent,
  composeEditorContent,
  dedupeStrings,
  buildEditorStateFingerprint,
  buildSuccessfulWriteFingerprintPayload,
  buildModifyPostRequestBody,
  applyCanonicalWriteResponse,
  resolveAuthoringMetadataForWrite,
  validateContentPreflight,
  reportValidationError,
  reportSaveFailure,
  refreshPublicPostReadViews,
  saveLocalDraft,
  cancelPendingAutosave,
  signalLocalDraftBaselineReady,
  setPostVersion,
  setIsTempDraftMode,
  setLocalDraftSavedAt,
  setLoadingKey,
  setLastSaveError,
  setPublishStatus,
  setResult,
  pretty,
}: UseEditorStudioTempDraftPersistenceParams) => {
  const handlePublishTempDraft = useCallback(async (): Promise<boolean> => {
    const currentPostContent = getCurrentPostContent()
    if (editorMode !== "edit" || !postId.trim()) {
      return reportValidationError(adminT("editorValidationNewPostMissing", language))
    }
    if (!validateContentPreflight(currentPostContent)) return false
    if (postVersion == null) {
      return reportValidationError(adminT("editorValidationNewPostVersionMissing", language))
    }

    try {
      const { tags: effectiveTags, category: effectiveCategory } = resolveAuthoringMetadataForWrite()
      const cleanupSubmittedDraft = captureLocalDraftCleanup({ kind: "post", postId: postId.trim() })
      setLastSaveError(null)
      setLoadingKey("publishTempPost")
      setPublishStatus({ tone: "loading", text: adminT("editorSaveTempPublishing", language) })

      const response = await apiFetch<RsData<PostWriteResult>>(`/post/api/v1/posts/${postId}`, {
        method: "PUT",
        body: JSON.stringify(buildModifyPostRequestBody(currentPostContent, effectiveTags, effectiveCategory)),
      })
      const canonicalSummary = applyCanonicalWriteResponse(response)
      if (!canonicalSummary) return false
      const resolvedSlug = typeof response?.data?.slug === "string" ? response.data.slug.trim() : postSlug.trim()
      const fingerprintPayload: EditorFingerprintPayload = {
        ...buildSuccessfulWriteFingerprintPayload(
          currentPostContent,
          canonicalSummary,
          effectiveTags,
          effectiveCategory
        ),
        slug: resolvedSlug,
      }
      setPostSlug?.(resolvedSlug)
      setPostVersion(typeof response?.data?.version === "number" ? response.data.version : postVersion)
      setIsTempDraftMode(false)
      serverBaselineEditorFingerprintRef.current = buildEditorStateFingerprint(fingerprintPayload)
      cancelPendingAutosave?.()
      const removedSubmittedDraft = cleanupSubmittedDraft()
      signalLocalDraftBaselineReady({
        baselineFingerprint: armLocalDraftFingerprintBaseline(
          lastLocalDraftFingerprintRef,
          fingerprintPayload,
          dedupeStrings
        ),
      })
      if (removedSubmittedDraft) {
        setLocalDraftSavedAt("")
      }
      setPublishStatus(
        await resolvePostSaveRefresh(
          () => refreshPublicPostReadViews(postId, resolvedSlug, postSlug),
          adminT("editorSaveTempDone", language),
          language
        ),
        "page"
      )
      setResult(pretty(response))
      return true
    } catch (error) {
      return reportSaveFailure(error, "publish-temp")
    } finally {
      setLoadingKey("")
    }
  }, [
    applyCanonicalWriteResponse, buildEditorStateFingerprint, buildModifyPostRequestBody,
    buildSuccessfulWriteFingerprintPayload, dedupeStrings, editorMode, getCurrentPostContent,
    language, lastLocalDraftFingerprintRef, postId, postSlug, postVersion, pretty, refreshPublicPostReadViews,
    reportSaveFailure, reportValidationError, resolveAuthoringMetadataForWrite,
    serverBaselineEditorFingerprintRef, signalLocalDraftBaselineReady, cancelPendingAutosave,
    setIsTempDraftMode, setLastSaveError, setLoadingKey, setLocalDraftSavedAt, setPostSlug,
    setPostVersion, setPublishStatus, setResult, validateContentPreflight,
  ])

  const handleSaveServerTempDraft = useCallback(
    async (options?: { silent?: boolean }): Promise<boolean> => {
      const silent = options?.silent === true
      const normalizedPostId = postId.trim()
      if (editorMode !== "edit" || !normalizedPostId) return false
      if (loadingKey || tempDraftSaveInFlightRef.current) {
        if (!silent) {
          const isPublishInFlight =
            loadingKey === "writePost" || loadingKey === "modifyPost" || loadingKey === "publishTempPost"
          if (!isPublishInFlight) resolveAuthoringMetadataForWrite()
          saveLocalDraft?.({ silent: false, force: true })
          if (!isPublishInFlight) {
            setPublishStatus({
              tone: "success",
              text: isEn
                ? "Another save is in progress; backed up safely as a browser draft."
                : "다른 저장·업로드 작업 중이어서 브라우저 로컬 초안에 먼저 안전 저장했습니다.",
            }, "page")
          }
        }
        return false
      }

      const currentPostContent = getCurrentPostContent()
      const { tags: effectiveTags, category: effectiveCategory } = silent
        ? {
            tags: dedupeStrings(postTags),
            category: resolveCanonicalCategoryFromCatalog(postCategory, customCategoryCatalog ?? []),
          }
        : resolveAuthoringMetadataForWrite()
      const composed = composeEditorContent(currentPostContent, effectiveTags, {
        category: effectiveCategory,
        thumbnail: effectiveThumbnailUrl,
      })
      tempDraftSaveInFlightRef.current = true
      try {
        return await executeServerTempDraftSave({
          silent, isEn, normalizedPostId, postTitle, currentPostContent, composed, postVersion,
          effectiveTags, effectiveCategory, effectiveThumbnailUrl, postSummary, postSummarySource,
          postScheduledAt, postSeriesName, postSeriesOrder, postCanonicalUrl, postSlug,
          getCurrentPostContent, applyCanonicalWriteResponse, buildSuccessfulWriteFingerprintPayload,
          buildEditorStateFingerprint, dedupeStrings, serverBaselineEditorFingerprintRef,
          lastLocalDraftFingerprintRef, cancelPendingAutosave, signalLocalDraftBaselineReady,
          saveLocalDraft, setPostVersion, setPostSlug, setLocalDraftSavedAt, setLoadingKey, setLastSaveError,
          setPublishStatus,
        })
      } finally {
        tempDraftSaveInFlightRef.current = false
      }
    },
    [
      applyCanonicalWriteResponse, buildEditorStateFingerprint, buildSuccessfulWriteFingerprintPayload,
      cancelPendingAutosave, composeEditorContent, customCategoryCatalog, dedupeStrings, editorMode,
      effectiveThumbnailUrl, getCurrentPostContent, isEn, lastLocalDraftFingerprintRef, loadingKey,
      postCanonicalUrl, postCategory, postId, postScheduledAt, postSeriesName, postSeriesOrder, postSlug,
      postSummary, postSummarySource, postTags, postTitle, postVersion,
      resolveAuthoringMetadataForWrite, saveLocalDraft, serverBaselineEditorFingerprintRef,
      setLastSaveError, setLoadingKey, setLocalDraftSavedAt, setPostSlug, setPostVersion, setPublishStatus,
      signalLocalDraftBaselineReady, tempDraftSaveInFlightRef,
    ]
  )

  return {
    handlePublishTempDraft,
    handleSaveServerTempDraft,
  }
}
