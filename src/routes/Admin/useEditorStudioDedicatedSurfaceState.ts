/**
 * 참조 구현:
 * - TryGhost/Ghost apps/admin/src/editor/{editor-screen.tsx,post-editor.tsx,post-settings-sidebar.tsx} (MIT License, Copyright (c) Ghost Foundation)
 * - marktext/marktext src/muya/lib/contentState/focus.ts (MIT License, Copyright (c) 2018-present Jocs / MarkText)
 */
import type { KeyboardEventHandler, MutableRefObject } from "react"
import { useCallback, useEffect, useState } from "react"
import {
  EDITOR_SURFACE_FOCUS_MODE,
  EDITOR_SURFACE_GUIDE_OPEN,
  EDITOR_SURFACE_INSPECTOR_OPEN,
  EDITOR_SURFACE_MOBILE_PROPS_OPEN,
  EDITOR_SURFACE_OUTLINE_OPEN,
  EDITOR_SURFACE_ZEN_BITS,
  applyBitFlag,
  isComposingKeyboardEvent,
  isMobileEditorViewport,
  toggleFocusModeBits,
  toggleResponsiveSidebarBits,
} from "./editorStudioDedicatedSurfaceModel"
import { writeStoredDesktopSidebarMask } from "./editorStudioWritingFocus"

export const dismissMobilePanelsOnCanvasTap = (
  isZenMode: boolean,
  setPanelUiMask: (updater: (m: number) => number) => void
) => {
  if (isMobileEditorViewport() && !isZenMode) {
    setPanelUiMask((m) => m & ~EDITOR_SURFACE_ZEN_BITS)
  }
}

export const useEditorStudioDedicatedSurfaceState = ({
  defaultPanelUiMask,
  isPublishModalVisible,
  titleNodeRef,
  onOutlineBodyHeadingActivate,
}: {
  defaultPanelUiMask: number | undefined
  isPublishModalVisible: boolean
  titleNodeRef: MutableRefObject<HTMLTextAreaElement | null>
  onOutlineBodyHeadingActivate: (range: { from: number; to: number }) => void
}) => {
  const [panelUiMask, setPanelUiMask] = useState(defaultPanelUiMask ?? 0)
  const isGuideOpen = (panelUiMask & EDITOR_SURFACE_GUIDE_OPEN) !== 0
  const isOutlineOpen = (panelUiMask & EDITOR_SURFACE_OUTLINE_OPEN) !== 0
  const isInspectorOpen = (panelUiMask & EDITOR_SURFACE_INSPECTOR_OPEN) !== 0
  const isMobilePropertiesOpen = (panelUiMask & EDITOR_SURFACE_MOBILE_PROPS_OPEN) !== 0
  const isZenMode = (panelUiMask & EDITOR_SURFACE_FOCUS_MODE) !== 0

  const setIsGuideOpen = useCallback(
    (v: boolean) => setPanelUiMask((m) => applyBitFlag(m, EDITOR_SURFACE_GUIDE_OPEN, v)),
    []
  )
  const setIsOutlineOpen = useCallback((fn: boolean | ((p: boolean) => boolean)) => {
    setPanelUiMask((m) => {
      const next = applyBitFlag(m, EDITOR_SURFACE_OUTLINE_OPEN, fn)
      if (!isMobileEditorViewport()) writeStoredDesktopSidebarMask(next)
      return next
    })
  }, [])
  const setIsInspectorOpen = useCallback((fn: boolean | ((p: boolean) => boolean)) => {
    setPanelUiMask((m) => {
      const next = applyBitFlag(m, EDITOR_SURFACE_INSPECTOR_OPEN, fn)
      if (!isMobileEditorViewport()) writeStoredDesktopSidebarMask(next)
      return next
    })
  }, [])
  const setIsMobilePropertiesOpen = useCallback(
    (fn: (p: boolean) => boolean) =>
      setPanelUiMask((m) => applyBitFlag(m, EDITOR_SURFACE_MOBILE_PROPS_OPEN, fn)),
    []
  )

  const handleToggleZenMode = useCallback(() => {
    setPanelUiMask((m) => {
      const next = toggleFocusModeBits(m)
      if (!isMobileEditorViewport()) writeStoredDesktopSidebarMask(next)
      return next
    })
  }, [])
  const toggleResponsiveSidebar = useCallback((targetBit: number) => {
    setPanelUiMask((m) => {
      const next = toggleResponsiveSidebarBits(m, targetBit)
      if (!isMobileEditorViewport()) writeStoredDesktopSidebarMask(next)
      return next
    })
  }, [])

  useEffect(() => {
    if (!isPublishModalVisible) return
    setPanelUiMask((m) =>
      isMobileEditorViewport()
        ? m & ~(EDITOR_SURFACE_ZEN_BITS | EDITOR_SURFACE_GUIDE_OPEN)
        : m & ~EDITOR_SURFACE_GUIDE_OPEN
    )
  }, [isPublishModalVisible])

  const handleInlineExcerptKeyDown: KeyboardEventHandler<HTMLTextAreaElement> = useCallback(
    (event) => {
      if (isComposingKeyboardEvent(event)) return
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault()
        onOutlineBodyHeadingActivate({ from: 0, to: 0 })
        return
      }
      const target = event.currentTarget
      if (
        event.key === "ArrowDown" &&
        target.selectionStart === target.selectionEnd &&
        target.selectionEnd === target.value.length
      ) {
        event.preventDefault()
        onOutlineBodyHeadingActivate({ from: 0, to: 0 })
      } else if (
        event.key === "ArrowUp" &&
        target.selectionStart === target.selectionEnd &&
        target.selectionStart === 0
      ) {
        event.preventDefault()
        const titleNode = titleNodeRef.current
        if (titleNode) {
          titleNode.focus()
          const end = titleNode.value.length
          titleNode.setSelectionRange(end, end)
        }
      }
    },
    [onOutlineBodyHeadingActivate, titleNodeRef]
  )

  return {
    setPanelUiMask,
    isGuideOpen,
    isOutlineOpen,
    isInspectorOpen,
    isMobilePropertiesOpen,
    isZenMode,
    setIsGuideOpen,
    setIsOutlineOpen,
    setIsInspectorOpen,
    setIsMobilePropertiesOpen,
    handleToggleZenMode,
    toggleResponsiveSidebar,
    handleInlineExcerptKeyDown,
  }
}
