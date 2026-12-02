// 참조 구현: TryGhost/Ghost apps/admin/src/auth/signin-verify.tsx (MIT)
import { isValidAuthEmail, normalizeAuthEmail } from "src/libs/validation/auth"

export const ADMIN_SAVED_EMAIL_STORAGE_KEY = "auth.admin.savedEmail.v1"

export const LOGIN_PREF_SAVE_EMAIL = 1
export const LOGIN_PREF_KEEP_SIGNED_IN = 1 << 1

export type LoginFlowState =
  | { kind: "request"; phase: "idle" | "requesting" }
  | { kind: "verify-resending" }
  | {
      kind: "verify"
      challengeId: string
      expiresAt: number
      phase: "idle" | "verifying" | "navigating"
    }

export const INITIAL_LOGIN_FLOW: LoginFlowState = { kind: "request", phase: "idle" }

// 임의·조정 가능 값: 관리자 인증 코드 재전송 쿨다운(60초)으로 실측 근거 없이 메일 남용 방지 균형으로 정했다.
export const ADMIN_LOGIN_RESEND_COOLDOWN_SECONDS = 60

export type LoginSubmitLabelKey =
  | "loginVerifying"
  | "loginNavigating"
  | "loginSubmitRequest"
  | "loginSubmitExpired"
  | "loginSubmitVerify"

export const resolveLoginSubmitLabelKey = (
  flowState: LoginFlowState,
  isChallengeExpired: boolean
): LoginSubmitLabelKey => {
  switch (flowState.kind) {
    case "request":
      return "loginSubmitRequest"
    case "verify-resending":
      return "loginSubmitVerify"
    case "verify": {
      const verifyPhase = flowState.phase
      switch (verifyPhase) {
        case "verifying":
          return "loginVerifying"
        case "navigating":
          return "loginNavigating"
        case "idle":
          return isChallengeExpired ? "loginSubmitExpired" : "loginSubmitVerify"
        default: {
          const _exhaustivePhase: never = verifyPhase
          return _exhaustivePhase
        }
      }
    }
    default: {
      const _exhaustive: never = flowState
      return _exhaustive
    }
  }
}

export const normalizeCodeInput = (raw: string): string => {
  let result = ""
  for (let i = 0; i < raw.length && result.length < 8; i++) {
    const charCode = raw.charCodeAt(i)
    if (charCode >= 48 && charCode <= 57) {
      result += raw[i]
    }
  }
  return result
}

export const formatRemainingTime = (seconds: number | null): string => {
  if (seconds === null) return "--:--"
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return `${minutes.toString().padStart(2, "0")}:${remainder
    .toString()
    .padStart(2, "0")}`
}

export const readSavedAdminEmail = (): string | null => {
  try {
    const savedEmail = window.localStorage.getItem(ADMIN_SAVED_EMAIL_STORAGE_KEY)
    return savedEmail ? normalizeAuthEmail(savedEmail) : null
  } catch {
    return null
  }
}

export const persistSavedAdminEmail = (
  value: string,
  shouldSave: boolean
): void => {
  try {
    const normalizedEmail = normalizeAuthEmail(value)
    if (shouldSave && normalizedEmail && isValidAuthEmail(normalizedEmail)) {
      window.localStorage.setItem(
        ADMIN_SAVED_EMAIL_STORAGE_KEY,
        normalizedEmail
      )
      return
    }
    window.localStorage.removeItem(ADMIN_SAVED_EMAIL_STORAGE_KEY)
  } catch {}
}
