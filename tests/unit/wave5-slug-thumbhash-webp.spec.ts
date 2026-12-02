import { inflateSync } from "node:zlib"
import { expect, test } from "@playwright/test"
import {
  buildPostInternalLinkTargets,
  resolveInternalWikilinkHref,
} from "../../src/libs/markdown/internalWikilinkResolver"
import {
  preparePostImageForUpload,
  shouldAdoptWebpFirstTranscode,
} from "../../src/libs/profileImageUpload"
import {
  decodeThumbHashBase64ToDataUrl,
  rgbaToPngDataUrl,
  thumbHashToRgba,
} from "../../src/libs/server/thumbHash"
import { toCanonicalPostPath } from "../../src/libs/utils/postPath"
import {
  POST_SLUG_MAX_LENGTH,
  isValidCanonicalPostSlug,
  isValidPublicPostId,
  normalizePostSlugInput,
  validateCustomPostSlugInput,
} from "../../src/libs/utils/postSlugPolicy"

const buildFakePngFile = (width: number, height: number, byteSize: number, name = "photo.png"): File => {
  const bytes = new Uint8Array(Math.max(byteSize, 32))
  // PNG signature + IHDR width/height big-endian
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0)
  bytes.set([0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52], 8)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, width, false)
  view.setUint32(20, height, false)
  bytes[24] = 8
  bytes[25] = 2 // RGB
  return new File([bytes], name, { type: "image/png" })
}

const buildFakeGifFile = (width: number, height: number, byteSize: number): File => {
  const bytes = new Uint8Array(Math.max(byteSize, 16))
  // GIF89a header + little-endian dimensions
  bytes.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0)
  const view = new DataView(bytes.buffer)
  view.setUint16(6, width, true)
  view.setUint16(8, height, true)
  return new File([bytes], "anim.gif", { type: "image/gif" })
}

test.describe("Wave 5 slug policy, server-only ThumbHash, wikilinks, and WebP-first upload", () => {
  test("postSlugPolicy normalizes NFC/Hangul/ASCII and enforces reserved, numeric, and max-length rules", () => {
    expect(isValidPublicPostId("1")).toBe(true)
    expect(isValidPublicPostId("0")).toBe(false)
    expect(isValidPublicPostId("slug")).toBe(false)

    expect(normalizePostSlugInput("  Wave 5: 배포 자동화!  ")).toBe("wave-5-배포-자동화")
    expect(normalizePostSlugInput("배포-자동화".normalize("NFD"))).toBe("배포-자동화")

    expect(isValidCanonicalPostSlug("wave-5")).toBe(true)
    expect(isValidCanonicalPostSlug("한글-슬러그-2026")).toBe(true)
    expect(isValidCanonicalPostSlug("42")).toBe(false)
    expect(isValidCanonicalPostSlug("feed")).toBe(false)
    expect(isValidCanonicalPostSlug("admin")).toBe(false)
    expect(isValidCanonicalPostSlug("post.md")).toBe(false)
    expect(isValidCanonicalPostSlug("-leading")).toBe(false)
    expect(isValidCanonicalPostSlug("trailing-")).toBe(false)
    expect(isValidCanonicalPostSlug("UpperCase")).toBe(false)

    const longValid = "a".repeat(POST_SLUG_MAX_LENGTH)
    expect(isValidCanonicalPostSlug(longValid)).toBe(true)
    expect(isValidCanonicalPostSlug(`${longValid}b`)).toBe(false)

    expect(validateCustomPostSlugInput("")).toEqual({ kind: "empty" })
    expect(validateCustomPostSlugInput("42")).toEqual({ kind: "invalid", reason: "digits" })
    expect(validateCustomPostSlugInput("sitemap")).toEqual({ kind: "invalid", reason: "reserved" })
    expect(validateCustomPostSlugInput("hello.md")).toEqual({ kind: "invalid", reason: "dot_md" })
    expect(validateCustomPostSlugInput("!!!")).toEqual({ kind: "invalid", reason: "format" })
    expect(validateCustomPostSlugInput("Hello World")).toEqual({
      kind: "valid",
      normalized: "hello-world",
    })

    expect(toCanonicalPostPath("99", "한글-슬러그")).toBe("/posts/%ED%95%9C%EA%B8%80-%EC%8A%AC%EB%9F%AC%EA%B7%B8")
    expect(toCanonicalPostPath({ id: 99, slug: "my-slug" })).toBe("/posts/my-slug")
    expect(toCanonicalPostPath({ id: 99, slug: " " })).toBe("/posts/99")
  })

  test("internalWikilinkResolver outputs canonical /posts/<slug> and blocks traversal or invalid slugs", () => {
    const targets = buildPostInternalLinkTargets(
      "Compare [[한글 노트#성능 비교]] and [[Legacy Only|Fallback]] and [[bad-slug]].",
      [
        { id: 10, title: "한글 노트", slug: "한글-슬러그" },
        { id: 11, title: "Legacy Only", slug: "" },
        { id: 12, title: "bad-slug", slug: "feed" },
      ]
    )

    expect(targets).toEqual({
      "한글 노트": "/posts/%ED%95%9C%EA%B8%80-%EC%8A%AC%EB%9F%AC%EA%B7%B8",
      "legacy only": "/posts/11",
      "bad-slug": "/posts/12",
    })

    expect(resolveInternalWikilinkHref("한글 노트#성능 비교", "#unresolved", targets)).toEqual({
      href: "/posts/%ED%95%9C%EA%B8%80-%EC%8A%AC%EB%9F%AC%EA%B7%B8#%EC%84%B1%EB%8A%A5-%EB%B9%84%EA%B5%90",
      isResolvedPost: true,
    })

    for (const poisonedPath of [
      "/posts/..",
      "/posts/foo.md",
      "/posts/feed",
      "/posts/%2e%2e%2fetc",
      "/posts/hello\u0000world",
      "https://evil.test/posts/10",
    ]) {
      expect(
        resolveInternalWikilinkHref("poison", "#fallback", { poison: poisonedPath })
      ).toEqual({ href: "#fallback", isResolvedPost: false })
    }
  })

  test("server-only ThumbHash decoder outputs valid RGBA PNG data URLs and fails closed on corrupt/client inputs", () => {
    // Opaque 7x5 hash (5 + ceil((22 + 5 + 5) / 2) = 21 bytes; landscape variableDim=5 => lx=7, ly=5)
    const opaqueHeader = new Uint8Array(21)
    opaqueHeader[0] = 0x20
    opaqueHeader[1] = 0x82
    opaqueHeader[2] = 0x10
    opaqueHeader[3] = 0x05 // variableDim = 5
    opaqueHeader[4] = 0x88 // isLandscape = 1
    const opaqueHash = Buffer.from(opaqueHeader).toString("base64")
    const opaqueUrl = decodeThumbHashBase64ToDataUrl(opaqueHash)
    expect(opaqueUrl).not.toBeNull()
    expect(opaqueUrl!).toMatch(/^data:image\/png;base64,/)

    const pngBytes = Buffer.from(opaqueUrl!.slice("data:image/png;base64,".length), "base64")
    expect(pngBytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    const width = pngBytes.readUInt32BE(16)
    const height = pngBytes.readUInt32BE(20)
    expect(width).toBeGreaterThan(0)
    expect(height).toBeGreaterThan(0)
    expect(pngBytes[24]).toBe(8)
    expect(pngBytes[25]).toBe(6)

    // Verify stored zlib IDAT decompresses cleanly to height * (1 + width * 4) scanlines
    const ihdrEnd = 8 + 25
    const idatLen = pngBytes.readUInt32BE(ihdrEnd)
    const zlibPayload = pngBytes.subarray(ihdrEnd + 8, ihdrEnd + 8 + idatLen)
    const scanlines = inflateSync(zlibPayload)
    expect(scanlines.length).toBe(height * (1 + width * 4))

    // Alpha hash (hasAlpha = 1 bit at header24 bit 23; variableDim=3, ac=6 + ceil((10 + 5 + 5 + 14)/2)=23 bytes)
    const alphaHeader = new Uint8Array(23)
    alphaHeader[0] = 0x18
    alphaHeader[1] = 0x84
    alphaHeader[2] = 0x90 // bit 23 set => hasAlpha=1
    alphaHeader[3] = 0x03 // variableDim = 3
    alphaHeader[4] = 0x44
    alphaHeader[5] = 0x28
    const alphaDecoded = thumbHashToRgba(alphaHeader)
    expect(alphaDecoded).not.toBeNull()
    expect(alphaDecoded!.rgba.length).toBe(alphaDecoded!.width * alphaDecoded!.height * 4)
    expect(rgbaToPngDataUrl(alphaDecoded!.width, alphaDecoded!.height, alphaDecoded!.rgba)).toMatch(
      /^data:image\/png;base64,/
    )

    // Corrupt / boundary inputs fail closed to null
    expect(decodeThumbHashBase64ToDataUrl("")).toBeNull()
    expect(decodeThumbHashBase64ToDataUrl(null)).toBeNull()
    expect(decodeThumbHashBase64ToDataUrl("not@valid!base64")).toBeNull()
    expect(decodeThumbHashBase64ToDataUrl("AQID")).toBeNull() // < 5 bytes
    expect(decodeThumbHashBase64ToDataUrl("A".repeat(132))).toBeNull() // > max chars
    expect(thumbHashToRgba(new Uint8Array([0, 0, 0, 0, 0]))).toBeNull() // variableDim = 0
    expect(thumbHashToRgba(new Uint8Array(6).fill(0x07))).toBeNull() // variableDim = 7, truncated

    // Browser global guard prevents client leakage even if imported accidentally
    const prevWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
    Object.defineProperty(globalThis, "window", { value: {}, configurable: true })
    try {
      expect(() => decodeThumbHashBase64ToDataUrl(opaqueHash)).toThrow(
        "src/libs/server/thumbHash.ts must only run on the server"
      )
    } finally {
      if (prevWindow) Object.defineProperty(globalThis, "window", prevWindow)
      else delete (globalThis as Record<string, unknown>).window
    }
  })

  test("profileImageUpload applies WebP-first transcode at >= 10% savings even below 8MB and skips GIF", async () => {
    expect(shouldAdoptWebpFirstTranscode(1000, 900)).toBe(true)
    expect(shouldAdoptWebpFirstTranscode(1000, 901)).toBe(false)
    expect(shouldAdoptWebpFirstTranscode(0, 100)).toBe(false)
    expect(shouldAdoptWebpFirstTranscode(100, 0)).toBe(false)

    const origDocument = Object.getOwnPropertyDescriptor(globalThis, "document")
    const origImage = Object.getOwnPropertyDescriptor(globalThis, "Image")
    const origCreateObjectUrl = URL.createObjectURL
    const origRevokeObjectUrl = URL.revokeObjectURL

    let mockWebpBytes = 500
    URL.createObjectURL = () => "blob:mock-image"
    URL.revokeObjectURL = () => undefined

    Object.defineProperty(globalThis, "Image", {
      configurable: true,
      value: class MockImage {
        naturalWidth = 800
        naturalHeight = 600
        width = 800
        height = 600
        onload: (() => void) | null = null
        onerror: (() => void) | null = null
        set src(_value: string) {
          queueMicrotask(() => this.onload?.())
        }
      },
    })

    Object.defineProperty(globalThis, "document", {
      configurable: true,
      value: {
        createElement: (tag: string) => {
          if (tag !== "canvas") throw new Error(`Unexpected tag ${tag}`)
          return {
            width: 800,
            height: 600,
            getContext: () => ({
              drawImage: () => undefined,
            }),
            toDataURL: (mime: string) =>
              mime === "image/webp" ? "data:image/webp;base64,AA==" : "data:image/png;base64,AA==",
            toBlob: (cb: (blob: Blob | null) => void, mime: string) => {
              cb(new Blob([new Uint8Array(mockWebpBytes)], { type: mime }))
            },
          }
        },
      },
    })

    try {
      mockWebpBytes = 850
      const smallPng = buildFakePngFile(800, 600, 1000, "diagram.png")
      const adopted = await preparePostImageForUpload(smallPng)
      expect(adopted.optimized).toBe(true)
      expect(adopted.file.type).toBe("image/webp")
      expect(adopted.file.name).toBe("diagram.webp")
      expect(adopted.optimizedBytes).toBe(850)

      mockWebpBytes = 950
      const marginalPng = buildFakePngFile(800, 600, 1000, "already-tight.png")
      const keptOriginal = await preparePostImageForUpload(marginalPng)
      expect(keptOriginal.optimized).toBe(false)
      expect(keptOriginal.file.type).toBe("image/png")
      expect(keptOriginal.file.name).toBe("already-tight.png")

      const smallGif = buildFakeGifFile(400, 300, 1000)
      const gifPassthrough = await preparePostImageForUpload(smallGif)
      expect(gifPassthrough.optimized).toBe(false)
      expect(gifPassthrough.file.type).toBe("image/gif")
    } finally {
      URL.createObjectURL = origCreateObjectUrl
      URL.revokeObjectURL = origRevokeObjectUrl
      if (origDocument) Object.defineProperty(globalThis, "document", origDocument)
      else delete (globalThis as Record<string, unknown>).document
      if (origImage) Object.defineProperty(globalThis, "Image", origImage)
      else delete (globalThis as Record<string, unknown>).Image
    }
  })
})
