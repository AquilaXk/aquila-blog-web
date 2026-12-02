import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { ThemeProvider } from "@emotion/react"
import { expect, test } from "@playwright/test"
import { canRestoreFocus, getFocusableElements } from "../../src/design-system/useModalFocusTrap"
import { LanguageProvider } from "../../src/libs/language"
import {
  INITIAL_LOGIN_FLOW,
  resolveLoginSubmitLabelKey,
  type LoginFlowState,
} from "../../src/routes/Admin/AdminLoginModel"
import { renderAdminProfileLinksSection } from "../../src/routes/Admin/AdminProfileWorkspaceLinksSection"
import { renderMagicBentoStage } from "../../src/routes/Company/CompanyBentoVisuals"
import { resolveFloatingShareFeedbackLabel } from "../../src/routes/Detail/PostDetail/PostDetailDesktopRails"
import { createTheme } from "../../src/styles/theme"
import { materializePlaywrightJsx } from "./helpers/materializePlaywrightJsx"

const lightTheme = createTheme({ scheme: "light" })

const renderWithTheme = (node: unknown): string =>
  renderToStaticMarkup(
    createElement(ThemeProvider, {
      theme: lightTheme,
      children: materializePlaywrightJsx(
        createElement(LanguageProvider, {
          initialLanguage: "ko",
          children: node as React.ReactElement,
        })
      ) as React.ReactElement,
    })
  )

type FakeFocusNode = {
  isConnected: boolean
  tabIndex: number
  offsetParent: object | null
  parentElement: FakeFocusNode | null
  attrs: Map<string, string>
  matches: (selector: string) => boolean
  getAttribute: (name: string) => string | null
  hasAttribute: (name: string) => boolean
  getClientRects: () => Array<unknown>
  closest?: (selector: string) => FakeFocusNode | null
}

const createFakeFocusNode = (options?: {
  isConnected?: boolean
  disabled?: boolean
  ariaDisabled?: boolean
  ariaHidden?: boolean
  inert?: boolean
  tabIndex?: number
  visible?: boolean
  parentElement?: FakeFocusNode | null
  withClosest?: boolean
}): FakeFocusNode => {
  const attrs = new Map<string, string>()
  if (options?.disabled) attrs.set("disabled", "")
  if (options?.ariaDisabled) attrs.set("aria-disabled", "true")
  if (options?.ariaHidden) attrs.set("aria-hidden", "true")
  if (options?.inert) attrs.set("inert", "")

  const node: FakeFocusNode = {
    isConnected: options?.isConnected ?? true,
    tabIndex: options?.tabIndex ?? 0,
    offsetParent: options?.visible === false ? null : {},
    parentElement: options?.parentElement ?? null,
    attrs,
    matches: (selector: string) => {
      if (selector === ":disabled") return attrs.has("disabled")
      return true
    },
    getAttribute: (name: string) => attrs.get(name) ?? null,
    hasAttribute: (name: string) => attrs.has(name),
    getClientRects: () => (options?.visible === false ? [] : [{}]),
  }

  if (options?.withClosest !== false) {
    node.closest = (selector: string) => {
      for (let current: FakeFocusNode | null = node; current; current = current.parentElement) {
        if (
          selector.includes("aria-hidden") &&
          current.getAttribute("aria-hidden") === "true"
        ) {
          return current
        }
        if (selector.includes("[inert]") && current.hasAttribute("inert")) {
          return current
        }
      }
      return null
    }
  }

  return node
}

test.describe("Domain invariants audit regressions", () => {
  test("resolveLoginSubmitLabelKey covers every LoginFlowState variant exhaustively", () => {
    expect(resolveLoginSubmitLabelKey(INITIAL_LOGIN_FLOW, false)).toBe("loginSubmitRequest")
    expect(resolveLoginSubmitLabelKey({ kind: "request", phase: "requesting" }, true)).toBe(
      "loginSubmitRequest"
    )
    expect(resolveLoginSubmitLabelKey({ kind: "verify-resending" }, true)).toBe("loginSubmitVerify")

    const verifyBase = { kind: "verify", challengeId: "ch-1", expiresAt: Date.now() + 60_000 } as const
    const cases: Array<[LoginFlowState, boolean, string]> = [
      [{ ...verifyBase, phase: "verifying" }, false, "loginVerifying"],
      [{ ...verifyBase, phase: "navigating" }, true, "loginNavigating"],
      [{ ...verifyBase, phase: "idle" }, false, "loginSubmitVerify"],
      [{ ...verifyBase, phase: "idle" }, true, "loginSubmitExpired"],
    ]
    for (const [state, expired, expected] of cases) {
      expect(resolveLoginSubmitLabelKey(state, expired)).toBe(expected)
    }
  })

  test("resolveFloatingShareFeedbackLabel handles all ShareFeedback states in ko and en", () => {
    expect(resolveFloatingShareFeedbackLabel("failed", false)).toBe("공유 실패")
    expect(resolveFloatingShareFeedbackLabel("failed", true)).toBe("Failed to share")
    expect(resolveFloatingShareFeedbackLabel("shared", false)).toBe("공유 완료")
    expect(resolveFloatingShareFeedbackLabel("shared", true)).toBe("Shared")
    expect(resolveFloatingShareFeedbackLabel("copied", false)).toBe("복사 완료")
    expect(resolveFloatingShareFeedbackLabel("copied", true)).toBe("Link copied")
  })

  test("useModalFocusTrap excludes [inert] and [aria-hidden=true] descendants with or without closest()", () => {
    const inertAncestor = createFakeFocusNode({ inert: true })
    const hiddenAncestor = createFakeFocusNode({ ariaHidden: true })

    const activeBtn = createFakeFocusNode()
    const inInertDom = createFakeFocusNode({ parentElement: inertAncestor })
    const inHiddenDom = createFakeFocusNode({ parentElement: hiddenAncestor })
    const inInertStubNoClosest = createFakeFocusNode({
      parentElement: inertAncestor,
      withClosest: false,
    })
    const inHiddenStubNoClosest = createFakeFocusNode({
      parentElement: hiddenAncestor,
      withClosest: false,
    })
    const disabledBtn = createFakeFocusNode({ disabled: true })
    const disconnectedBtn = createFakeFocusNode({ isConnected: false })
    const negativeTabIndexBtn = createFakeFocusNode({ tabIndex: -1 })

    expect(canRestoreFocus(activeBtn as unknown as HTMLElement)).toBe(true)
    expect(canRestoreFocus(inInertDom as unknown as HTMLElement)).toBe(false)
    expect(canRestoreFocus(inHiddenDom as unknown as HTMLElement)).toBe(false)
    expect(canRestoreFocus(inInertStubNoClosest as unknown as HTMLElement)).toBe(false)
    expect(canRestoreFocus(inHiddenStubNoClosest as unknown as HTMLElement)).toBe(false)
    expect(canRestoreFocus(disabledBtn as unknown as HTMLElement)).toBe(false)
    expect(canRestoreFocus(disconnectedBtn as unknown as HTMLElement)).toBe(false)

    const fakeContainer = {
      querySelectorAll: () => [
        activeBtn,
        inInertDom,
        inHiddenDom,
        inInertStubNoClosest,
        inHiddenStubNoClosest,
        disabledBtn,
        negativeTabIndexBtn,
      ],
    } as unknown as HTMLElement

    const focusables = getFocusableElements(fakeContainer)
    expect(focusables).toEqual([activeBtn as unknown as HTMLElement])
    expect(getFocusableElements(null)).toEqual([])
  })

  test("AdminProfileWorkspaceLinksSection exposes IconPickerButton listbox popup and visible value name", () => {
    const html = renderWithTheme(
      renderAdminProfileLinksSection({
        appendLinkItem: () => {},
        draft: {
          identity: { name: "Test", role: "Dev", bio: "", email: "", location: "" },
          serviceLinks: [{ icon: "github", label: "GitHub", href: "https://github.com/test" }],
          contactLinks: [],
          aboutSections: [],
          aboutProjects: [],
          avatarImageUrl: "",
        },
        linkDragState: { kind: "idle" },
        linkTab: "service",
        moveLinkItem: () => {},
        openIconPicker: null,
        removeLinkItem: () => {},
        reorderLinkItems: () => {},
        setLinkDragState: () => {},
        setLinkTab: () => {},
        setOpenIconPicker: () => {},
        updateLinkItem: () => {},
      } as unknown as Parameters<typeof renderAdminProfileLinksSection>[0])
    )

    expect(html).toContain('aria-haspopup="listbox"')
    expect(html).toContain(
      'aria-labelledby="profile-link-icon-label-service-0 profile-link-icon-value-service-0"'
    )
    expect(html).toContain('id="profile-link-icon-value-service-0"')
  })

  test("CompanyBentoVisuals decorative connector SVGs set aria-hidden and focusable=false", () => {
    const html = renderWithTheme(renderMagicBentoStage("sandbox-convert"))
    const svgMatches = html.match(/<svg\b[^>]*class="beamConnectorSvg"[^>]*>/g) ?? []
    expect(svgMatches.length).toBe(2)
    for (const tag of svgMatches) {
      expect(tag).toContain('aria-hidden="true"')
      expect(tag).toContain('focusable="false"')
    }
  })
})
