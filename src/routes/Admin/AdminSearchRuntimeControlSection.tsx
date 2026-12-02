// 참조 구현: felixmosh/bull-board (MIT) — 검색 런타임 파이프라인·미러 제어 및 자동 폴링 상태 표시
import {
  AdminSearchRuntimeControlModel,
  getSearchRuntimeReceiptLabel,
} from "src/routes/Admin/AdminSearchRuntimeControlModel"
import { formatOperationPollingStatus } from "./useAdminOperationPolling"
import { useAdminSearchRuntimeControl } from "./useAdminSearchRuntimeControl"
import {
  ActionRow,
  ConfirmDeleteRow,
  DangerButton,
  DangerPanel,
  FieldBox,
  FieldGrid,
  FieldLabel,
  InlineNotice,
  Input,
  QuietButton,
  StatusBadge,
  SubSectionHeading,
  TextArea,
} from "src/routes/Admin/AdminToolsWorkspace.styles"

type Props = {
  disabled: boolean
}

export const AdminSearchRuntimeControlSection = ({ disabled }: Props) => {
  const {
    isEn,
    labels,
    forms,
    setForms,
    runtimeFlagsSummary,
    record,
    display,
    notice,
    clearableFailure,
    busy,
    postInFlight,
    polling,
    checkStatus,
    postRecord,
    submit,
    clearForNewCommand,
  } = useAdminSearchRuntimeControl(disabled)

  const renderActiveActions = (isActive: boolean) => {
    if (!isActive || !record) return null
    return (
      <>
        {display?.status === "ACCEPTED" ? (
          <StatusBadge data-ui="operation-polling-badge">
            {formatOperationPollingStatus(
              polling.isPolling,
              polling.pollAttempt,
              polling.maxAttempts
            )}
          </StatusBadge>
        ) : null}
        <QuietButton
          type="button"
          disabled={disabled || busy || polling.isPolling}
          onClick={() => void checkStatus()}
        >
          {isEn ? "Check status" : "상태 확인"}
        </QuietButton>
        {!clearableFailure && !display && notice ? (
          <QuietButton
            type="button"
            disabled={disabled || busy}
            onClick={() => void postRecord(record)}
          >
            {isEn ? "Retry same request" : "동일 요청 재시도"}
          </QuietButton>
        ) : null}
        {display?.status === "SUCCEEDED" || clearableFailure ? (
          <QuietButton
            type="button"
            disabled={disabled || busy}
            onClick={clearForNewCommand}
          >
            {isEn ? "New command" : "새 명령 작성"}
          </QuietButton>
        ) : null}
      </>
    )
  }

  const renderReceipt = (isActive: boolean) => {
    if (!isActive || !display) return null
    return (
      <InlineNotice
        data-tone={display.status === "SUCCEEDED" ? "success" : "warning"}
        aria-live="polite"
      >
        <strong>{getSearchRuntimeReceiptLabel(display.status, isEn)}</strong>
        {display.resultCode ? ` · ${display.resultCode}` : null}
        {` · ${display.controlKey}: ${display.controlValue}`}
        {display.status === "SUCCEEDED"
          ? ` · ${isEn ? "version" : "버전"} ${display.controlVersion}`
          : null}
      </InlineNotice>
    )
  }

  return (
    <DangerPanel
      as="section"
      role="region"
      aria-label={isEn ? "Search runtime controls" : "검색 런타임 제어"}
      aria-busy={busy}
    >
      <SubSectionHeading>
        <strong>{isEn ? "Search runtime controls" : "검색 런타임 제어"}</strong>
        <small>
          {runtimeFlagsSummary ||
            (isEn
              ? "Durable operations · search index pipeline and mirror force control"
              : "검색 색인 파이프라인 및 미러링 강제 제어")}
        </small>
      </SubSectionHeading>
      {busy ? (
        <InlineNotice aria-live="polite">
          {postInFlight.current
            ? isEn
              ? "Submitting…"
              : "요청 전송 중…"
            : isEn
              ? "Checking current status…"
              : "현재 상태 확인 중…"}
        </InlineNotice>
      ) : null}
      {(["pipeline", "mirror"] as const).map((control) => {
        const form = forms[control]
        const isActive = record?.control === control
        const fieldsDisabled = disabled || busy || !!record
        const canSubmit =
          !fieldsDisabled && form.confirmed && form.reason.trim().length > 0
        return (
          <fieldset key={control} aria-busy={busy || undefined}>
            <legend>{labels[control].heading}</legend>
            <FieldGrid>
              <FieldBox className="wide">
                <FieldLabel htmlFor={`admin-search-${control}-reason`}>
                  {isEn ? `${labels[control].heading} reason` : `${labels[control].heading} 사유`}
                </FieldLabel>
                <TextArea
                  id={`admin-search-${control}-reason`}
                  value={form.reason}
                  maxLength={AdminSearchRuntimeControlModel.limit.reasonMax}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    setForms((current) => ({
                      ...current,
                      [control]: {
                        ...current[control],
                        reason: event.target.value,
                        confirmed: false,
                      },
                    }))
                  }
                />
              </FieldBox>
              <FieldBox>
                <FieldLabel htmlFor={`admin-search-${control}-target`}>
                  {isEn ? "Desired state" : "적용 상태"}
                </FieldLabel>
                <Input
                  as="select"
                  id={`admin-search-${control}-target`}
                  value={form.target ? "true" : "false"}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    setForms((current) => ({
                      ...current,
                      [control]: {
                        ...current[control],
                        target: event.target.value === "true",
                        confirmed: false,
                      },
                    }))
                  }
                >
                  <option value="true">{labels[control].enabled}</option>
                  <option value="false">{labels[control].disabled}</option>
                </Input>
              </FieldBox>
              <ConfirmDeleteRow as="label">
                <input
                  type="checkbox"
                  checked={form.confirmed}
                  disabled={fieldsDisabled}
                  onChange={(event) =>
                    setForms((current) => ({
                      ...current,
                      [control]: {
                        ...current[control],
                        confirmed: event.target.checked,
                      },
                    }))
                  }
                />{" "}
                {isEn
                  ? "I confirm this search runtime control"
                  : `${labels[control].heading} 실행을 확인했습니다`}
              </ConfirmDeleteRow>
              <ActionRow className="wide">
                <DangerButton
                  type="button"
                  disabled={!canSubmit}
                  onClick={() => void submit(control)}
                >
                  {isEn ? `Request ${labels[control].heading}` : `${labels[control].heading} 요청`}
                </DangerButton>
                {renderActiveActions(isActive)}
              </ActionRow>
              {renderReceipt(isActive)}
            </FieldGrid>
          </fieldset>
        )
      })}
      {notice ? (
        <InlineNotice data-tone="danger" role="alert">
          {notice}
        </InlineNotice>
      ) : null}
    </DangerPanel>
  )
}
