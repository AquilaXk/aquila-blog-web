import type { NextRouter } from "next/router"
import type { Dispatch, MutableRefObject, SetStateAction } from "react"
import type { ApiEditorPostDto } from "src/apis/backend/posts/PostApiDtos"
import type { PostVisibility, RsData } from "src/types"
import type { LocalDraftPayload, LocalDraftSource } from "./editorStudioMetaModel"
import type { CanonicalSummaryState, SummaryIntent } from "./EditorStudioWorkspaceControllerRootModel"

export type StudioSetState<T> = Dispatch<SetStateAction<T>>
export type NoticeTone = "idle" | "loading" | "success" | "error"
export type PublishNotice = { tone: NoticeTone; text: string }
export type PublishTarget = "page" | "modal"
export type EditorMode = "create" | "edit"

export type ResolvedEditorMetaSnapshot = {
  body: string
  thumbnailUrl: string
  thumbnailFocusX: number
  thumbnailFocusY: number
  thumbnailZoom: number
  tags: string[]
  category: string
}

export type PostForEditor = ApiEditorPostDto & {
  id: string | number
  version?: number | null
  title?: string
  content?: string
  contentHtml?: string | null
  published: boolean
  listed: boolean
  tempDraft?: boolean
}

export type AdminPostListItem = {
  id: number
  title: string
  modifiedAt: string
  deletedAt?: string | null
  published: boolean
  listed: boolean
  tempDraft?: boolean
}

export type PageDto<T> = {
  content?: T[]
}

export type EditorFingerprintPayload = {
  title: string
  content: string
  summary: string
  summarySource: CanonicalSummaryState["summarySource"]
  summaryIntent: SummaryIntent
  thumbnailUrl: string
  thumbnailFocusX: number
  thumbnailFocusY: number
  thumbnailZoom: number
  tags: string[]
  category: string
  visibility: PostVisibility
  scheduledAt?: string
  seriesName?: string
  seriesOrder?: number | null
  canonicalUrl?: string
  slug?: string
}

export type UseEditorStudioDraftLifecycleParams = {
  router: NextRouter
  toEditorPostRoute: (id: string | number) => string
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
  editorMode: EditorMode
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
  setLoadingKey: StudioSetState<string>
  setResult: StudioSetState<string>
  setIsNewEditorBootstrapPending: StudioSetState<boolean>
  activateComposeSurface: () => void
  setPublishStatus: (notice: PublishNotice, target?: PublishTarget) => void
  dedupeStrings: (items: string[]) => string[]
  normalizeCategoryValue: (value: string) => string
  buildLocalDraftFingerprint: (
    payload: Omit<LocalDraftPayload, "savedAt" | "source" | "postVersion">
  ) => string
  persistLocalDraft: (payload: LocalDraftPayload) => void
  readLocalDraft: (source: LocalDraftSource) => LocalDraftPayload | null
  removeLocalDraft: (source: LocalDraftSource) => void
  buildEditorStateFingerprint: (payload: EditorFingerprintPayload) => string
  pretty: (value: unknown) => string
  resolveEditorMetaSnapshot: (content: string) => ResolvedEditorMetaSnapshot
  syncEditorMeta: (content: string, summary: CanonicalSummaryState) => ResolvedEditorMetaSnapshot
  buildEmptyEditorMetaSnapshot: () => ResolvedEditorMetaSnapshot
  isBlankServerTempDraft: (
    post: Pick<PostForEditor, "title" | "published" | "listed" | "tempDraft">,
    snapshot: ResolvedEditorMetaSnapshot
  ) => boolean
  toVisibility: (published: boolean, listed: boolean, scheduledAt?: string | null) => PostVisibility
  requestTempPostWithConflictRetry: (
    loadExistingTempPostForRecovery: () => Promise<PostForEditor | null>
  ) => Promise<RsData<PostForEditor>>
  defaultThumbnailFocusX: number
  defaultThumbnailFocusY: number
  defaultThumbnailZoom: number
  lastLocalDraftFingerprintRef: MutableRefObject<string>
  lastWriteFingerprintRef: MutableRefObject<string>
  lastWriteIdempotencyKeyRef: MutableRefObject<string>
  serverBaselineEditorFingerprintRef: MutableRefObject<string>
  tempPostRequestRef: MutableRefObject<Promise<RsData<PostForEditor>> | null>
}
