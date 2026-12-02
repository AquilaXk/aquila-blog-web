import { expect, type Page, type Route } from "@playwright/test"
export const ADMIN_MEMBER = {
  id: 1,
  username: "qa-admin",
  nickname: "QA Admin",
  isAdmin: true,
  blogTitle: "AquilaLog",
}

export type CloudFileFixture = {
  id: number
  ownerMemberId: number
  originalFilename: string
  contentType: string
  byteSize: number
  mediaKind: "DOCUMENT" | "PHOTO" | "VIDEO"
  folderPath: string
  createdAt: string
  modifiedAt: string
}

export const CLOUD_FILES: CloudFileFixture[] = [
  {
    id: 101,
    ownerMemberId: 1,
    originalFilename: "운영 점검 리포트.pdf",
    contentType: "application/pdf",
    byteSize: 245_760,
    mediaKind: "DOCUMENT",
    folderPath: "/ops",
    createdAt: "2026-06-12T09:00:00Z",
    modifiedAt: "2026-06-12T09:00:00Z",
  },
  {
    id: 102,
    ownerMemberId: 1,
    originalFilename: "home-server-rack.png",
    contentType: "image/png",
    byteSize: 142_336,
    mediaKind: "PHOTO",
    folderPath: "/photos",
    createdAt: "2026-06-12T10:00:00Z",
    modifiedAt: "2026-06-12T10:00:00Z",
  },
  {
    id: 103,
    ownerMemberId: 1,
    originalFilename: "deploy-walkthrough.mp4",
    contentType: "video/mp4",
    byteSize: 8_388_608,
    mediaKind: "VIDEO",
    folderPath: "/video",
    createdAt: "2026-06-12T11:00:00Z",
    modifiedAt: "2026-06-12T11:00:00Z",
  },
  {
    id: 104,
    ownerMemberId: 1,
    originalFilename: "[첨부1] NCS기반 채용 직무설명자료_2026년 제3회 식약처 공무원(일반직) 경력경쟁채용시험 공고문_게시.pdf",
    contentType: "application/pdf",
    byteSize: 1_004_544,
    mediaKind: "DOCUMENT",
    folderPath: "/",
    createdAt: "2026-06-13T02:20:00Z",
    modifiedAt: "2026-06-13T02:20:00Z",
  },
]

export const pixelPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/w8AAgMBAp6pW2kAAAAASUVORK5CYII=",
  "base64"
)

export const buildMinimalTwoPagePdf = () => {
  const objects = [
    "1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj",
    "2 0 obj<</Type/Pages/Count 2/Kids[3 0 R 6 0 R]>>endobj",
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 220 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj",
    "4 0 obj<</Length 48>>stream\nBT /F1 18 Tf 24 68 Td (Aquila PDF Preview) Tj ET\nendstream endobj",
    "5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj",
    "6 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 220 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj",
  ]
  let body = "%PDF-1.4\n"
  const offsets: number[] = []
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, "utf8"))
    body += `${obj}\n`
  }
  const xrefOffset = Buffer.byteLength(body, "utf8")
  const xrefLines = [
    "xref",
    `0 ${objects.length + 1}`,
    "0000000000 65535 f ",
    ...offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n `),
    `trailer<</Root 1 0 R/Size ${objects.length + 1}>>`,
    "startxref",
    String(xrefOffset),
    "%%EOF",
  ]
  return Buffer.from(`${body}${xrefLines.join("\n")}`, "utf8")
}

export const minimalPdf = buildMinimalTwoPagePdf()

export const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const fulfillJson = async (route: Route, body: unknown, status = 200) => {
  await route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body),
  })
}

export const getUploadName = (route: Route) => {
  const body = route.request().postDataBuffer()
  const bodyText = body?.toString("utf8") ?? ""
  return bodyText.match(/filename="([^"]+)"/)?.[1] ?? "uploaded.pdf"
}

export const getUploadTextField = (route: Route, fieldName: string) => {
  const body = route.request().postDataBuffer()
  const bodyText = body?.toString("utf8") ?? ""
  const match = bodyText.match(new RegExp(`name="${fieldName}"\\r?\\n\\r?\\n([^\\r\\n]*)`))
  return match?.[1] ?? ""
}

export const getUploadFileMetadata = (name: string) => {
  const lowerName = name.toLowerCase()
  if (lowerName.endsWith(".svg")) {
    return { contentType: "image/svg+xml", mediaKind: "PHOTO" as const }
  }
  if (lowerName.endsWith(".png") || lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
    return { contentType: "image/png", mediaKind: "PHOTO" as const }
  }
  if (lowerName.endsWith(".mp4") || lowerName.endsWith(".mov")) {
    return { contentType: "video/mp4", mediaKind: "VIDEO" as const }
  }
  return { contentType: "application/pdf", mediaKind: "DOCUMENT" as const }
}

export const normalizeFolderPathParam = (value: string) => value.trim().replace(/^\/+|\/+$/g, "")

export const expectPdfPreviewFitsDetailPanel = async (page: Page, previewName: string | RegExp) => {
  await expect
    .poll(async () => {
      const detailPanelBox = await page.getByLabel("클라우드 상세정보").boundingBox()
      const pdfCanvasBox = await page.getByLabel(previewName).boundingBox()
      if (!detailPanelBox || !pdfCanvasBox) return false
      return pdfCanvasBox.width <= detailPanelBox.width
    })
    .toBe(true)
}

export const setupAdminCloudMocks = async (
  page: Page,
  options: {
    contentDelayMs?: number
    failDeleteIds?: string[]
    failList?: boolean
    failUploadStatusByName?: Record<string, number>
    failUploadOnceNames?: string[]
    failUploadNames?: string[]
    failVideoPartOnceNumber?: number
    failVideoPartFailureCounts?: Record<number, number>
    failVideoSessionGetOnceStatus?: number
    externalPlaybackTokenDelayMs?: number
    externalPlaybackTokensListDelayMsByFileId?: Record<string, number>
    initialFiles?: CloudFileFixture[]
    initialPlaybackTokensByFileId?: Record<
      string,
      Array<{ id: number; fileId: number; purpose: "EXTERNAL_PLAYBACK"; createdAt: string; expiresAt: string }>
    >
    initialShareTokensByFileId?: Record<
      string,
      Array<{ id: number; fileId: number; purpose: "SHARE_LINK"; createdAt: string; expiresAt: string }>
    >
    invalidPdfIds?: string[]
    listDelayMs?: number
    lookupOnlyFiles?: CloudFileFixture[]
    normalizeVideoSessionFilename?: boolean
    shareIssueDelayMsByFileId?: Record<string, number>
    shareLinksDelayMsByFileId?: Record<string, number>
    svgBodiesById?: Record<string, string>
    uploadResponseFilenames?: Record<string, string>
    videoCompletedFileId?: number
    videoSessionStatus?: "IN_PROGRESS" | "COMPLETED" | "CANCELLED" | "EXPIRED"
  } = {}
) => {
  const requestedKinds: string[] = []
  const requestedFolderPaths: string[] = []
  const uploadedNames: string[] = []
  const uploadedFolderPaths: string[] = []
  const uploadedClientFilenames: string[] = []
  const videoSessionCreates: string[] = []
  const videoSessionGets: string[] = []
  const videoPartNumbers: number[] = []
  const videoCompletes: string[] = []
  const videoCancels: string[] = []
  const deletedIds: string[] = []
  const requestedContentIds: string[] = []
  const requestedThumbnailIds: string[] = []
  const externalPlaybackTokenRequests: string[] = []
  const shareLinkRequests: Array<{ fileId: string; ttlSeconds: number }> = []
  const revokedShareLinkIds: number[] = []
  const bulkDeletedBatches: number[][] = []
  const shareTokensByFileId = new Map<
    string,
    Array<{ id: number; fileId: number; purpose: "SHARE_LINK"; createdAt: string; expiresAt: string }>
  >(Object.entries(options.initialShareTokensByFileId ?? {}).map(([k, v]) => [k, v.map((item) => ({ ...item }))]))
  const playbackTokensByFileId = new Map<
    string,
    Array<{ id: number; fileId: number; purpose: "EXTERNAL_PLAYBACK"; createdAt: string; expiresAt: string }>
  >(Object.entries(options.initialPlaybackTokensByFileId ?? {}).map(([k, v]) => [k, v.map((item) => ({ ...item }))]))
  const uploadedFiles: CloudFileFixture[] = []
  const failedDeleteIds = new Set(options.failDeleteIds ?? [])
  const failedUploadNames = new Set(options.failUploadNames ?? [])
  const failUploadOnceNames = new Set(options.failUploadOnceNames ?? [])
  const invalidPdfIds = new Set(options.invalidPdfIds ?? [])
  const failedVideoPartOnceNumbers = new Set<number>()
  const remainingVideoPartFailures = new Map<number, number>(
    Object.entries(options.failVideoPartFailureCounts ?? {}).map(([k, v]) => [Number(k), v])
  )
  let didFailVideoSessionGet = false
  let nextTokenId = 9001
  const initialFiles = (options.initialFiles ?? CLOUD_FILES).map((item) => ({ ...item }))
  const lookupOnlyFiles = (options.lookupOnlyFiles ?? []).map((item) => ({ ...item }))
  let videoSessionFilename = "대용량 교육 영상.mp4"
  let videoSessionByteSize = 101 * 1024 * 1024
  let nextUploadId = 204

  await page.route("**/_next/image**", async (route) => {
    await route.fulfill({ status: 200, contentType: "image/png", body: pixelPng })
  })

  await page.route("**/member/api/v1/auth/me", (route) => fulfillJson(route, ADMIN_MEMBER))

  await page.route("**/system/api/v1/adm/cloud/files/video-upload-sessions**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const sessionMatch = url.pathname.match(/\/video-upload-sessions\/(\d+)/)
    const sessionId = sessionMatch?.[1] ?? "301"
    const sessionBody = {
      id: Number(sessionId),
      ownerMemberId: 1,
      originalFilename: videoSessionFilename,
      contentType: "video/mp4",
      byteSize: videoSessionByteSize,
      folderPath: "/",
      partSizeBytes: 67_108_864,
      totalParts: 2,
      uploadedParts: videoPartNumbers,
      status: options.videoSessionStatus ?? "IN_PROGRESS",
      expiresAt: "2026-06-13T12:00:00Z",
      completedFileId: options.videoCompletedFileId ?? null,
    }

    if (request.method() === "POST" && url.pathname.endsWith("/video-upload-sessions")) {
      const payload = JSON.parse(request.postData() || "{}") as { originalFilename?: string; byteSize?: number }
      videoSessionCreates.push(payload.originalFilename || "")
      videoSessionFilename = payload.originalFilename || videoSessionFilename
      if (options.normalizeVideoSessionFilename) {
        videoSessionFilename = videoSessionFilename.normalize("NFC")
      }
      videoSessionByteSize = payload.byteSize || videoSessionByteSize
      await fulfillJson(
        route,
        {
          resultCode: "201-1",
          msg: "created",
          data: { ...sessionBody, originalFilename: videoSessionFilename, byteSize: videoSessionByteSize },
        },
        201
      )
      return
    }

    if (request.method() === "GET" && sessionMatch) {
      videoSessionGets.push(sessionId)
      if (options.failVideoSessionGetOnceStatus && !didFailVideoSessionGet) {
        didFailVideoSessionGet = true
        await fulfillJson(
          route,
          { resultCode: `${options.failVideoSessionGetOnceStatus}-1`, msg: "temporary session lookup failure" },
          options.failVideoSessionGetOnceStatus
        )
        return
      }
      await fulfillJson(route, {
        ...sessionBody,
        originalFilename: videoSessionFilename,
        byteSize: videoSessionByteSize,
        uploadedParts: [...videoPartNumbers],
      })
      return
    }

    if (request.method() === "PUT" && url.pathname.includes("/parts/")) {
      const partNumber = Number(url.pathname.match(/\/parts\/(\d+)$/)?.[1] || 0)
      const remainingFailures = remainingVideoPartFailures.get(partNumber) ?? 0
      if (remainingFailures > 0) {
        remainingVideoPartFailures.set(partNumber, remainingFailures - 1)
        await fulfillJson(route, { msg: "transient video part failure" }, 503)
        return
      }
      if (
        options.failVideoPartOnceNumber === partNumber &&
        !failedVideoPartOnceNumbers.has(partNumber)
      ) {
        failedVideoPartOnceNumbers.add(partNumber)
        await fulfillJson(route, { msg: "transient video part failure" }, 503)
        return
      }
      videoPartNumbers.push(partNumber)
      const byteSize = request.postDataBuffer()?.byteLength ?? 0
      await fulfillJson(route, {
        session: { ...sessionBody, uploadedParts: [...videoPartNumbers] },
        part: { partNumber, byteSize },
      })
      return
    }

    if (request.method() === "POST" && url.pathname.endsWith("/complete")) {
      videoCompletes.push(sessionId)
      const uploaded = {
        id: nextUploadId++,
        ownerMemberId: 1,
        originalFilename: videoSessionFilename,
        contentType: "video/mp4",
        byteSize: videoSessionByteSize,
        mediaKind: "VIDEO" as const,
        folderPath: "/",
        createdAt: "2026-06-12T12:00:00Z",
        modifiedAt: "2026-06-12T12:00:00Z",
      }
      uploadedFiles.unshift(uploaded)
      await fulfillJson(route, { resultCode: "200-1", msg: "completed", data: uploaded })
      return
    }

    if (request.method() === "DELETE" && sessionMatch) {
      videoCancels.push(sessionId)
      await fulfillJson(route, { resultCode: "200-1", msg: "cancelled" })
      return
    }

    await route.fallback()
  })

  await page.route("**/system/api/v1/adm/cloud/files/*/external-playback-tokens**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const match = url.pathname.match(/\/files\/(\d+)\/external-playback-tokens(?:\/(\d+))?$/)
    const fileId = match?.[1] ?? ""
    const tokenId = match?.[2] ? Number(match[2]) : null
    const method = request.method()
    const currentTokens = playbackTokensByFileId.get(fileId) ?? []
    if (method === "GET") {
      const tokenListDelay = options.externalPlaybackTokensListDelayMsByFileId?.[fileId]
      if (tokenListDelay) await delay(tokenListDelay)
      await fulfillJson(route, { tokens: currentTokens })
      return
    }
    if (method === "DELETE" && tokenId !== null) {
      playbackTokensByFileId.set(
        fileId,
        currentTokens.filter((item) => item.id !== tokenId)
      )
      await fulfillJson(route, { resultCode: "200-1", msg: "revoked" })
      return
    }
    if (method === "DELETE") {
      const revokedCount = currentTokens.length
      playbackTokensByFileId.set(fileId, [])
      await fulfillJson(route, { resultCode: "200-1", msg: "revoked", data: { revokedCount } })
      return
    }
    await route.fallback()
  })

  await page.route("**/system/api/v1/adm/cloud/files/*/external-playback-token", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const id = url.pathname.match(/\/files\/(\d+)\/external-playback-token$/)?.[1] ?? ""
    if (request.method() !== "POST" || !id) {
      await route.fallback()
      return
    }

    externalPlaybackTokenRequests.push(id)
    if (options.externalPlaybackTokenDelayMs) {
      await delay(options.externalPlaybackTokenDelayMs)
    }
    const tokenId = nextTokenId++
    const current = playbackTokensByFileId.get(id) ?? []
    current.unshift({
      id: tokenId,
      fileId: Number(id),
      purpose: "EXTERNAL_PLAYBACK",
      createdAt: "2026-06-26T06:00:00Z",
      expiresAt: "2026-06-26T12:05:00Z",
    })
    playbackTokensByFileId.set(id, current)
    await fulfillJson(
      route,
      {
        resultCode: "201-1",
        msg: "외부 재생 링크가 발급되었습니다.",
        data: {
          fileId: Number(id),
          token: `external-token-${id}`,
          expiresAt: "2026-06-26T12:05:00Z",
          contentPath: `/system/api/v1/adm/cloud/files/${id}/external-content?token=external-token-${id}`,
        },
      },
      201
    )
  })

  await page.route("**/system/api/v1/adm/cloud/files/**", async (route) => {
    const request = route.request()
    const method = request.method()
    const url = new URL(request.url())
    const id = url.pathname.match(/\/files\/(\d+)$/)?.[1] ?? ""
    if (url.pathname.includes("/video-upload-sessions")) {
      await route.fallback()
      return
    }
    if (
      url.pathname.includes("/external-playback-token") ||
      url.pathname.includes("/share-links") ||
      url.pathname.endsWith("/thumbnail")
    ) {
      await route.fallback()
      return
    }

    if (method === "GET" && id) {
      const file = [...uploadedFiles, ...lookupOnlyFiles, ...initialFiles].find((item) => String(item.id) === id)
      if (!file) {
        await fulfillJson(route, { resultCode: "404-1", msg: "클라우드 파일을 찾을 수 없습니다." }, 404)
        return
      }
      await fulfillJson(route, file)
      return
    }

    if (method === "PATCH" && id) {
      const target = [...uploadedFiles, ...lookupOnlyFiles, ...initialFiles].find((item) => String(item.id) === id)
      if (!target) {
        await fulfillJson(route, { resultCode: "404-1", msg: "클라우드 파일을 찾을 수 없습니다." }, 404)
        return
      }
      const payload = JSON.parse(request.postData() || "{}") as { originalFilename?: string; folderPath?: string }
      if (typeof payload.originalFilename === "string" && payload.originalFilename.trim()) {
        target.originalFilename = payload.originalFilename.trim()
      }
      if (typeof payload.folderPath === "string") {
        const normalizedFolder = normalizeFolderPathParam(payload.folderPath)
        target.folderPath = normalizedFolder
      }
      target.modifiedAt = "2026-06-13T09:00:00Z"
      await fulfillJson(route, {
        resultCode: "200-1",
        msg: "클라우드 파일 정보가 수정되었습니다.",
        data: target,
      })
      return
    }

    if (method === "DELETE" && id) {
      if (failedDeleteIds.has(id)) {
        await fulfillJson(route, { resultCode: "500-1", msg: "클라우드 파일 삭제에 실패했습니다." }, 500)
        return
      }
      deletedIds.push(id)
      await fulfillJson(route, { resultCode: "200-1", msg: "클라우드 파일이 삭제되었습니다." })
      return
    }

    await route.fallback()
  })

  await page.route("**/system/api/v1/adm/cloud/files**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const id = url.pathname.match(/\/files\/(\d+)$/)?.[1] ?? ""
    if (url.pathname.includes("/video-upload-sessions")) {
      await route.fallback()
      return
    }
    if (
      url.pathname.includes("/external-playback-token") ||
      url.pathname.includes("/share-links") ||
      url.pathname.endsWith("/thumbnail")
    ) {
      await route.fallback()
      return
    }
    const mediaKind = url.searchParams.get("mediaKind") || "ALL"
    const folderPath = normalizeFolderPathParam(url.searchParams.get("folderPath") || "")

    if (url.pathname.endsWith("/files/facets") && request.method() === "GET") {
      const activeFiles = [...uploadedFiles, ...initialFiles].filter((file) => !deletedIds.includes(String(file.id)))
      const sumByKind = (kind: string) => {
        const subset = activeFiles.filter((file) => file.mediaKind === kind)
        return { count: subset.length, bytes: subset.reduce((acc, file) => acc + file.byteSize, 0) }
      }
      const folders = Array.from(
        new Set(activeFiles.map((file) => normalizeFolderPathParam(file.folderPath)).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b))
      const photo = sumByKind("PHOTO")
      const video = sumByKind("VIDEO")
      const doc = sumByKind("DOCUMENT")
      await fulfillJson(route, {
        allCount: activeFiles.length,
        allBytes: activeFiles.reduce((acc, file) => acc + file.byteSize, 0),
        photoCount: photo.count,
        photoBytes: photo.bytes,
        videoCount: video.count,
        videoBytes: video.bytes,
        documentCount: doc.count,
        documentBytes: doc.bytes,
        folders,
      })
      return
    }

    if (url.pathname.endsWith("/files/bulk-delete") && request.method() === "POST") {
      const payload = JSON.parse(request.postData() || "{}") as { ids?: number[] }
      const requestedIds = Array.isArray(payload.ids) ? payload.ids : []
      bulkDeletedBatches.push(requestedIds.map(Number))
      const succeededNumericIds: number[] = []
      for (const rawId of requestedIds) {
        const strId = String(rawId)
        if (!failedDeleteIds.has(strId)) {
          deletedIds.push(strId)
          succeededNumericIds.push(Number(rawId))
        }
      }
      if (requestedIds.length > 0 && succeededNumericIds.length === 0) {
        await fulfillJson(route, { resultCode: "500-1", msg: "클라우드 파일 삭제에 실패했습니다." }, 500)
        return
      }
      await fulfillJson(route, {
        resultCode: "200-1",
        msg: "선택한 클라우드 파일이 삭제되었습니다.",
        data: { deletedIds: succeededNumericIds, deletedCount: succeededNumericIds.length },
      })
      return
    }

    if (request.method() === "GET" && id) {
      const file = [...uploadedFiles, ...lookupOnlyFiles, ...initialFiles].find((item) => String(item.id) === id)
      if (!file) {
        await fulfillJson(route, { resultCode: "404-1", msg: "클라우드 파일을 찾을 수 없습니다." }, 404)
        return
      }
      await fulfillJson(route, file)
      return
    }

    if (request.method() === "PATCH" && id) {
      const target = [...uploadedFiles, ...lookupOnlyFiles, ...initialFiles].find((item) => String(item.id) === id)
      if (!target) {
        await fulfillJson(route, { resultCode: "404-1", msg: "클라우드 파일을 찾을 수 없습니다." }, 404)
        return
      }
      const payload = JSON.parse(request.postData() || "{}") as { originalFilename?: string; folderPath?: string }
      if (typeof payload.originalFilename === "string" && payload.originalFilename.trim()) {
        target.originalFilename = payload.originalFilename.trim()
      }
      if (typeof payload.folderPath === "string") {
        const normalizedFolder = normalizeFolderPathParam(payload.folderPath)
        target.folderPath = normalizedFolder
      }
      target.modifiedAt = "2026-06-13T09:00:00Z"
      await fulfillJson(route, {
        resultCode: "200-1",
        msg: "클라우드 파일 정보가 수정되었습니다.",
        data: target,
      })
      return
    }

    if (request.method() === "DELETE" && id) {
      if (failedDeleteIds.has(id)) {
        await fulfillJson(route, { resultCode: "500-1", msg: "클라우드 파일 삭제에 실패했습니다." }, 500)
        return
      }
      deletedIds.push(id)
      await fulfillJson(route, { resultCode: "200-1", msg: "클라우드 파일이 삭제되었습니다." })
      return
    }

    if (request.method() === "POST") {
      const uploadedName = getUploadName(route)
      const clientFilename = getUploadTextField(route, "clientFilename")
      const metadata = getUploadFileMetadata(uploadedName)

      if (failedUploadNames.has(uploadedName) || failUploadOnceNames.has(uploadedName)) {
        failUploadOnceNames.delete(uploadedName)
        const status = options.failUploadStatusByName?.[uploadedName] ?? 500
        const message =
          status === 413
            ? "파일 용량이 너무 큽니다. 50MB 이하 파일로 다시 시도해주세요."
            : "외장 스토리지 저장에 실패했습니다."
        await fulfillJson(route, { resultCode: `${status}-1`, msg: message }, status)
        return
      }

      if (uploadedName.includes("취소할")) await delay(700)

      const rawUploadFolderPath = url.searchParams.get("folderPath") || getUploadTextField(route, "folderPath")
      const normalizedUploadFolder = normalizeFolderPathParam(rawUploadFolderPath)
      const uploaded = {
        id: nextUploadId++,
        ownerMemberId: 1,
        originalFilename: options.uploadResponseFilenames?.[uploadedName] ?? uploadedName,
        contentType: metadata.contentType,
        byteSize: route.request().postDataBuffer()?.byteLength ?? 0,
        mediaKind: metadata.mediaKind,
        folderPath: normalizedUploadFolder,
        createdAt: "2026-06-12T12:00:00Z",
        modifiedAt: "2026-06-12T12:00:00Z",
      }

      uploadedNames.push(uploadedName)
      uploadedFolderPaths.push(normalizedUploadFolder)
      uploadedClientFilenames.push(clientFilename)
      if (!uploadedName.includes("취소할")) uploadedFiles.unshift(uploaded)

      await fulfillJson(
        route,
        {
          resultCode: "201-1",
          msg: "클라우드 파일이 업로드되었습니다.",
          data: uploaded,
        },
        201
      ).catch(() => undefined)
      return
    }

    if (options.failList) {
      if (options.listDelayMs) await delay(options.listDelayMs)
      await fulfillJson(route, { resultCode: "500-1", msg: "클라우드 파일 목록 조회에 실패했습니다." }, 500)
      return
    }

    if (options.listDelayMs) await delay(options.listDelayMs)
    requestedKinds.push(mediaKind)
    requestedFolderPaths.push(folderPath)
    const keyword = (url.searchParams.get("kw") || "").toLowerCase()
    const files = [...uploadedFiles, ...initialFiles].filter((file) => {
      const isDeleted = deletedIds.includes(String(file.id))
      const kindMatches = mediaKind === "ALL" || file.mediaKind === mediaKind
      const folderMatches = !folderPath || normalizeFolderPathParam(file.folderPath) === folderPath
      const keywordMatches = !keyword || file.originalFilename.toLowerCase().includes(keyword)
      return !isDeleted && kindMatches && folderMatches && keywordMatches
    })
    await fulfillJson(route, { files })
  })

  await page.route(/\/system\/api\/v1\/adm\/cloud\/files\/\d+\/content(?:\?.*)?$/, async (route) => {
    const url = new URL(route.request().url())
    const id = url.pathname.match(/\/files\/(\d+)\/content/)?.[1] ?? ""
    requestedContentIds.push(id)
    const file = [...uploadedFiles, ...initialFiles].find((item) => String(item.id) === id)
    const contentType = file?.contentType ?? "application/octet-stream"
    const isSvg =
      contentType.toLowerCase().includes("svg") || Boolean(file?.originalFilename.toLowerCase().endsWith(".svg"))
    const body =
      contentType === "application/pdf"
        ? invalidPdfIds.has(id)
          ? Buffer.from("invalid-pdf-bytes")
          : minimalPdf
        : isSvg
          ? Buffer.from(
              options.svgBodiesById?.[id] ??
                '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 400"><rect width="640" height="400" fill="#18181b"/></svg>',
              "utf8"
            )
          : contentType.startsWith("image/")
            ? pixelPng
            : Buffer.from("mock-private-cloud-content")

    if (options.contentDelayMs) await delay(options.contentDelayMs)
    await route.fulfill({
      status: 200,
      contentType,
      body,
      headers: {
        "accept-ranges": "bytes",
        "cache-control": "private, no-store, max-age=0",
      },
    })
  })

  await page.route(/\/system\/api\/v1\/adm\/cloud\/files\/\d+\/thumbnail(?:\?.*)?$/, async (route) => {
    const url = new URL(route.request().url())
    const id = url.pathname.match(/\/files\/(\d+)\/thumbnail/)?.[1] ?? ""
    requestedThumbnailIds.push(id)
    if (options.contentDelayMs) await delay(options.contentDelayMs)
    await route.fulfill({
      status: 200,
      contentType: "image/png",
      body: pixelPng,
      headers: {
        "cache-control": "private, max-age=0, must-revalidate",
      },
    })
  })

  await page.route("**/system/api/v1/adm/cloud/files/*/share-links**", async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const match = url.pathname.match(/\/files\/(\d+)\/share-links(?:\/(\d+))?$/)
    const fileId = match?.[1] ?? ""
    const tokenId = match?.[2] ? Number(match[2]) : null
    const method = request.method()
    const currentTokens = shareTokensByFileId.get(fileId) ?? []

    if (method === "GET") {
      const shareDelay = options.shareLinksDelayMsByFileId?.[fileId]
      if (shareDelay) await delay(shareDelay)
      await fulfillJson(route, { tokens: currentTokens })
      return
    }
    if (method === "POST") {
      const issueDelay = options.shareIssueDelayMsByFileId?.[fileId]
      if (issueDelay) await delay(issueDelay)
      const body = JSON.parse(request.postData() || "{}") as { ttlSeconds?: number }
      const ttlSeconds = Number(body.ttlSeconds || 86400)
      shareLinkRequests.push({ fileId, ttlSeconds })
      const issuedId = nextTokenId++
      const expiresAt = `2026-06-27T${String((ttlSeconds / 3600) % 24).padStart(2, "0")}:00:00Z`
      currentTokens.unshift({
        id: issuedId,
        fileId: Number(fileId),
        purpose: "SHARE_LINK",
        createdAt: "2026-06-26T00:00:00Z",
        expiresAt,
      })
      shareTokensByFileId.set(fileId, currentTokens)
      await fulfillJson(
        route,
        {
          resultCode: "201-1",
          msg: "공유 링크가 발급되었습니다.",
          data: {
            fileId: Number(fileId),
            token: `share-token-${fileId}-${ttlSeconds}`,
            expiresAt,
            contentPath: `/system/api/v1/public/cloud/files/${fileId}/share?token=share-token-${fileId}-${ttlSeconds}`,
          },
        },
        201
      )
      return
    }
    if (method === "DELETE" && tokenId !== null) {
      revokedShareLinkIds.push(tokenId)
      shareTokensByFileId.set(
        fileId,
        currentTokens.filter((item) => item.id !== tokenId)
      )
      await fulfillJson(route, { resultCode: "200-1", msg: "revoked" })
      return
    }
    if (method === "DELETE") {
      const revokedCount = currentTokens.length
      currentTokens.forEach((item) => revokedShareLinkIds.push(item.id))
      shareTokensByFileId.set(fileId, [])
      await fulfillJson(route, { resultCode: "200-1", msg: "revoked", data: { revokedCount } })
      return
    }
    await route.fallback()
  })

  return {
    requestedKinds,
    requestedFolderPaths,
    uploadedNames,
    uploadedFolderPaths,
    uploadedClientFilenames,
    videoSessionCreates,
    videoSessionGets,
    videoPartNumbers,
    videoCompletes,
    videoCancels,
    deletedIds,
    requestedContentIds,
    requestedThumbnailIds,
    externalPlaybackTokenRequests,
    shareLinkRequests,
    revokedShareLinkIds,
    bulkDeletedBatches,
  }
}

export const switchToCloudListView = async (page: Page) => {
  await page.getByRole("button", { name: "목록 보기" }).click()
}

