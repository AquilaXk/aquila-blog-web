import type { QueryClient } from "@tanstack/react-query"
import {
  type ChangeEvent,
  type Dispatch,
  type KeyboardEvent,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from "react"
import { getFeedPostsPage, invalidatePublicPostReadCaches } from "src/apis/backend/posts"
import { getPublicWikilinkCatalogPosts } from "src/apis/backend/posts/PostApiWikilinkRequests"
import { registerInternalPostSuggestions } from "src/components/markdown-editor/markdownEditorCompletions"
import { revalidateSavedPost } from "./editorPostSaveRefresh"
import {
  isComposingKeyboardEvent,
  pretty,
  syncTitleTextareaHeight,
  type JsonValue,
  type NoticeState,
} from "./EditorStudioWorkspaceControllerRootModel"
import type { EditorMode } from "./editorStudioState"
import type { MarkdownEditorFocusRequest } from "src/components/markdown-editor/MarkdownEditor"

type PublishNoticeTarget = "auto" | "page" | "modal"

const markdownEditorFocusRequestRef: { current: MarkdownEditorFocusRequest | null } = { current: null }
const toggleViewModeRequestRef: { current: (() => void) | null } = { current: null }
const excerptFieldRef: { current: HTMLTextAreaElement | null } = { current: null }

export const handleMarkdownEditorFocusRequestReady = (focus: MarkdownEditorFocusRequest | null) => {
  markdownEditorFocusRequestRef.current = focus
}

export const handleToggleViewModeRequestReady = (toggle: (() => void) | null) => {
  toggleViewModeRequestRef.current = toggle
}

export const requestToggleEditorViewMode = () => {
  toggleViewModeRequestRef.current?.()
}

export const handleExcerptFieldRef = (node: HTMLTextAreaElement | null) => {
  excerptFieldRef.current = node
}

export const requestMarkdownEditorFocus = (selection?: { from: number; to: number }) => {
  markdownEditorFocusRequestRef.current?.(selection)
}

export const requestMarkdownEditorInsertSnippet = (
  insertSnippet: string,
  fallbackSelection?: { from: number; to: number }
): boolean => Boolean(markdownEditorFocusRequestRef.current?.({ insertSnippet, fallbackSelection }))

type UseEditorStudioWorkspaceControllerRuntimeArgs = {
  isPublishModalOpen: boolean
  loadingKey: string
  postId: string
  postTitle: string
  queryClient: QueryClient
  setEditorMode: Dispatch<SetStateAction<EditorMode>>
  setIsTempDraftMode: Dispatch<SetStateAction<boolean>>
  setLoadingKey: Dispatch<SetStateAction<string>>
  setPostId: Dispatch<SetStateAction<string>>
  setPostTitle: Dispatch<SetStateAction<string>>
  setPostVersion: Dispatch<SetStateAction<number | null>>
  setPublishModalNotice: Dispatch<SetStateAction<NoticeState>>
  setPublishNotice: Dispatch<SetStateAction<NoticeState>>
  setResult: Dispatch<SetStateAction<string>>
}

export const useEditorStudioWorkspaceControllerRuntime = ({
  isPublishModalOpen,
  loadingKey,
  postId,
  postTitle,
  queryClient,
  setEditorMode,
  setIsTempDraftMode,
  setLoadingKey,
  setPostId,
  setPostTitle,
  setPostVersion,
  setPublishModalNotice,
  setPublishNotice,
  setResult,
}: UseEditorStudioWorkspaceControllerRuntimeArgs) => {
  const titleFieldRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    let cancelled = false
    const registerCatalogEntries = (
      entries: Array<{ id?: string | number; slug?: string; title?: string }>
    ) => {
      if (cancelled) return
      registerInternalPostSuggestions(
        entries
          .filter((post) => Boolean(post?.title?.trim()))
          .map((post) => ({
            id: post.id,
            slug: post.slug || (post.id !== undefined ? String(post.id) : undefined),
            title: post.title!.trim(),
          }))
      )
    }

    void getPublicWikilinkCatalogPosts()
      .then((catalogEntries) => {
        if (Array.isArray(catalogEntries)) {
          registerCatalogEntries(catalogEntries)
        }
      })
      .catch(async () => {
        const page = await getFeedPostsPage({ page: 1, pageSize: 30 }).catch(() => null)
        if (Array.isArray(page?.posts)) {
          registerCatalogEntries(page.posts)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  const refreshPublicPostReadViews = useCallback(async (
    affectedPostId?: string | number,
    ...slugCandidates: Array<string | null | undefined>
  ) => {
    const resolvedPostId =
      typeof affectedPostId === "number"
        ? affectedPostId
        : typeof affectedPostId === "string"
          ? affectedPostId.trim()
          : postId.trim()

    await invalidatePublicPostReadCaches(queryClient, resolvedPostId || undefined)
    if (!resolvedPostId) return

    await revalidateSavedPost(resolvedPostId, ...slugCandidates)
  }, [postId, queryClient])

  const run = useCallback(async (key: string, fn: () => Promise<JsonValue>) => {
    try {
      setLoadingKey(key)
      const data = await fn()
      setResult(pretty(data))
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setResult(pretty({ error: message }))
    } finally {
      setLoadingKey("")
    }
  }, [setLoadingKey, setResult])

  const disabled = useCallback((key: string) => loadingKey.length > 0 && loadingKey !== key, [loadingKey])

  const handleTitleFieldRef = useCallback((node: HTMLTextAreaElement | null) => {
    titleFieldRef.current = node
    syncTitleTextareaHeight(node)
  }, [])

  const handleTitleChange = useCallback((event: ChangeEvent<HTMLTextAreaElement>) => {
    setPostTitle(event.target.value.replace(/\r\n?/g, "\n"))
    syncTitleTextareaHeight(event.target)
  }, [setPostTitle])

  const handleTitleKeyDown = useCallback((event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (isComposingKeyboardEvent(event)) return
    const focusAfterTitle = () => {
      const excerptNode = excerptFieldRef.current
      if (excerptNode) {
        excerptNode.focus()
        excerptNode.setSelectionRange(0, 0)
        return
      }
      markdownEditorFocusRequestRef.current?.({ from: 0, to: 0 })
    }
    if (event.key === "Enter") {
      event.preventDefault()
      focusAfterTitle()
    } else if (event.key === "ArrowDown") {
      const target = event.currentTarget
      if (
        target.selectionStart === target.selectionEnd &&
        !target.value.slice(target.selectionEnd).includes("\n")
      ) {
        event.preventDefault()
        focusAfterTitle()
      }
    }
  }, [])

  const handleFocusTitle = useCallback(() => {
    const node = titleFieldRef.current
    if (!node) return
    node.focus()
    const len = node.value.length
    node.setSelectionRange(len, len)
  }, [])

  const handleFocusPreviousFromBody = useCallback(() => {
    const excerptNode = excerptFieldRef.current
    if (excerptNode) {
      excerptNode.focus()
      const len = excerptNode.value.length
      excerptNode.setSelectionRange(len, len)
      return
    }
    handleFocusTitle()
  }, [handleFocusTitle])

  useEffect(() => {
    syncTitleTextareaHeight(titleFieldRef.current)
  }, [postTitle])

  const handleSelectedPostIdChange = useCallback(
    (nextPostId: string) => {
      const normalizedPostId = nextPostId.trim()
      setPostId(normalizedPostId)
      if (normalizedPostId !== postId.trim()) {
        setEditorMode("create")
        setPostVersion(null)
        setIsTempDraftMode(false)
      }
    },
    [postId, setEditorMode, setIsTempDraftMode, setPostId, setPostVersion]
  )

  const setPublishStatus = useCallback(
    (next: NoticeState, target: PublishNoticeTarget = "auto") => {
      if (target === "page") {
        setPublishNotice(next)
        return
      }

      if (target === "modal") {
        setPublishModalNotice(next)
        return
      }

      if (isPublishModalOpen) {
        setPublishModalNotice(next)
        return
      }

      setPublishNotice(next)
    },
    [isPublishModalOpen, setPublishModalNotice, setPublishNotice]
  )

  return {
    disabled,
    handleFocusPreviousFromBody,
    handleFocusTitle,
    handleSelectedPostIdChange,
    handleTitleChange,
    handleTitleFieldRef,
    handleTitleKeyDown,
    refreshPublicPostReadViews,
    run,
    setPublishStatus,
  }
}
