"use client";

import type { ToolApprovalCardData } from "@/types/console";
import {
  IconCheck,
  IconCheckCircle,
  IconShieldAlert,
  IconWrench,
  IconX,
  IconXOctagon,
} from "./Icons";

interface ToolApprovalCardProps {
  data: ToolApprovalCardData;
  disabled?: boolean;
  onDecide: (decision: "approved" | "rejected") => void;
}

export function ToolApprovalCard({
  data,
  disabled,
  onDecide,
}: ToolApprovalCardProps) {
  const isPending = data.decision === "pending";
  const isApproved = data.decision === "approved";

  const containerStyle = isPending
    ? "border-2 border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)]"
    : isApproved
      ? "border-2 border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)]"
      : "border-2 border-double border-[var(--danger-ink)] bg-[var(--danger-soft)]";

  return (
    <section
      aria-label={`${data.toolName} 실행 승인 요청 카드`}
      className={`mt-3 rounded-md p-3.5 text-sm ${containerStyle}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-hairline)] pb-2">
        <div className="flex items-center gap-2 font-semibold text-[var(--fg-primary)]">
          <IconWrench className="h-4 w-4 shrink-0" />
          <span className="font-mono">{data.toolName}</span>
          <span>실행 요청</span>
        </div>

        {isPending ? (
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-dashed border-[var(--amber-ink)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-semibold text-[var(--amber-ink)]">
            <IconShieldAlert className="h-3.5 w-3.5 shrink-0" />
            승인 대기
          </span>
        ) : isApproved ? (
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-solid border-[var(--teal-ink)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-semibold text-[var(--teal-ink)]">
            <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
            승인됨 · 실행 완료
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-double border-[var(--danger-ink)] bg-[var(--bg-elevated)] px-2 py-0.5 text-xs font-semibold text-[var(--danger-ink)]">
            <IconXOctagon className="h-3.5 w-3.5 shrink-0" />
            거절됨 · 실행 차단
          </span>
        )}
      </div>

      <dl className="mt-2.5 grid grid-cols-1 gap-1.5 text-xs sm:grid-cols-2">
        <div className="rounded-[4px] bg-[var(--bg-elevated)] px-2.5 py-1.5">
          <dt className="text-[var(--fg-muted)]">대상 서비스 식별자</dt>
          <dd className="mt-0.5 font-mono font-semibold text-[var(--fg-primary)]">
            {String(data.input.serviceId)}
          </dd>
        </div>
        <div className="rounded-[4px] bg-[var(--bg-elevated)] px-2.5 py-1.5">
          <dt className="text-[var(--fg-muted)]">안전 유예 시간</dt>
          <dd className="mt-0.5 font-tabular font-semibold text-[var(--fg-primary)]">
            {String(data.input.graceSeconds)}초 드레인 후 재기동
          </dd>
        </div>
        <div className="rounded-[4px] bg-[var(--bg-elevated)] px-2.5 py-1.5 sm:col-span-2">
          <dt className="text-[var(--fg-muted)]">요청 사유</dt>
          <dd className="mt-0.5 text-[var(--fg-primary)]">{String(data.input.reason)}</dd>
        </div>
      </dl>

      {isPending ? (
        <div className="mt-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => onDecide("approved")}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
          >
            <IconCheck className="h-3.5 w-3.5 shrink-0" />
            <span>승인 및 실행</span>
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onDecide("rejected")}
            className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 cursor-pointer"
          >
            <IconX className="h-3.5 w-3.5 shrink-0" />
            <span>거절</span>
          </button>
        </div>
      ) : (
        <p className="mt-2.5 text-xs font-medium text-[var(--fg-secondary)]">
          처리 시각 <span className="font-tabular">{data.decidedAt}</span> · 결과가
          채팅 기록과 우측 감사 로그에 함께 저장되었습니다.
        </p>
      )}
    </section>
  );
}
