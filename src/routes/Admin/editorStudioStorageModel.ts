import type { SiteLanguage } from "src/libs/language"
import { clearAllAdminEditorLocalDrafts } from "src/libs/privacy/browserStorageRegistry"
import { normalizeCategoryValue } from "src/libs/utils"
import type { SummaryIntent } from "./EditorStudioWorkspaceControllerRootModel"
import {
  clampThumbnailFocusX,
  clampThumbnailFocusY,
  clampThumbnailZoom,
  DEFAULT_THUMBNAIL_FOCUS_X,
  DEFAULT_THUMBNAIL_FOCUS_Y,
  DEFAULT_THUMBNAIL_ZOOM,
  parseThumbnailFocusXFromUrl,
  parseThumbnailFocusYFromUrl,
  parseThumbnailZoomFromUrl,
  stripThumbnailFocusFromUrl,
} from "src/libs/thumbnailFocus"
import {
  dedupeStrings,
  normalizeSafeImageUrl,
  type LocalDraftPayload,
  type LocalDraftSource,
} from "./editorStudioMetaModel"

export const TAG_CATALOG_STORAGE_KEY = "admin.editor.customTags"
export const CATEGORY_CATALOG_STORAGE_KEY = "admin.editor.customCategories"
export const LOCAL_DRAFT_CREATE_STORAGE_KEY = "admin.editor.localDraft.create.v3"
export const LOCAL_DRAFT_POST_STORAGE_KEY_PREFIX = "admin.editor.localDraft.post."
// 임의·조정 가능 값: 브라우저 로컬 초안 보관 기간과 포스트 슬롯 상한(실측 근거 없음)
export const LOCAL_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000
export const LOCAL_DRAFT_POST_SLOT_LIMIT = 20

let browserDocumentId: string | null = null

export const getLocalDraftDocumentId = (): string => {
  if (typeof window === "undefined") throw new Error("Draft document identity is browser-only")
  if (browserDocumentId) return browserDocumentId
  if (!globalThis.crypto?.randomUUID) throw new Error("Secure browser document identity is unavailable")
  browserDocumentId = globalThis.crypto.randomUUID()
  return browserDocumentId
}

export const isLocalDraftExpired = (savedAt: string, nowMs: number = Date.now()) => {
  const savedAtMs = Date.parse(savedAt)
  if (!Number.isFinite(savedAtMs)) return true
  if (savedAtMs > nowMs) return true
  return nowMs - savedAtMs >= LOCAL_DRAFT_MAX_AGE_MS
}

export const resolveLocalDraftSource = (
  editorMode: "create" | "edit",
  postId: string
): LocalDraftSource => {
  const normalizedPostId = postId.trim()
  if (editorMode === "edit" && normalizedPostId) {
    return { kind: "post", postId: normalizedPostId }
  }
  return { kind: "create" }
}

export const localDraftStorageKey = (source: LocalDraftSource): string => {
  if (source.kind === "create") return LOCAL_DRAFT_CREATE_STORAGE_KEY
  return `${LOCAL_DRAFT_POST_STORAGE_KEY_PREFIX}${source.postId.trim()}.v3`
}

export const localDraftStorageKeyForDocument = (source: LocalDraftSource, documentId: string): string => {
  const owner = documentId.trim()
  if (!owner) throw new Error("Draft document identity is required")
  if (source.kind === "create") return `admin.editor.localDraft.create.${owner}.v3`
  return `${LOCAL_DRAFT_POST_STORAGE_KEY_PREFIX}${source.postId.trim()}.${owner}.v3`
}

export const resolveCurrentDocumentDraftStorageKey = (source: LocalDraftSource): string | null => {
  try {
    return localDraftStorageKeyForDocument(source, getLocalDraftDocumentId())
  } catch {
    return null
  }
}

export const describeLocalDraftSlot = (
  draft: Pick<LocalDraftPayload, "title" | "savedAt" | "source">,
  language: SiteLanguage = "ko"
): string => {
  const savedClock = draft.savedAt ? draft.savedAt.slice(11, 16) : ""
  const savedSuffix = savedClock ? ` · ${savedClock}` : ""
  if (draft.source.kind === "create") {
    return `${language === "en" ? "New post" : "새 글"}${savedSuffix}`
  }
  const title = draft.title.trim() || (language === "en" ? "Untitled" : "제목 없음")
  return `${language === "en" ? "Post" : "글"} #${draft.source.postId} · ${title}${savedSuffix}`
}

const getSafeLocalStorage = (): Storage | null => {
  if (typeof window === "undefined") return null
  try {
    return window.localStorage ?? null
  } catch {
    return null
  }
}

export const readStoredCatalog = (storageKey: string) => {
  const storage = getSafeLocalStorage()
  if (!storage) return []

  try {
    const raw = storage.getItem(storageKey)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed)
      ? dedupeStrings(parsed.filter((item): item is string => typeof item === "string"))
      : []
  } catch {
    return []
  }
}

export const persistCatalog = (storageKey: string, values: string[]) => {
  const storage = getSafeLocalStorage()
  if (!storage) return
  try {
    storage.setItem(storageKey, JSON.stringify(dedupeStrings(values)))
  } catch {}
}

const normalizeLocalDraftSource = (parsed: Partial<LocalDraftPayload>): LocalDraftSource | null => {
  const source = parsed.source
  if (!source || typeof source !== "object") return null
  if (source.kind === "create") return { kind: "create" }
  if (source.kind === "post" && typeof source.postId === "string" && source.postId.trim()) {
    return { kind: "post", postId: source.postId.trim() }
  }
  return null
}

const parseLocalDraftPayload = (
  raw: string,
  expectedSource: LocalDraftSource
): LocalDraftPayload | null => {
  try {
    const parsed = JSON.parse(raw) as Partial<LocalDraftPayload>
    if (!parsed || typeof parsed !== "object") return null
    const savedAt = typeof parsed.savedAt === "string" ? parsed.savedAt : ""
    if (isLocalDraftExpired(savedAt)) return null

    const source = normalizeLocalDraftSource(parsed)
    if (!source) return null
    if (source.kind !== expectedSource.kind) return null
    if (source.kind === "post" && expectedSource.kind === "post" && source.postId !== expectedSource.postId) return null

    const visibility = parsed.visibility
    const isValidVisibility =
      visibility === "PRIVATE" || visibility === "PUBLIC_UNLISTED" || visibility === "PUBLIC_LISTED"
    const rawThumbnailUrl =
      typeof parsed.thumbnailUrl === "string" ? normalizeSafeImageUrl(parsed.thumbnailUrl) : ""
    const legacyFocusX = parseThumbnailFocusXFromUrl(rawThumbnailUrl, DEFAULT_THUMBNAIL_FOCUS_X)
    const legacyFocusY = parseThumbnailFocusYFromUrl(rawThumbnailUrl, DEFAULT_THUMBNAIL_FOCUS_Y)
    const legacyZoom = parseThumbnailZoomFromUrl(rawThumbnailUrl, DEFAULT_THUMBNAIL_ZOOM)
    const parsedFocusX =
      typeof parsed.thumbnailFocusX === "number"
        ? clampThumbnailFocusX(parsed.thumbnailFocusX)
        : legacyFocusX
    const parsedFocusY =
      typeof parsed.thumbnailFocusY === "number"
        ? clampThumbnailFocusY(parsed.thumbnailFocusY)
        : legacyFocusY
    const parsedZoom =
      typeof parsed.thumbnailZoom === "number"
        ? clampThumbnailZoom(parsed.thumbnailZoom)
        : legacyZoom

    const postVersion =
      typeof parsed.postVersion === "number" && Number.isFinite(parsed.postVersion)
        ? parsed.postVersion
        : null

    const summary = typeof parsed.summary === "string" ? parsed.summary : null
    const summarySource =
      parsed.summarySource === "MANUAL" ||
      parsed.summarySource === "LEADING_BLOCK" ||
      parsed.summarySource === "EXTRACTED" ||
      parsed.summarySource === "MIGRATED" ||
      parsed.summarySource === "NONE"
        ? parsed.summarySource
        : null
    const summaryIntent: SummaryIntent | null =
      parsed.summaryIntent && typeof parsed.summaryIntent === "object" && "kind" in parsed.summaryIntent
        ? parsed.summaryIntent.kind === "unchanged"
          ? { kind: "unchanged" }
          : parsed.summaryIntent.kind === "auto"
            ? { kind: "auto" }
            : parsed.summaryIntent.kind === "manual" && typeof parsed.summaryIntent.summary === "string"
              ? { kind: "manual", summary: parsed.summaryIntent.summary }
              : null
        : null
    if (summary == null || summarySource == null || summaryIntent == null) return null
    if ((summarySource === "NONE") !== (summary.length === 0)) return null
    if (summarySource !== "NONE" && summary.trim().length === 0) return null
    if (summaryIntent.kind === "manual" && summaryIntent.summary !== summary) return null

    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      content: typeof parsed.content === "string" ? parsed.content : "",
      summary,
      summarySource,
      summaryIntent,
      thumbnailUrl: stripThumbnailFocusFromUrl(rawThumbnailUrl),
      thumbnailFocusX: parsedFocusX,
      thumbnailFocusY: parsedFocusY,
      thumbnailZoom: parsedZoom,
      tags: Array.isArray(parsed.tags)
        ? dedupeStrings(parsed.tags.filter((item): item is string => typeof item === "string"))
        : [],
      category: typeof parsed.category === "string" && parsed.category.trim() ? normalizeCategoryValue(parsed.category) : "",
      visibility: isValidVisibility ? visibility : "PUBLIC_LISTED",
      scheduledAt: typeof parsed.scheduledAt === "string" ? parsed.scheduledAt : "",
      seriesName: typeof parsed.seriesName === "string" ? parsed.seriesName : "",
      seriesOrder:
        typeof parsed.seriesOrder === "number" && Number.isInteger(parsed.seriesOrder) && parsed.seriesOrder >= 1
          ? parsed.seriesOrder
          : null,
      canonicalUrl: typeof parsed.canonicalUrl === "string" ? parsed.canonicalUrl : "",
      slug: typeof parsed.slug === "string" ? parsed.slug : "",
      savedAt,
      source,
      postVersion,
    }
  } catch {
    return null
  }
}

const listDraftEntries = (source: LocalDraftSource): Array<{ key: string; savedAtMs: number }> => {
  if (typeof window === "undefined") return []
  const entries: Array<{ key: string; savedAtMs: number }> = []
  const keys: string[] = []
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index)
    const prefix = source.kind === "create" ? "admin.editor.localDraft.create" : LOCAL_DRAFT_POST_STORAGE_KEY_PREFIX
    if (!key?.startsWith(prefix) || !key.endsWith(".v3")) continue
    keys.push(key)
  }
  for (const key of keys) {
    const raw = window.localStorage.getItem(key)
    if (!raw) continue
    try {
      const parsed = JSON.parse(raw) as { savedAt?: string }
      const savedAtMs = Date.parse(typeof parsed.savedAt === "string" ? parsed.savedAt : "")
      if (!Number.isFinite(savedAtMs) || isLocalDraftExpired(parsed.savedAt ?? "")) {
        try {
          window.localStorage.removeItem(key)
        } catch {}
        continue
      }
      entries.push({ key, savedAtMs })
    } catch {
      try {
        window.localStorage.removeItem(key)
      } catch {}
    }
  }
  return entries
}

const admitLocalDraftSlot = (source: LocalDraftSource, storageKey: string) => {
  if (typeof window === "undefined") return
  if (window.localStorage.getItem(storageKey) !== null) return
  const entries = listDraftEntries(source)
  if (!entries.some((entry) => entry.key === storageKey) && entries.length >= LOCAL_DRAFT_POST_SLOT_LIMIT) {
    throw new DOMException("Local draft slots are full", "QuotaExceededError")
  }
}

export const readLocalDraft = (source: LocalDraftSource): LocalDraftPayload | null => {
  const storage = getSafeLocalStorage()
  if (!storage) return null

  try {
    const storageKey = localDraftStorageKeyForDocument(source, getLocalDraftDocumentId())
    const raw = storage.getItem(storageKey)
    if (!raw) return null
    const parsed = parseLocalDraftPayload(raw, source)
    if (!parsed) {
      storage.removeItem(storageKey)
      return null
    }
    return parsed
  } catch {
    return null
  }
}

export const persistLocalDraft = (payload: LocalDraftPayload) => {
  if (typeof window === "undefined") return

  const source = payload.source
  const storageKey = localDraftStorageKeyForDocument(source, getLocalDraftDocumentId())
  admitLocalDraftSlot(source, storageKey)
  window.localStorage.setItem(storageKey, JSON.stringify(payload))
  window.dispatchEvent?.(new Event("aquila-local-drafts-changed"))
}

export const removeLocalDraft = (source: LocalDraftSource) => {
  if (typeof window === "undefined") return
  window.localStorage.removeItem(localDraftStorageKeyForDocument(source, getLocalDraftDocumentId()))
  window.dispatchEvent?.(new Event("aquila-local-drafts-changed"))
}

export const captureLocalDraftCleanup = (source: LocalDraftSource): (() => boolean) => {
  const storage = getSafeLocalStorage()
  if (!storage) return () => false
  try {
    const key = localDraftStorageKeyForDocument(source, getLocalDraftDocumentId())
    const submitted = storage.getItem(key)
    return () => {
      try {
        if (submitted === null || storage.getItem(key) !== submitted) return false
        storage.removeItem(key)
        window.dispatchEvent?.(new Event("aquila-local-drafts-changed"))
        return true
      } catch {
        return false
      }
    }
  } catch {
    return () => false
  }
}

export type LocalDraftCandidate = { key: string; draft: LocalDraftPayload }

export const listLocalDraftCandidates = (source: LocalDraftSource): LocalDraftCandidate[] => {
  if (typeof window === "undefined") return []
  const candidates: LocalDraftCandidate[] = []
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index)
    if (!key?.endsWith(".v3")) continue
    const isSourceKey = source.kind === "create"
      ? key === LOCAL_DRAFT_CREATE_STORAGE_KEY || key.startsWith("admin.editor.localDraft.create.")
      : key === localDraftStorageKey(source) || key.startsWith(`${LOCAL_DRAFT_POST_STORAGE_KEY_PREFIX}${source.postId}.`)
    if (!isSourceKey) continue
    const raw = window.localStorage.getItem(key)
    if (!raw) continue
    const draft = parseLocalDraftPayload(raw, source)
    if (draft) candidates.push({ key, draft })
  }
  return candidates
}

export const readLocalDraftCandidate = (source: LocalDraftSource, key: string): LocalDraftPayload | null => {
  if (typeof window === "undefined") return null
  const candidate = listLocalDraftCandidates(source).find((entry) => entry.key === key)
  return candidate?.draft ?? null
}

export const removeLocalDraftCandidate = (source: LocalDraftSource, key: string) => {
  if (typeof window === "undefined") return
  if (listLocalDraftCandidates(source).some((candidate) => candidate.key === key)) {
    window.localStorage.removeItem(key)
    window.dispatchEvent?.(new Event("aquila-local-drafts-changed"))
  }
}

export const clearAllLocalDrafts = (): void => {
  try {
    clearAllAdminEditorLocalDrafts()
  } catch {}
}
