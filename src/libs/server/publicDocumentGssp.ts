import type { GetServerSideProps, GetServerSidePropsContext } from "next"
import { isPublicSurfaceHost } from "src/libs/publicSurfaceUrl"

export const PUBLIC_DOCUMENT_CACHE_CONTROL =
  "public, s-maxage=600, stale-while-revalidate=3600, stale-if-error=86400"
const FAILURE_RETRY_AFTER_SECONDS = "300"

type PublicDocumentRenderer = () => Promise<string>

type CreatePublicDocumentGsspOptions = {
  contentType: string
  logTag: string
  render: PublicDocumentRenderer
  cacheControl?: string
}

export const createPublicDocumentServerSideProps =
  ({
    contentType,
    logTag,
    render,
    cacheControl = PUBLIC_DOCUMENT_CACHE_CONTROL,
  }: CreatePublicDocumentGsspOptions): GetServerSideProps =>
  async ({ req, res }: GetServerSidePropsContext) => {
    const requestHost = req?.headers?.host
    if (isPublicSurfaceHost("company", requestHost) || isPublicSurfaceHost("product", requestHost)) {
      return { notFound: true }
    }

    const method = (req?.method || "GET").toUpperCase()
    if (method !== "GET" && method !== "HEAD") {
      res.statusCode = 405
      res.setHeader("Allow", "GET, HEAD")
      res.setHeader("Cache-Control", "no-store")
      res.setHeader("Content-Type", "text/plain; charset=utf-8")
      res.setHeader("X-Content-Type-Options", "nosniff")
      res.end("Method Not Allowed")
      return { props: {} }
    }

    try {
      const payload = await render()

      res.statusCode = 200
      res.setHeader("Content-Type", contentType)
      res.setHeader("Cache-Control", cacheControl)
      res.setHeader("X-Content-Type-Options", "nosniff")
      if (method !== "HEAD") {
        res.write(payload)
      }
      res.end()

      return { props: {} }
    } catch (error) {
      console.error(`[${logTag}] collection failed; returning 503`, error)

      res.statusCode = 503
      res.setHeader("Retry-After", FAILURE_RETRY_AFTER_SECONDS)
      res.setHeader("Cache-Control", "no-store")
      res.setHeader("Content-Type", "text/plain; charset=utf-8")
      res.setHeader("X-Content-Type-Options", "nosniff")
      if (method !== "HEAD") {
        res.write("Service Unavailable")
      }
      res.end()

      return { props: {} }
    }
  }
