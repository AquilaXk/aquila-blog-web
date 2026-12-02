/**
 * 참조 구현:
 * - TryGhost/Ghost apps/admin/src/editor/{post-settings-sidebar.tsx,editor-screen.tsx} (MIT License, Copyright (c) Ghost Foundation)
 */
import { EditorIconClose } from "src/components/markdown-editor/MarkdownEditorIcons"
import { useLanguage, type SiteLanguage } from "src/libs/language"
import { EditorMobileSheetContainer } from "./EditorMobileSheetContainer"
import { adminT } from "./adminI18n"
import {
  EditorOutline,
  EditorOutlineItem,
  EditorPanelHeader,
  EditorStudioLoadingState,
  EditorStudioRoot,
  EditorStudioStatusBar,
  PublishNotice,
  SecondaryButton,
} from "./EditorStudioDedicatedEditorSurfaceParts"
import {
  EditorFloatingMiniToc,
  EditorFloatingMiniTocTick,
  EditorOutlineSummaryBar,
  EditorOutlineTree,
} from "./EditorStudioEditorialStyles"
import {
  buildEditorOutlineItems,
  isMobileEditorViewport,
} from "./editorStudioDedicatedSurfaceModel"
import type { WritingFocus } from "./editorStudioWritingFocus"

export type NoticeTone = "idle" | "loading" | "success" | "error"

export const activateEditorOutlineItem = (
  range: { start: number; end: number } | null,
  setIsOutlineOpen: (next: boolean) => void,
  setLastActivatedOutlineOffset: (offset: number | null) => void,
  onOutlineBodyHeadingActivate: (selection: { from: number; to: number }) => void,
  focusTitle: () => void
) => {
  if (isMobileEditorViewport()) setIsOutlineOpen(false)
  if (range) {
    setLastActivatedOutlineOffset(range.start)
    onOutlineBodyHeadingActivate({ from: range.start, to: range.end })
    return
  }
  setLastActivatedOutlineOffset(null)
  focusTitle()
}

export const EditorStudioDedicatedEditorLoadingState = () => {
  const { language } = useLanguage()
  return (
    <EditorStudioRoot>
      <EditorStudioLoadingState>
        <strong>{adminT("editorLoadingHeading", language)}</strong>
        <span>{adminT("editorLoadingSub", language)}</span>
      </EditorStudioLoadingState>
    </EditorStudioRoot>
  )
}

export const renderFloatingMiniTocSpine = ({
  language = "ko",
  isOutlineOpen,
  outlineItems,
  activeOutlineIndex,
  writingFocus,
  onOpenOutline,
}: {
  language?: SiteLanguage
  isOutlineOpen: boolean
  outlineItems: ReturnType<typeof buildEditorOutlineItems>
  activeOutlineIndex: number
  writingFocus: WritingFocus
  onOpenOutline: () => void
}) => {
  if (isOutlineOpen || outlineItems.length === 0) return null
  const visibleItems = outlineItems.slice(0, 12)
  const headingSummary =
    language === "en"
      ? `${adminT("editorOutlineOpen", language)} (${outlineItems.length} ${adminT("editorOutlineHeadingUnit", language)})`
      : `${adminT("editorOutlineOpen", language)} (헤딩 ${outlineItems.length}개)`
  return (
    <EditorFloatingMiniToc
      type="button"
      data-testid="editor-floating-mini-toc"
      data-writing-focus={writingFocus}
      aria-label={adminT("editorOutlineOpen", language)}
      title={headingSummary}
      onClick={onOpenOutline}
    >
      {visibleItems.map((item, index) => (
        <EditorFloatingMiniTocTick
          key={item.id}
          $level={item.level}
          $active={index === activeOutlineIndex}
          aria-hidden="true"
        />
      ))}
    </EditorFloatingMiniToc>
  )
}

export const renderEditorOutlinePanel = ({
  language = "ko",
  isOutlineOpen,
  outlineItems,
  activeOutlineIndex,
  readingMinutes,
  setIsOutlineOpen,
  setLastActivatedOutlineOffset,
  onOutlineBodyHeadingActivate,
  focusTitle,
}: {
  language?: SiteLanguage
  isOutlineOpen: boolean
  outlineItems: ReturnType<typeof buildEditorOutlineItems>
  activeOutlineIndex: number
  readingMinutes?: number
  setIsOutlineOpen: (next: boolean) => void
  setLastActivatedOutlineOffset: (offset: number | null) => void
  onOutlineBodyHeadingActivate: (selection: { from: number; to: number }) => void
  focusTitle: () => void
}) => {
  if (!isOutlineOpen) return null
  const headingLabel =
    language === "en"
      ? `${outlineItems.length} ${adminT("editorOutlineHeadingUnit", language)}`
      : `헤딩 ${outlineItems.length}개`
  const readingLabel =
    readingMinutes !== undefined
      ? language === "en"
        ? `~${readingMinutes} min read`
        : `약 ${readingMinutes}분 읽기`
      : null
  return (
    <EditorMobileSheetContainer
      open={isOutlineOpen}
      onClose={() => setIsOutlineOpen(false)}
      closeLabel={adminT("editorOutlineClose", language)}
    >
      {({ panelRef, panelProps }) => (
        <EditorOutline ref={panelRef} aria-label={adminT("editorOutlineTitle", language)} {...panelProps}>
          <EditorPanelHeader>
            <h3>{adminT("editorOutlineTitle", language)}</h3>
            <button type="button" aria-label={adminT("editorOutlineClose", language)} onClick={() => setIsOutlineOpen(false)}>
              <EditorIconClose size={14} />
            </button>
          </EditorPanelHeader>
          <EditorOutlineSummaryBar data-testid="editor-outline-summary">
            <span>{headingLabel}</span>
            {readingLabel ? <span>{readingLabel}</span> : null}
          </EditorOutlineSummaryBar>
          {outlineItems.length > 0 ? (
            <EditorOutlineTree>
              {outlineItems.map((item, index) => {
                const isBodyDuplicateH1 = item.range !== null && item.level === 1
                const dupHint = isBodyDuplicateH1
                  ? language === "en"
                    ? "Body H1 duplicates post title and is excluded from public TOC (H2–H4)."
                    : "본문 H1(#)은 글 제목과 중복되며 공개 목차(H2~H4)에서 제외됩니다."
                  : undefined
                return (
                <EditorOutlineItem
                  key={item.id}
                  type="button"
                  data-level={item.level}
                  data-active={String(index === activeOutlineIndex)}
                  data-duplicate-h1={isBodyDuplicateH1 ? "true" : undefined}
                  title={dupHint}
                  onClick={() =>
                    activateEditorOutlineItem(
                      item.range,
                      setIsOutlineOpen,
                      setLastActivatedOutlineOffset,
                      onOutlineBodyHeadingActivate,
                      focusTitle
                    )
                  }
                >
                  <span aria-hidden="true">{isBodyDuplicateH1 ? "H1!" : `H${item.level}`}</span>
                  <strong>{item.label}</strong>
                </EditorOutlineItem>
                )
              })}
            </EditorOutlineTree>
          ) : (
            <p>{adminT("editorOutlineEmpty", language)}</p>
          )}
        </EditorOutline>
      )}
    </EditorMobileSheetContainer>
  )
}

export const renderPublishNoticeBanner = ({
  language = "ko",
  showPublishNotice,
  publishNoticeTone,
  publishNoticeText,
  onReloadLatestServerPost,
  actionsDisabled,
}: {
  language?: SiteLanguage
  showPublishNotice: boolean
  publishNoticeTone: NoticeTone
  publishNoticeText: string
  onReloadLatestServerPost: (() => void) | null
  actionsDisabled: boolean
}) => {
  if (!showPublishNotice) return null
  return (
    <PublishNotice data-tone={publishNoticeTone}>
      <span>{publishNoticeText}</span>
      {onReloadLatestServerPost ? (
        <SecondaryButton
          type="button"
          disabled={actionsDisabled}
          onClick={onReloadLatestServerPost}
        >
          {adminT("editorReloadLatest", language)}
        </SecondaryButton>
      ) : null}
    </PublishNotice>
  )
}

export const renderEditorFloatingStatusHud = ({
  language,
  sidebarsOpen,
  writingFocus,
  cursorLine,
  cursorColumn,
  selectedCharCount,
  wordCount,
  readingMinutes,
  totalLinkCount,
  linkWarningCount,
}: {
  language: SiteLanguage
  sidebarsOpen: boolean
  writingFocus: WritingFocus
  cursorLine: number
  cursorColumn: number
  selectedCharCount: number
  wordCount: number
  readingMinutes: number
  totalLinkCount: number
  linkWarningCount: number
}) => {
  const isEn = language === "en"
  const lineColLabel = adminT("editorStatusLineCol", language)
    .replace("{line}", String(cursorLine))
    .replace("{col}", String(cursorColumn))
  return (
    <EditorStudioStatusBar
      $sidebarsOpen={sidebarsOpen}
      data-testid="editor-status-hud"
      data-writing-focus={writingFocus}
      aria-label={adminT("editorSaveStatusAria", language)}
    >
      <span>{lineColLabel}</span>
      {selectedCharCount > 0 ? (
        <span>{isEn ? `${selectedCharCount} sel` : `선택 ${selectedCharCount}자`}</span>
      ) : null}
      <span>
        {wordCount} {adminT("editorWordUnit", language)}
      </span>
      <span>{isEn ? `~${readingMinutes} min` : `약 ${readingMinutes}분`}</span>
      {linkWarningCount > 0 ? (
        <span>
          {isEn
            ? `Links ${totalLinkCount} (${linkWarningCount} warn)`
            : `링크 ${totalLinkCount} (주의 ${linkWarningCount})`}
        </span>
      ) : null}
    </EditorStudioStatusBar>
  )
}
