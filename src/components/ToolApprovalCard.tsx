"use client";

import { getProviderInfo } from "@/core";
import type {
  ToolApprovalCardData,
  ToolCallState,
  ToolSkipReason,
} from "@/types/console";
import {
  IconAlertTriangle,
  IconCheck,
  IconCheckCircle,
  IconCircleOff,
  IconKey,
  IconRotateCcw,
  IconShieldAlert,
  IconWrench,
  IconX,
  IconXOctagon,
  IconZap,
} from "./Icons";
import { ToolInputList } from "./ToolInputList";
import { ToolResultSection } from "./ToolResultSection";

interface ToolApprovalCardProps {
  call?: ToolCallState;
  data?: ToolApprovalCardData;
  disabled?: boolean;
  skipReason?: ToolSkipReason;
  blockedProviderId?: string;
  onOpenSettings?: () => void;
  onDecide: (decision: "approved" | "rejected", callId?: string) => void;
}

function resolveCallState(
  call?: ToolCallState,
  data?: ToolApprovalCardData,
  fallbackSkipReason?: ToolSkipReason
): ToolCallState {
  if (call) return call;
  const isLegacyExpired =
    data?.decision === "rejected" && fallbackSkipReason === "expired";
  return {
    callId: data?.callId ?? data?.id ?? "tool-call",
    toolName: data?.toolName ?? "unknown_tool",
    input: data?.input ?? {},
    requiresApproval: true,
    status: isLegacyExpired ? "skipped" : (data?.decision ?? "pending"),
    skipReason: isLegacyExpired ? "expired" : undefined,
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
  skipReason,
  blockedProviderId,
  onOpenSettings,
  onDecide,
}: ToolApprovalCardProps) {
  const item = resolveCallState(call, data, skipReason);

  const isPending = item.status === "pending";
  const isAuto = item.status === "auto";
  const isApproved = item.status === "approved";
  const isRejected = item.status === "rejected";
  const isSkipped = item.status === "skipped";
  const effectiveSkipReason: ToolSkipReason =
    item.skipReason ?? skipReason ?? "limit";
  const isExpired = isSkipped && effectiveSkipReason === "expired";
  const isExecutionFailure =
    Boolean(item.result?.isError) && !isRejected && !isSkipped;

  const isBlockedByKey = isPending && Boolean(blockedProviderId);
  const blockedProviderName = blockedProviderId
    ? getProviderInfo(blockedProviderId).name
    : null;

  /* 점선 테두리는 승인 대기 카드에만 사용 */
  const containerStyle = isPending
    ? "border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)]"
    : isRejected || isExecutionFailure
      ? "border border-[var(--danger-ink)] bg-[var(--bg-elevated)]"
      : isExpired
        ? "border border-[var(--amber-ink)] bg-[var(--bg-elevated)]"
        : "border border-[var(--border-card)] bg-[var(--bg-elevated)]";

  const skipBadgeText =
    effectiveSkipReason === "expired"
      ? "새로 고침으로 만료됨"
      : effectiveSkipReason === "aborted"
        ? "실행 안 함(중단)"
        : "실행 안 함(한도)";

  return (
    <section
      aria-label={`${item.toolName} 도구 호출 카드`}
      className={`mt-2 rounded-md p-3 text-sm ${containerStyle}`}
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
        ) : isExpired ? (
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--amber-ink)]">
            <IconRotateCcw className="h-3.5 w-3.5 shrink-0" />
            {skipBadgeText}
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

      <ToolInputList input={item.input} />

      {isPending ? (
        <div className="mt-3 space-y-2">
          {isBlockedByKey && blockedProviderName ? (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] px-3 py-2 text-xs text-[var(--fg-primary)]"
            >
              <span className="inline-flex items-center gap-2 font-medium text-[var(--amber-ink)]">
                <IconKey className="h-3.5 w-3.5 shrink-0" />
                <span>
                  {blockedProviderName} 키가 없습니다. 키를 다시 넣으면 결정할 수
                  있습니다.
                </span>
              </span>
              {onOpenSettings ? (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <IconKey className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
                  <span>API 키 설정 열기</span>
                </button>
              ) : null}
            </div>
          ) : (
            <p className="text-xs text-[var(--fg-secondary)]">
              승인 또는 거절을 결정하면 모델이 결과를 받아 이어서 답합니다.
            </p>
          )}
          <div className="flex flex-col items-stretch gap-2 sm:flex-row sm:items-center">
            <button
              type="button"
              disabled={disabled || isBlockedByKey}
              onClick={() => onDecide("approved", item.callId)}
              className="inline-flex min-h-8 items-center justify-center gap-2 rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <IconCheck className="h-3.5 w-3.5 shrink-0" />
              <span>승인 및 실행</span>
            </button>
            <button
              type="button"
              disabled={disabled || isBlockedByKey}
              onClick={() => onDecide("rejected", item.callId)}
              className="inline-flex min-h-8 items-center justify-center gap-2 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] px-4 py-1.5 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <IconX className="h-3.5 w-3.5 shrink-0" />
              <span>거절</span>
            </button>
          </div>
        </div>
      ) : isSkipped ? (
        <p className="mt-2 text-xs font-medium text-[var(--fg-secondary)]">
          {effectiveSkipReason === "expired"
            ? "응답을 다 받기 전에 새로 고쳐 이어 갈 수 없는 호출입니다. 같은 요청을 다시 보내면 됩니다."
            : effectiveSkipReason === "aborted"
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
