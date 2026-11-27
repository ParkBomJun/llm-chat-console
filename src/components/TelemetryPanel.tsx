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
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3 py-2.5">
        <div className="min-w-0">
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase text-[var(--fg-secondary)]">
            <IconActivity className="h-3.5 w-3.5 shrink-0" />
            <span>요청별 측정 패널</span>
          </h2>
          <p className="mt-0.5 text-[10px] sm:text-[11px] text-[var(--fg-muted)]">
            통화별 비용 분리 · 무료 등급 모델도 유료 요금 기준 계산
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="측정 범위 전환"
            className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-0.5 text-[11px]"
          >
            <button
              type="button"
              aria-pressed={scope === "current"}
              onClick={() => setScope("current")}
              className={`rounded-[4px] px-2 py-0.5 cursor-pointer ${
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
              className={`rounded-[4px] px-2 py-0.5 cursor-pointer ${
                scope === "all"
                  ? "bg-[var(--bg-subtle)] font-semibold text-[var(--fg-primary)]"
                  : "text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
              }`}
            >
              전체({entries.length})
            </button>
          </div>

          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="측정 패널 닫기"
            className="inline-flex xl:hidden items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[var(--fg-primary)] cursor-pointer"
          >
            <IconX className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* 중앙 스크롤 영역 */}
      <div className="flex-1 overflow-y-auto p-2 sm:p-3 space-y-4">
        <section aria-label="요청별 측정 기록">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
            <span className="font-semibold text-[var(--fg-secondary)]">
              요청별 상세 (겹치지 않는 4종 토큰)
            </span>
            <span className="font-tabular">{totalRequests}건 표시 중</span>
          </div>
          <TelemetryTable entries={visibleEntries} />
        </section>

        <AuditLogList auditLogs={auditLogs} />
      </div>

      {/* 맨 아래 고정 합계 푸터 (통화별 합계 분리) */}
      <footer
        aria-label="측정 합계 요약"
        className="mt-auto border-t-2 border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2.5"
      >
        <div className="flex items-center justify-between text-xs font-bold text-[var(--fg-primary)]">
          <span>측정 합계 ({totalRequests}건)</span>
          <span className="font-tabular text-[11px] text-[var(--fg-secondary)]">
            평균 첫 글자 {avgTtftMs.toLocaleString()}ms
          </span>
        </div>

        <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[11px]">
          {currencyTotals.map((c) => (
            <div
              key={c.currency}
              className="flex items-center justify-between gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2 py-1.5"
            >
              <span className="font-mono text-[10px] font-semibold text-[var(--fg-secondary)]">
                {c.currency} ({c.count}건)
              </span>
              <span className="font-tabular font-bold text-[var(--accent-primary)]">
                {formatTelemetryCost(c.total, c.currency)}
              </span>
            </div>
          ))}
        </div>

        <dl className="mt-1.5 grid grid-cols-4 gap-1 text-[10px]">
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-1">
            <dt className="text-[var(--fg-muted)]">새 입력</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--fg-primary)]">
              {totalNewInputTokens.toLocaleString()}
            </dd>
          </div>
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-1">
            <dt className="text-[var(--fg-muted)]">출력</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--fg-primary)]">
              {totalOutputTokens.toLocaleString()}
            </dd>
          </div>
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-1">
            <dt className="text-[var(--fg-muted)]">캐시 읽기</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--teal-ink)]">
              {totalCacheReadTokens.toLocaleString()}
            </dd>
          </div>
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-1">
            <dt className="text-[var(--fg-muted)]">캐시 쓰기</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--amber-ink)]">
              {totalCacheWriteTokens.toLocaleString()}
            </dd>
          </div>
        </dl>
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
          <div className="relative z-50 h-full w-[min(97vw,468px)] border-l border-[var(--border-strong)] shadow-xl">
            {panelBody}
          </div>
        </div>
      )}
    </>
  );
}
