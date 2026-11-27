"use client";

import type { ToolApprovalCardData, ToolCallState } from "@/types/console";
import {
  IconAlertTriangle,
  IconCheck,
  IconCheckCircle,
  IconCircleOff,
  IconShieldAlert,
  IconWrench,
  IconX,
  IconXOctagon,
  IconZap,
} from "./Icons";
import { ToolResultSection } from "./ToolResultSection";

export type ToolSkipReason = "limit" | "interrupted";

interface ToolApprovalCardProps {
  call?: ToolCallState;
  data?: ToolApprovalCardData;
  disabled?: boolean;
  skipReason?: ToolSkipReason;
  onDecide: (decision: "approved" | "rejected", callId?: string) => void;
}

interface InputFieldRow {
  key: string;
  label: string;
  value: string;
  fullWidth?: boolean;
  mono?: boolean;
}

function formatInputValue(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  if (typeof val === "string") return val.trim().length > 0 ? val : "(빈 문자열)";
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function buildInputRows(input: Record<string, unknown>): InputFieldRow[] {
  const rows: InputFieldRow[] = [];
  const handled = new Set<string>();

  const serviceId = formatInputValue(input.serviceId);
  if (serviceId !== null) {
    handled.add("serviceId");
    rows.push({
      key: "serviceId",
      label: "대상 서비스 식별자",
      value: serviceId,
      mono: true,
    });
  }

  const grace = formatInputValue(input.graceSeconds);
  if (grace !== null) {
    handled.add("graceSeconds");
    rows.push({
      key: "graceSeconds",
      label: "안전 유예 시간",
      value: `${grace}초 드레인 후 재기동`,
    });
  }

  const reason = formatInputValue(input.reason);
  if (reason !== null) {
    handled.add("reason");
    rows.push({
      key: "reason",
      label: "요청 사유",
      value: reason,
      fullWidth: true,
    });
  }

  for (const [k, rawVal] of Object.entries(input)) {
    if (handled.has(k)) continue;
    const formatted = formatInputValue(rawVal);
    if (formatted === null) continue;
    rows.push({ key: k, label: k, value: formatted, mono: true });
  }
  return rows;
}

function resolveCallState(
  call?: ToolCallState,
  data?: ToolApprovalCardData
): ToolCallState {
  if (call) return call;
  return {
    callId: data?.callId ?? data?.id ?? "tool-call",
    toolName: data?.toolName ?? "unknown_tool",
    input: data?.input ?? {},
    requiresApproval: true,
    status: data?.decision ?? "pending",
    decidedAt: data?.decidedAt,
  };
}

/**
 * 도구 호출 카드.
 * 점선 테두리는 오직 "승인 대기(isPending)" 카드 한 곳에만 사용하며,
 * 테두리 배지는 상태(승인 대기·오류·자동 실행)에만 사용한다.
 */
export function ToolApprovalCard({
  call,
  data,
  disabled,
  skipReason = "limit",
  onDecide,
}: ToolApprovalCardProps) {
  const item = resolveCallState(call, data);
  const inputRows = buildInputRows(item.input);

  const isPending = item.status === "pending";
  const isAuto = item.status === "auto";
  const isApproved = item.status === "approved";
  const isRejected = item.status === "rejected";
  const isSkipped = item.status === "skipped";
  const isExecutionFailure =
    Boolean(item.result?.isError) && !isRejected && !isSkipped;

  /* 점선 테두리는 승인 대기 카드에만 사용 */
  const containerStyle = isPending
    ? "border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)]"
    : isRejected || isExecutionFailure
      ? "border border-[var(--danger-ink)] bg-[var(--bg-elevated)]"
      : "border border-[var(--border-card)] bg-[var(--bg-elevated)]";

  const skipBadgeText =
    skipReason === "interrupted" ? "실행 안 함(중단)" : "실행 안 함(한도)";

  return (
    <section
      aria-label={`${item.toolName} 도구 호출 카드`}
      className={`mt-3 rounded-md p-3 text-sm ${containerStyle}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--fg-primary)]">
          <IconWrench className="h-4 w-4 shrink-0 text-[var(--fg-secondary)]" />
          <span className="font-mono">{item.toolName}</span>
          <span className="text-xs font-medium text-[var(--fg-secondary)]">
            {item.requiresApproval ? "실행 요청" : "도구 호출"}
          </span>
        </div>

        {/* 테두리 배지는 승인 대기·자동 실행·오류에만 사용, 나머지는 아이콘+글자 */}
        {isPending ? (
          <span className="inline-flex items-center gap-1 rounded border border-[var(--amber-ink)] bg-[var(--bg-elevated)] px-2 py-0 text-xs font-semibold leading-5 text-[var(--amber-ink)]">
            <IconShieldAlert className="h-3.5 w-3.5 shrink-0" />
            승인 대기
          </span>
        ) : isExecutionFailure ? (
          <span className="inline-flex items-center gap-1 rounded border border-[var(--danger-ink)] bg-[var(--danger-soft)] px-2 py-0 text-xs font-semibold leading-5 text-[var(--danger-ink)]">
            <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {isAuto ? "자동 실행 · 오류" : "실행 오류"}
          </span>
        ) : isAuto ? (
          <span className="inline-flex items-center gap-1 rounded border border-[var(--teal-ink)] bg-[var(--teal-soft)] px-2 py-0 text-xs font-semibold leading-5 text-[var(--teal-ink)]">
            <IconZap className="h-3.5 w-3.5 shrink-0" />
            자동 실행
          </span>
        ) : isApproved ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--teal-ink)]">
            <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
            승인됨 · 실행 완료
          </span>
        ) : isSkipped ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--fg-muted)]">
            <IconCircleOff className="h-3.5 w-3.5 shrink-0" />
            {skipBadgeText}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--danger-ink)]">
            <IconXOctagon className="h-3.5 w-3.5 shrink-0" />
            거절됨 · 실행 차단
          </span>
        )}
      </div>

      {inputRows.length > 0 ? (
        <dl className="mt-2 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          {inputRows.map((row) => (
            <div
              key={row.key}
              className={`rounded bg-[var(--bg-panel)] px-3 py-2 ${
                row.fullWidth ? "sm:col-span-2" : ""
              }`}
            >
              <dt className="text-[var(--fg-muted)]">{row.label}</dt>
              <dd
                className={`mt-1 text-[var(--fg-primary)] ${
                  row.mono ? "font-mono font-semibold" : "font-medium"
                }`}
              >
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 rounded bg-[var(--bg-panel)] px-3 py-2 text-xs text-[var(--fg-muted)]">
          전달된 세부 입력 인자가 없습니다.
        </p>
      )}

      {isPending ? (
        <div className="mt-3 space-y-2">
          <p className="text-xs text-[var(--fg-secondary)]">
            승인 또는 거절을 결정하면 모델이 결과를 받아 이어서 답합니다.
          </p>
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={disabled}
              onClick={() => onDecide("approved", item.callId)}
              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
            >
              <IconCheck className="h-3.5 w-3.5 shrink-0" />
              <span>승인 및 실행</span>
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => onDecide("rejected", item.callId)}
              className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] px-4 py-2 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
            >
              <IconX className="h-3.5 w-3.5 shrink-0" />
              <span>거절</span>
            </button>
          </div>
        </div>
      ) : isSkipped ? (
        <p className="mt-2 text-xs font-medium text-[var(--fg-secondary)]">
          {skipReason === "interrupted"
            ? "스트림 중단으로 인해 이 도구 호출은 실행하지 않았습니다."
            : "반복 한도에 도달하여 이 도구 호출은 실행하지 않았습니다."}
        </p>
      ) : (
        <p className="mt-2 text-xs font-medium text-[var(--fg-secondary)]">
          {isAuto
            ? "승인이 필요 없는 도구라 자동 실행되었습니다."
            : "사용자 결정이 반영되었습니다."}
          {item.decidedAt ? (
            <>
              {" "}
              (시각 <span className="font-tabular">{item.decidedAt}</span>)
            </>
          ) : null}
        </p>
      )}

      {item.result ? (
        <ToolResultSection
          toolName={item.toolName}
          result={item.result}
          isRejected={isRejected}
        />
      ) : null}
    </section>
  );
}
