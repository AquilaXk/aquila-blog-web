import type { Dispatch, MutableRefObject, SetStateAction } from "react"
import type { LocalDraftPayload, LocalDraftSource } from "./editorStudioMetaModel"
import type { PostVisibility } from "./editorStudioState"
import type { CanonicalSummaryState, SummaryIntent } from "./EditorStudioWorkspaceControllerRootModel"

export type StudioSetState<T> = Dispatch<SetStateAction<T>>
export type NoticeTone = "idle" | "loading" | "success" | "error"
export type PublishNotice = { tone: NoticeTone; text: string }
export type PublishTarget = "page" | "modal"
export type EditorMode = "create" | "edit"

export type UseEditorStudioLocalDraftLifecycleParams = {
  editorMode: EditorMode
  postId: string
  postVersion: number | null
  loadingKey: string
  postTitle: string
  postContent: string
  getCurrentPostContent: () => string
  postSummary: string
  postSummarySource: CanonicalSummaryState["summarySource"]
  summaryIntent: SummaryIntent
  postThumbnailUrl: string
  postThumbnailFocusX: number
  postThumbnailFocusY: number
  postThumbnailZoom: number
  postTags: string[]
  postCategory: string
  postVisibility: PostVisibility
  postScheduledAt?: string
  postSeriesName?: string
  postSeriesOrder?: number | null
  postCanonicalUrl?: string
  postSlug?: string
  setEditorMode: StudioSetState<EditorMode>
  setIsTempDraftMode: StudioSetState<boolean>
  setPostId: StudioSetState<string>
  setPostVersion: StudioSetState<number | null>
  setPreviewThumbnailSourceUrl: StudioSetState<string>
  setPostTitle: StudioSetState<string>
  setPostContent: StudioSetState<string>
  setPostSummary: StudioSetState<string>
  setPostSummarySource: StudioSetState<CanonicalSummaryState["summarySource"]>
  setSummaryIntent: StudioSetState<SummaryIntent>
  setPostThumbnailUrl: StudioSetState<string>
  setPostThumbnailFocusX: StudioSetState<number>
  setPostThumbnailFocusY: StudioSetState<number>
  setPostThumbnailZoom: StudioSetState<number>
  setPostTags: StudioSetState<string[]>
  setPostCategory: StudioSetState<string>
  setPostVisibility: StudioSetState<PostVisibility>
  setPostScheduledAt?: StudioSetState<string>
  setPostSeriesName?: StudioSetState<string>
  setPostSeriesOrder?: StudioSetState<number | null>
  setPostCanonicalUrl?: StudioSetState<string>
  setPostSlug?: StudioSetState<string>
  setLocalDraftSavedAt: StudioSetState<string>
  setPublishStatus: (notice: PublishNotice, target?: PublishTarget) => void
  dedupeStrings: (items: string[]) => string[]
  normalizeCategoryValue: (value: string) => string
  buildLocalDraftFingerprint: (
    payload: Omit<LocalDraftPayload, "savedAt" | "source" | "postVersion">
  ) => string
  persistLocalDraft: (payload: LocalDraftPayload) => void
  readLocalDraft: (source: LocalDraftSource) => LocalDraftPayload | null
  removeLocalDraft: (source: LocalDraftSource) => void
  lastLocalDraftFingerprintRef: MutableRefObject<string>
  lastWriteFingerprintRef: MutableRefObject<string>
  lastWriteIdempotencyKeyRef: MutableRefObject<string>
}
