import { useEffect, type MutableRefObject } from "react"
import type { SiteLanguage } from "src/libs/language"
import { localDraftSourcesEqual, type LocalDraftPayload, type LocalDraftSource } from "./editorStudioMetaModel"
import { editorDraftNotice } from "./editorStudioDraftNoticeMessages"
import type {
  NoticeTone,
  PublishTarget,
  UseEditorStudioLocalDraftLifecycleParams,
} from "./editorStudioDraftLifecycleTypes"
import {
  computeStoredDraftFingerprint,
  decideLocalDraftAutosave,
  resolveEffectivePendingRestorableDraftFingerprint,
  resolveLocalDraftShouldAdoptBaseline,
  selectPreferredLocalDraftCandidate,
  type LocalDraftFingerprintSnapshot,
} from "./editorStudioDraftAutosaveDecisionModel"

export type UseEditorStudioDraftAutosaveEffectsParams = {
  language: SiteLanguage
  loadingKey: string
  draftSource: LocalDraftSource
  isPostIdTransitionGated: boolean
  isPostLoadInFlight: boolean
  localDraftFingerprint: string
  localDraftCandidates: LocalDraftFingerprintSnapshot[]
  baselineReadyEpoch: number
  postLoadInFlightEpoch: number
  postTitle: string
  postContent: string
  postSummary: string
  postSummarySource: UseEditorStudioLocalDraftLifecycleParams["postSummarySource"]
  summaryIntent: unknown
  postThumbnailUrl: string
  postTags: string[]
  postCategory: string
  postScheduledAt: string
  postSeriesName: string
  postCanonicalUrl: string
  postSlug?: string
  pendingSuccessfulBaselineSettleRef: MutableRefObject<boolean>
  pendingBaselineFingerprintRef: MutableRefObject<string | null>
  cachedRestorableDraftRef: MutableRefObject<{
    source: LocalDraftSource
    candidates: LocalDraftFingerprintSnapshot[]
    fingerprint: string | null
  } | null>
  lastLocalDraftFingerprintRef: MutableRefObject<string>
  ownSessionAutosaveRef: MutableRefObject<{ key: string | null; fingerprint: string } | null>
  pendingAutosaveTimerRef: MutableRefObject<number | null>
  autosaveEpochRef: MutableRefObject<number>
  readLocalDraft: (source: LocalDraftSource) => LocalDraftPayload | null
  buildLocalDraftFingerprint: UseEditorStudioLocalDraftLifecycleParams["buildLocalDraftFingerprint"]
  dedupeStrings: (items: string[]) => string[]
  normalizeCategoryValue: (raw: string) => string
  refreshLocalDraftCandidates: () => LocalDraftFingerprintSnapshot[]
  saveLocalDraft: (options?: {
    silent?: boolean
    expectedSource?: LocalDraftSource
    force?: boolean
  }) => boolean
  setLocalDraftCandidate: (
    updater:
      | LocalDraftFingerprintSnapshot
      | null
      | ((selected: LocalDraftFingerprintSnapshot | null) => LocalDraftFingerprintSnapshot | null)
  ) => void
  setPublishStatus: (status: { tone: NoticeTone; text: string }, target?: PublishTarget) => void
}

export const useEditorStudioDraftAutosaveEffects = ({
  language,
  loadingKey,
  draftSource,
  isPostIdTransitionGated,
  isPostLoadInFlight,
  localDraftFingerprint,
  localDraftCandidates,
  baselineReadyEpoch,
  postLoadInFlightEpoch,
  postTitle,
  postContent,
  postSummary,
  postSummarySource,
  summaryIntent,
  postThumbnailUrl,
  postTags,
  postCategory,
  postScheduledAt,
  postSeriesName,
  postCanonicalUrl,
  postSlug = "",
  pendingSuccessfulBaselineSettleRef,
  pendingBaselineFingerprintRef,
  cachedRestorableDraftRef,
  lastLocalDraftFingerprintRef,
  ownSessionAutosaveRef,
  pendingAutosaveTimerRef,
  autosaveEpochRef,
  readLocalDraft,
  buildLocalDraftFingerprint,
  dedupeStrings,
  normalizeCategoryValue,
  refreshLocalDraftCandidates,
  saveLocalDraft,
  setLocalDraftCandidate,
  setPublishStatus,
}: UseEditorStudioDraftAutosaveEffectsParams) => {
  useEffect(() => {
    const refresh = () => {
      let candidates: LocalDraftFingerprintSnapshot[]
      try {
        candidates = refreshLocalDraftCandidates()
      } catch {
        setPublishStatus({ tone: "error", text: editorDraftNotice(language, "localListReadFailed") }, "page")
        return
      }
      setLocalDraftCandidate((selected) => selectPreferredLocalDraftCandidate(candidates, selected?.key))
    }
    refresh()
    window.addEventListener("storage", refresh)
    window.addEventListener("aquila-local-drafts-changed", refresh)
    return () => {
      window.removeEventListener("storage", refresh)
      window.removeEventListener("aquila-local-drafts-changed", refresh)
    }
  }, [language, refreshLocalDraftCandidates, setLocalDraftCandidate, setPublishStatus])

  useEffect(() => {
    const shouldAdoptBaseline = resolveLocalDraftShouldAdoptBaseline({
      loadingKey,
      pendingSuccessfulBaseline: pendingSuccessfulBaselineSettleRef.current,
    })
    const baselineFingerprint = shouldAdoptBaseline ? pendingBaselineFingerprintRef.current : null
    if (shouldAdoptBaseline) {
      pendingSuccessfulBaselineSettleRef.current = false
      pendingBaselineFingerprintRef.current = null
    }

    const hasDraftContent =
      postTitle.trim().length > 0 || postContent.trim().length > 0 || postSummary.trim().length > 0 ||
      postThumbnailUrl.trim().length > 0 || postTags.length > 0 || postCategory.trim().length > 0 ||
      postScheduledAt.trim().length > 0 || postSeriesName.trim().length > 0 ||
      postCanonicalUrl.trim().length > 0 || postSlug.trim().length > 0

    let pendingRestorableDraftFingerprint: string | null = null
    const cached = cachedRestorableDraftRef.current
    if (cached && localDraftSourcesEqual(cached.source, draftSource) && cached.candidates === localDraftCandidates) {
      pendingRestorableDraftFingerprint = cached.fingerprint
    } else {
      const pendingDraft = readLocalDraft(draftSource)
      pendingRestorableDraftFingerprint = pendingDraft?.savedAt
        ? computeStoredDraftFingerprint(pendingDraft, buildLocalDraftFingerprint, dedupeStrings, normalizeCategoryValue)
        : null
      cachedRestorableDraftRef.current = { source: draftSource, candidates: localDraftCandidates, fingerprint: pendingRestorableDraftFingerprint }
    }

    const decision = decideLocalDraftAutosave({
      loadingKey,
      shouldAdoptBaseline,
      baselineFingerprint,
      isPostLoadInFlight,
      isPostIdTransitionGated,
      hasDraftContent,
      editorFingerprint: localDraftFingerprint,
      lastArmedFingerprint: lastLocalDraftFingerprintRef.current,
      pendingRestorableDraftFingerprint: resolveEffectivePendingRestorableDraftFingerprint(
        pendingRestorableDraftFingerprint,
        ownSessionAutosaveRef.current?.fingerprint ?? null
      ),
    })

    if (decision.action === "skip") {
      return
    }

    if (
      decision.action === "adopt-baseline" ||
      decision.action === "adopt-baseline-and-schedule"
    ) {
      lastLocalDraftFingerprintRef.current = decision.fingerprint
      if (decision.action === "adopt-baseline") {
        return
      }
    }

    const expectedSource = draftSource
    const currentEpoch = autosaveEpochRef.current
    if (pendingAutosaveTimerRef.current !== null) {
      window.clearTimeout(pendingAutosaveTimerRef.current)
    }
    pendingAutosaveTimerRef.current = window.setTimeout(() => {
      pendingAutosaveTimerRef.current = null
      if (autosaveEpochRef.current === currentEpoch) {
        saveLocalDraft({ silent: true, expectedSource })
      }
    }, 1200)

    return () => {
      if (pendingAutosaveTimerRef.current !== null) {
        window.clearTimeout(pendingAutosaveTimerRef.current)
        pendingAutosaveTimerRef.current = null
      }
    }
  }, [
    autosaveEpochRef, baselineReadyEpoch, buildLocalDraftFingerprint, cachedRestorableDraftRef,
    dedupeStrings, draftSource, isPostIdTransitionGated, isPostLoadInFlight,
    lastLocalDraftFingerprintRef, loadingKey, localDraftCandidates, localDraftFingerprint,
    normalizeCategoryValue, ownSessionAutosaveRef, pendingAutosaveTimerRef,
    pendingBaselineFingerprintRef, pendingSuccessfulBaselineSettleRef, postCanonicalUrl, postCategory,
    postContent, postLoadInFlightEpoch, postScheduledAt, postSeriesName, postSlug, postSummary,
    postSummarySource, summaryIntent, postTags, postThumbnailUrl, postTitle, readLocalDraft,
    saveLocalDraft,
  ])
}
