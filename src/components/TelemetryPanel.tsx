"use client";

import { useState } from "react";
import type { AuditLogEntry, TelemetryEntry } from "@/types/console";
import { AuditLogList } from "./AuditLogList";
import { IconActivity, IconX } from "./Icons";
import {
  formatTelemetryCost,
  getUncachedInputTokens,
  summarizeTotalsByCurrency,
} from "./telemetryFormat";
import { TelemetryTable } from "./TelemetryTable";

interface TelemetryPanelProps {
  entries: TelemetryEntry[];
  activeConversationId: string | null;
  auditLogs: AuditLogEntry[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function TelemetryPanel({
  entries,
  activeConversationId,
  auditLogs,
  mobileOpen,
  onCloseMobile,
}: TelemetryPanelProps) {
  const [scope, setScope] = useState<"current" | "all">("current");

  const visibleEntries =
    scope === "all"
      ? entries
      : activeConversationId
        ? entries.filter((e) => e.conversationId === activeConversationId)
        : [];

  const totalRequests = visibleEntries.length;
  const totalNewInputTokens = visibleEntries.reduce(
    (sum, item) => sum + getUncachedInputTokens(item),
    0
  );
  const totalOutputTokens = visibleEntries.reduce(
    (sum, item) => sum + item.outputTokens,
    0
  );
  const totalCacheReadTokens = visibleEntries.reduce(
    (sum, item) => sum + item.cacheReadTokens,
    0
  );
  const totalCacheWriteTokens = visibleEntries.reduce(
    (sum, item) => sum + item.cacheWriteTokens,
    0
  );
  const avgTtftMs =
    totalRequests > 0
      ? Math.round(
          visibleEntries.reduce((sum, item) => sum + item.ttftMs, 0) /
            totalRequests
        )
      : 0;
  const currencyTotals = summarizeTotalsByCurrency(visibleEntries);

  const panelBody = (
    <div className="flex h-full flex-col bg-[var(--bg-panel)] text-[var(--fg-primary)]">
      {/* 상단 헤더 */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-4 py-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-xs font-bold text-[var(--fg-secondary)]">
            <IconActivity className="h-3.5 w-3.5 shrink-0" />
            <span>요청별 측정 패널</span>
          </h2>
          <p className="mt-1 text-[11px] text-[var(--fg-muted)]">
            통화별 비용 분리 · 무료 등급 모델도 유료 요금 기준 계산
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <div
            role="group"
            aria-label="측정 범위 전환"
            className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={scope === "current"}
              onClick={() => setScope("current")}
              className={`rounded px-2 py-0.5 cursor-pointer ${
                scope === "current"
                  ? "bg-[var(--bg-subtle)] font-semibold text-[var(--fg-primary)]"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
              }`}
            >
              현재 대화
            </button>
            <button
              type="button"
              aria-pressed={scope === "all"}
              onClick={() => setScope("all")}
              className={`rounded px-2 py-0.5 cursor-pointer ${
                scope === "all"
                  ? "bg-[var(--bg-subtle)] font-semibold text-[var(--fg-primary)]"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
              }`}
            >
              전체(<span className="font-tabular">{entries.length}</span>)
            </button>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="측정 패널 닫기"
            className="inline-flex items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[var(--fg-primary)] xl:hidden cursor-pointer"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 중앙 스크롤 영역 (구획 간격 space-y-4 = 16px 통일) */}
      <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
        <section aria-label="요청별 측정 기록">
          <div className="mb-2 flex items-center justify-between text-xs text-[var(--fg-muted)]">
            <span className="font-semibold text-[var(--fg-secondary)]">
              요청별 상세 (겹치지 않는 4종 토큰)
            </span>
            <span>
              <span className="font-tabular">{totalRequests}</span>건 표시 중
            </span>
          </div>
          <TelemetryTable entries={visibleEntries} />
        </section>

        <AuditLogList auditLogs={auditLogs} />
      </div>

      {/* 맨 아래 고정 합계 푸터: 작은 카드 6개 대신 통화별 합계 + 토큰 요약 한 줄 */}
      <footer
        aria-label="측정 합계 요약"
        className="mt-auto border-t border-[var(--border-card)] bg-[var(--bg-elevated)] px-4 py-3 text-xs"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-bold text-[var(--fg-primary)]">
            측정 합계 (<span className="font-tabular">{totalRequests}</span>건)
          </span>
          <span className="text-[11px] text-[var(--fg-muted)]">
            평균 첫 글자{" "}
            <strong className="font-tabular font-semibold text-[var(--fg-secondary)]">
              {avgTtftMs.toLocaleString()}ms
            </strong>
          </span>
        </div>

        {/* 통화별 합계 한 줄 */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[var(--border-hairline)] pt-2">
          {currencyTotals.map((c) => (
            <div
              key={c.currency}
              className="inline-flex items-baseline gap-2 text-xs"
            >
              <span className="text-[var(--fg-secondary)]">
                {c.currency} (<span className="font-tabular">{c.count}</span>건)
              </span>
              <strong className="font-tabular font-bold text-[var(--accent-primary)]">
                {formatTelemetryCost(c.total, c.currency)}
              </strong>
            </div>
          ))}
        </div>

        {/* 토큰 요약 한 줄 */}
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--fg-muted)]">
          <span>
            새 입력{" "}
            <strong className="font-tabular font-semibold text-[var(--fg-primary)]">
              {totalNewInputTokens.toLocaleString()}
            </strong>
          </span>
          <span>
            출력{" "}
            <strong className="font-tabular font-semibold text-[var(--fg-primary)]">
              {totalOutputTokens.toLocaleString()}
            </strong>
          </span>
          <span>
            캐시 읽기{" "}
            <strong className="font-tabular font-semibold text-[var(--teal-ink)]">
              {totalCacheReadTokens.toLocaleString()}
            </strong>
          </span>
          <span>
            캐시 쓰기{" "}
            <strong className="font-tabular font-semibold text-[var(--amber-ink)]">
              {totalCacheWriteTokens.toLocaleString()}
            </strong>
          </span>
        </div>
      </footer>
    </div>
  );

  return (
    <>
      <aside
        aria-label="요청별 측정 사이드바"
        className="hidden xl:block xl:w-[468px] xl:shrink-0 border-l border-[var(--border-hairline)]"
      >
        {panelBody}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex justify-end xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="요청별 측정 서랍"
        >
          <div
            className="fixed inset-0 bg-black/50"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-50 h-full w-[min(97vw,468px)] border-l border-[var(--border-card)] shadow-xl">
            {panelBody}
          </div>
        </div>
      )}
    </>
  );
}
