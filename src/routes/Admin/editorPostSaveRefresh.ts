import type { SiteLanguage } from "src/libs/language"
import { toCanonicalPostPath } from "src/libs/utils/postPath"

type RefreshNotice = { tone: "success" | "error"; text: string }
// 임의·조정 가능 값: 글 저장 직후 공개 화면 재검증 요청 취소 타임아웃(실측 근거 없음)
const POST_SAVE_REFRESH_TIMEOUT_MS = 8_000

export const revalidateSavedPost = async (
  postId: string | number,
  ...slugCandidates: Array<string | null | undefined>
): Promise<void> => {
  const normalizedId = String(postId).trim()
  const pathSet = new Set<string>(["/"])
  if (normalizedId) {
    pathSet.add(toCanonicalPostPath(normalizedId))
  }
  for (const rawSlug of slugCandidates) {
    const trimmedSlug = typeof rawSlug === "string" ? rawSlug.trim() : ""
    if (trimmedSlug) {
      pathSet.add(toCanonicalPostPath(normalizedId, trimmedSlug))
    }
  }
  const response = await fetch("/api/revalidate", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paths: Array.from(pathSet) }),
    // 저장 이후의 조회 갱신 때문에 편집 화면이 무기한 잠기지 않도록 요청을 취소한다.
    signal: AbortSignal.timeout(POST_SAVE_REFRESH_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error("공개 화면 갱신 요청에 실패했습니다.")
}

// 서버 저장이 확정된 뒤의 조회 갱신 실패를 저장 실패로 되돌리지 않는다.
export const resolvePostSaveRefresh = async (
  refresh: () => Promise<void>,
  successText: string,
  language: SiteLanguage = "ko"
): Promise<RefreshNotice> => {
  try {
    await refresh()
    return { tone: "success", text: successText }
  } catch {
    return {
      tone: "error",
      text:
        language === "en"
          ? "Saved, but failed to refresh the public view. No need to save again."
          : "저장은 완료됐지만 공개 화면 갱신에 실패했습니다. 다시 저장할 필요는 없습니다.",
    }
  }
}
