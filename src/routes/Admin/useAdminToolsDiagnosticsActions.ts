import { useCallback, useEffect, useRef, useState } from "react"
import { apiFetch } from "src/apis/backend/client"
import { toUserFacingMessage } from "src/apis/backend/errorClassification"
import {
  ACTION_META,
  buildExecutionSummary,
  type ExecutionEntry,
  type JsonValue,
} from "src/routes/Admin/AdminToolsWorkspaceModel"
import type {
  AuthSecurityEvent,
  TaskQueueDiagnostics,
  UploadedFileCleanupDiagnostics,
} from "src/routes/Admin/AdminToolsWorkspacePageState"
import type { ExecutionDiagnosticTab } from "src/routes/Admin/AdminToolsWorkspacePage"

export const useAdminToolsDiagnosticsActions = ({
  isAdmin,
  isQueueDiagnosticsOpen,
  activeExecutionTab,
  initialTaskQueueDiagnostics,
  initialTaskQueueCheckedAt,
  initialCleanupDiagnostics,
  initialCleanupCheckedAt,
  initialAuthSecurityEvents,
  initialAuthSecurityCheckedAt,
  setLoadingKey,
}: {
  isAdmin: boolean
  isQueueDiagnosticsOpen: boolean
  activeExecutionTab: ExecutionDiagnosticTab
  initialTaskQueueDiagnostics: TaskQueueDiagnostics | null
  initialTaskQueueCheckedAt: string | null
  initialCleanupDiagnostics: UploadedFileCleanupDiagnostics | null
  initialCleanupCheckedAt: string | null
  initialAuthSecurityEvents: AuthSecurityEvent[]
  initialAuthSecurityCheckedAt: string | null
  setLoadingKey: (key: string) => void
}) => {
  const [isQueueFetching, setIsQueueFetching] = useState(false)
  const [isCleanupFetching, setIsCleanupFetching] = useState(false)
  const [isAuthFetching, setIsAuthFetching] = useState(false)
  const [executions, setExecutions] = useState<ExecutionEntry[]>([])
  const [selectedExecutionId, setSelectedExecutionId] = useState<string | null>(null)
  const [taskQueueDiagnostics, setTaskQueueDiagnostics] = useState<TaskQueueDiagnostics | null>(
    initialTaskQueueDiagnostics
  )
  const [taskQueueDiagnosticsError, setTaskQueueDiagnosticsError] = useState("")
  const [cleanupDiagnostics, setCleanupDiagnostics] =
    useState<UploadedFileCleanupDiagnostics | null>(initialCleanupDiagnostics)
  const [cleanupDiagnosticsError, setCleanupDiagnosticsError] = useState("")
  const [authSecurityEvents, setAuthSecurityEvents] = useState<AuthSecurityEvent[]>(
    initialAuthSecurityEvents
  )
  const [authSecurityEventsError, setAuthSecurityEventsError] = useState("")
  const [taskQueueCheckedAt, setTaskQueueCheckedAt] = useState<string | null>(
    initialTaskQueueCheckedAt
  )
  const [cleanupCheckedAt, setCleanupCheckedAt] = useState<string | null>(
    initialCleanupCheckedAt
  )
  const [authSecurityCheckedAt, setAuthSecurityCheckedAt] = useState<string | null>(
    initialAuthSecurityCheckedAt
  )

  const pushExecution = useCallback(
    (key: string, status: "success" | "error", payload: JsonValue, startedAt: string) => {
      const meta = ACTION_META[key] || {
        label: key,
        domain: "execution" as const,
        tone: "read" as const,
      }
      const entry: ExecutionEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
        key,
        source: meta.label,
        domain: meta.domain,
        tone: meta.tone,
        status,
        startedAt,
        completedAt: new Date().toISOString(),
        summary: buildExecutionSummary(key, status, payload),
        payload,
      }

      setExecutions((prev) => [entry, ...prev].slice(0, 5))
      setSelectedExecutionId(entry.id)
    },
    []
  )

  const executeAction = useCallback(
    async <T extends JsonValue>(
      key: string,
      fn: () => Promise<T>,
      options?: {
        onSuccess?: (data: T) => void
        onError?: (message: string) => void
      }
    ) => {
      const startedAt = new Date().toISOString()

      try {
        setLoadingKey(key)
        const data = await fn()
        options?.onSuccess?.(data)
        pushExecution(key, "success", data, startedAt)
        return data
      } catch (error) {
        const message = toUserFacingMessage(error)
        options?.onError?.(message)
        pushExecution(key, "error", { error: message }, startedAt)
        return null
      } finally {
        setLoadingKey("")
      }
    },
    [pushExecution, setLoadingKey]
  )

  const fetchTaskQueueDiagnostics = useCallback(
    async (opts?: { silent?: boolean }) => {
      setIsQueueFetching(true)
      try {
        if (opts?.silent) {
          try {
            const diagnostics = await apiFetch<TaskQueueDiagnostics>("/system/api/v1/adm/tasks")
            setTaskQueueDiagnosticsError("")
            setTaskQueueDiagnostics(diagnostics)
            setTaskQueueCheckedAt(new Date().toISOString())
          } catch (error) {
            setTaskQueueDiagnosticsError(toUserFacingMessage(error))
          }
          return
        }
        await executeAction(
          "taskQueueStatus",
          () => apiFetch<TaskQueueDiagnostics>("/system/api/v1/adm/tasks"),
          {
            onSuccess: (diagnostics) => {
              setTaskQueueDiagnosticsError("")
              setTaskQueueDiagnostics(diagnostics)
              setTaskQueueCheckedAt(new Date().toISOString())
            },
            onError: (message) => {
              setTaskQueueDiagnosticsError(message)
            },
          }
        )
      } finally {
        setIsQueueFetching(false)
      }
    },
    [executeAction]
  )

  const fetchCleanupDiagnostics = useCallback(
    async (opts?: { silent?: boolean }) => {
      setIsCleanupFetching(true)
      try {
        if (opts?.silent) {
          try {
            const diagnostics = await apiFetch<UploadedFileCleanupDiagnostics>(
              "/system/api/v1/adm/storage/cleanup"
            )
            setCleanupDiagnosticsError("")
            setCleanupDiagnostics(diagnostics)
            setCleanupCheckedAt(new Date().toISOString())
          } catch (error) {
            setCleanupDiagnosticsError(toUserFacingMessage(error))
          }
          return
        }
        await executeAction(
          "cleanupStatus",
          () => apiFetch<UploadedFileCleanupDiagnostics>("/system/api/v1/adm/storage/cleanup"),
          {
            onSuccess: (diagnostics) => {
              setCleanupDiagnosticsError("")
              setCleanupDiagnostics(diagnostics)
              setCleanupCheckedAt(new Date().toISOString())
            },
            onError: (message) => {
              setCleanupDiagnosticsError(message)
            },
          }
        )
      } finally {
        setIsCleanupFetching(false)
      }
    },
    [executeAction]
  )

  const fetchAuthSecurityEvents = useCallback(
    async (opts?: { silent?: boolean }) => {
      setIsAuthFetching(true)
      try {
        if (opts?.silent) {
          try {
            const events = await apiFetch<AuthSecurityEvent[]>(
              "/system/api/v1/adm/auth/security-events?limit=30"
            )
            setAuthSecurityEventsError("")
            setAuthSecurityEvents(events)
            setAuthSecurityCheckedAt(new Date().toISOString())
          } catch (error) {
            setAuthSecurityEventsError(toUserFacingMessage(error))
          }
          return
        }
        await executeAction(
          "authSecurityEvents",
          () => apiFetch<AuthSecurityEvent[]>("/system/api/v1/adm/auth/security-events?limit=30"),
          {
            onSuccess: (events) => {
              setAuthSecurityEventsError("")
              setAuthSecurityEvents(events)
              setAuthSecurityCheckedAt(new Date().toISOString())
            },
            onError: (message) => {
              setAuthSecurityEventsError(message)
            },
          }
        )
      } finally {
        setIsAuthFetching(false)
      }
    },
    [executeAction]
  )

  const autoLoadedTabsRef = useRef({
    queue: Boolean(initialTaskQueueDiagnostics),
    cleanup: Boolean(initialCleanupDiagnostics),
    auth: Boolean(initialAuthSecurityCheckedAt || initialAuthSecurityEvents.length),
  })

  useEffect(() => {
    if (!isAdmin || !isQueueDiagnosticsOpen) return
    if (taskQueueDiagnostics || autoLoadedTabsRef.current.queue) return
    autoLoadedTabsRef.current.queue = true
    void fetchTaskQueueDiagnostics({ silent: true })
  }, [fetchTaskQueueDiagnostics, isAdmin, isQueueDiagnosticsOpen, taskQueueDiagnostics])

  useEffect(() => {
    if (!isAdmin) return
    if (activeExecutionTab === "cleanup") {
      if (cleanupDiagnostics || autoLoadedTabsRef.current.cleanup) return
      autoLoadedTabsRef.current.cleanup = true
      void fetchCleanupDiagnostics({ silent: true })
      return
    }
    if (authSecurityCheckedAt || authSecurityEvents.length > 0 || autoLoadedTabsRef.current.auth) {
      return
    }
    autoLoadedTabsRef.current.auth = true
    void fetchAuthSecurityEvents({ silent: true })
  }, [
    activeExecutionTab,
    authSecurityCheckedAt,
    authSecurityEvents.length,
    cleanupDiagnostics,
    fetchAuthSecurityEvents,
    fetchCleanupDiagnostics,
    isAdmin,
  ])

  return {
    isQueueFetching,
    isCleanupFetching,
    isAuthFetching,
    executions,
    selectedExecutionId,
    setSelectedExecutionId,
    taskQueueDiagnostics,
    taskQueueDiagnosticsError,
    taskQueueCheckedAt,
    setTaskQueueCheckedAt,
    cleanupDiagnostics,
    cleanupDiagnosticsError,
    cleanupCheckedAt,
    setCleanupCheckedAt,
    authSecurityEvents,
    setAuthSecurityEvents,
    authSecurityEventsError,
    authSecurityCheckedAt,
    setAuthSecurityCheckedAt,
    executeAction,
    fetchTaskQueueDiagnostics,
    fetchCleanupDiagnostics,
    fetchAuthSecurityEvents,
  }
}
