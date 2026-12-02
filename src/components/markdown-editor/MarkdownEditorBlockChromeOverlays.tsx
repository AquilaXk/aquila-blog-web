/**
 * 참조 구현:
 * - steven-tey/novel packages/headless/src/components/editor-bubble.tsx (Apache-2.0 License, Copyright (c) Steven Tey)
 */
import type { ComponentType, MutableRefObject, ReactNode, RefObject } from "react"
import type { SiteLanguage } from "src/libs/language"
import { getBlockChromeLabels, getColorSwatchLabel } from "./markdownEditorBlockChromeLabels"
import { EDITOR_COLOR_SWATCH_SPECS } from "./markdownEditorBlockChromeModel"
import {
  BubbleActionButton,
  BubbleColorSwatchPopover,
  BubbleColorTriggerGlyph,
  BubbleDivider,
  ColorSwatchDot,
} from "./MarkdownEditorBlockChrome.styles"
import {
  MarkdownEditorBubbleLinkPopover,
  parseMarkdownLinkSelection,
} from "./MarkdownEditorBubbleLinkPopover"
import {
  EditorIconBold,
  EditorIconHeading1,
  EditorIconHeading2,
  EditorIconHeading3,
  EditorIconHighlight,
  EditorIconInlineCode,
  EditorIconItalic,
  EditorIconLink,
  EditorIconParagraph,
  EditorIconQuote,
  EditorIconStrikethrough,
  EditorIconTaskList,
} from "./MarkdownEditorIcons"
import type { MarkdownFormatShortcut } from "./markdownEditorKeyboardModel"
import type { MarkdownEditorListCommand } from "./markdownEditorListCommandsModel"
import { isWrapSelectionActive, type PlannedTextMutation } from "./markdownEditorTextMutation"

export type BlockChromeOverlaysProps = {
  SelectionBubbleToolbar: ComponentType<{
    ref?: RefObject<HTMLDivElement | null>
    role: string
    "aria-label": string
    "data-testid": string
    $top: number
    $left: number
    children?: ReactNode
  }>
  language: SiteLanguage
  value: string
  selection: { from: number; to: number }
  selectedText: string
  canShowBubble: boolean
  bubblePosition: { top: number; left: number } | null
  linkAnchorPosition: { top: number; left: number } | null
  activeCursorLink: { from: number; to: number } | null
  isColorPopoverOpen: boolean
  isLinkPopoverOpen: boolean
  bubbleRef: RefObject<HTMLDivElement | null>
  colorPopoverRef: RefObject<HTMLDivElement | null>
  suppressedLinkSelectionRef: MutableRefObject<{ from: number; to: number } | null>
  onStripBlockPrefix: () => void
  onApplySnippet: (before: string, after?: string, options?: { toggle?: boolean }) => void
  onApplyListCommand: (command: MarkdownEditorListCommand) => void
  onApplyFormatShortcut: (shortcut: MarkdownFormatShortcut) => void
  onApplyColorSwatch: (token: string) => void
  onToggleLinkPopover: () => void
  onToggleColorPopover: () => void
  onClosePopover: () => void
  onDismissLinkPopover: () => void
  onTriggerSlashCommand: (plan: PlannedTextMutation) => void
}

export const MarkdownEditorBlockChromeOverlays = ({
  SelectionBubbleToolbar,
  language,
  value,
  selection,
  selectedText,
  canShowBubble,
  bubblePosition,
  linkAnchorPosition,
  activeCursorLink,
  isColorPopoverOpen,
  isLinkPopoverOpen,
  bubbleRef,
  colorPopoverRef,
  suppressedLinkSelectionRef,
  onStripBlockPrefix,
  onApplySnippet,
  onApplyListCommand,
  onApplyFormatShortcut,
  onApplyColorSwatch,
  onToggleLinkPopover,
  onToggleColorPopover,
  onClosePopover,
  onDismissLinkPopover,
  onTriggerSlashCommand,
}: BlockChromeOverlaysProps) => {
  const labels = getBlockChromeLabels(language)
  const bubbleButtons = [
    { label: labels.selParagraph, icon: <EditorIconParagraph size={14} />, run: () => onStripBlockPrefix() },
    { label: labels.selHeading1, icon: <EditorIconHeading1 size={14} />, run: () => onApplySnippet("# ", "") },
    { label: labels.selHeading2, icon: <EditorIconHeading2 size={14} />, run: () => onApplySnippet("## ", "") },
    { label: labels.selHeading3, icon: <EditorIconHeading3 size={14} />, run: () => onApplySnippet("### ", "") },
    { label: labels.selQuote, icon: <EditorIconQuote size={14} />, run: () => onApplySnippet("> ", "") },
    { label: labels.selTask, icon: <EditorIconTaskList size={14} />, run: () => onApplyListCommand("task") },
  ]
  const inlineButtons = [
    { label: labels.selBold, icon: <EditorIconBold size={14} />, active: isWrapSelectionActive(value, selection.from, selection.to, "**", "**"), run: () => onApplyFormatShortcut("bold") },
    { label: labels.selItalic, icon: <EditorIconItalic size={14} />, active: isWrapSelectionActive(value, selection.from, selection.to, "_", "_"), run: () => onApplyFormatShortcut("italic") },
    { label: labels.selStrikethrough, icon: <EditorIconStrikethrough size={14} />, active: /^~~[\s\S]+~~$/.test(selectedText), run: () => onApplyFormatShortcut("strikethrough") },
    { label: labels.selInlineCode, icon: <EditorIconInlineCode size={14} />, active: /^`[^`]+`$/.test(selectedText), run: () => onApplyFormatShortcut("inlineCode") },
    { label: labels.selHighlight, icon: <EditorIconHighlight size={14} />, active: /^==[\s\S]+==$/.test(selectedText), run: () => onApplySnippet("==", "==", { toggle: true }) },
    {
      label: labels.selLink,
      icon: <EditorIconLink size={14} />,
      active: Boolean(parseMarkdownLinkSelection(selectedText)) || isLinkPopoverOpen,
      expanded: isLinkPopoverOpen,
      run: onToggleLinkPopover,
    },
  ]
  const hasInlineColorActive = /^\{\{color:([^|{}]+)\|/.test(selectedText)

  return (
    <>
      {canShowBubble && bubblePosition ? (
        <SelectionBubbleToolbar ref={bubbleRef} role="toolbar" aria-label={labels.selectionToolbar} data-testid="markdown-selection-bubble" $top={bubblePosition.top} $left={bubblePosition.left}>
          {bubbleButtons.map((item) => (
            <BubbleActionButton key={item.label} type="button" aria-label={item.label} onMouseDown={(event) => event.preventDefault()} onClick={item.run}>{item.icon}</BubbleActionButton>
          ))}
          <BubbleDivider aria-hidden="true" />
          {inlineButtons.map((item) => (
            <BubbleActionButton
              key={item.label}
              type="button"
              aria-label={item.label}
              aria-pressed={item.active}
              aria-expanded={"expanded" in item ? item.expanded : undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={item.run}
            >
              {item.icon}
            </BubbleActionButton>
          ))}
          <BubbleDivider aria-hidden="true" />
          <BubbleActionButton
            type="button"
            aria-label={labels.selTextColor}
            title={labels.selTextColor}
            aria-pressed={hasInlineColorActive}
            aria-expanded={isColorPopoverOpen}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onToggleColorPopover}
          >
            <BubbleColorTriggerGlyph>A</BubbleColorTriggerGlyph>
          </BubbleActionButton>
        </SelectionBubbleToolbar>
      ) : null}
      {canShowBubble && bubblePosition && isColorPopoverOpen ? (
        <BubbleColorSwatchPopover
          ref={colorPopoverRef}
          role="menu"
          aria-label={labels.selTextColorPalette}
          $top={bubblePosition.top + 36}
          $left={bubblePosition.left}
        >
          {EDITOR_COLOR_SWATCH_SPECS.map((swatch) => (
            <BubbleActionButton
              key={swatch.token}
              type="button"
              role="menuitem"
              aria-label={getColorSwatchLabel(language, swatch.token, swatch.label, true)}
              title={getColorSwatchLabel(language, swatch.token, swatch.label)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                onApplyColorSwatch(swatch.token)
                onClosePopover()
              }}
            >
              <ColorSwatchDot $color={swatch.hex} />
            </BubbleActionButton>
          ))}
        </BubbleColorSwatchPopover>
      ) : null}
      {(canShowBubble && bubblePosition && isLinkPopoverOpen) || (activeCursorLink && linkAnchorPosition) ? (
        <MarkdownEditorBubbleLinkPopover
          isOpen={true}
          top={isLinkPopoverOpen && bubblePosition ? bubblePosition.top : (linkAnchorPosition?.top ?? 0)}
          left={isLinkPopoverOpen && bubblePosition ? bubblePosition.left : (linkAnchorPosition?.left ?? 0)}
          value={value}
          selection={activeCursorLink && !canShowBubble ? { from: activeCursorLink.from, to: activeCursorLink.to } : selection}
          autoFocus={isLinkPopoverOpen}
          onApplyPlan={(plan) => {
            suppressedLinkSelectionRef.current = { from: plan.selectionStart, to: plan.selectionEnd }
            onDismissLinkPopover()
            onTriggerSlashCommand(plan)
          }}
          onClose={() => {
            onClosePopover()
            if (activeCursorLink) onDismissLinkPopover()
          }}
        />
      ) : null}
    </>
  )
}
