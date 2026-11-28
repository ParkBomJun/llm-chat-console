"use client";

import type { TelemetryEntry } from "@/types/console";
import { IconAlertTriangle } from "./Icons";
import { formatTelemetryCost, summarizePanelTelemetry } from "./telemetryFormat";

interface TelemetrySummaryFooterProps {
  visibleEntries: readonly TelemetryEntry[];
}

/** 측정 패널 하단 합계 푸터 (알 수 없는 요청·일부 수신 요청 구분 및 통화별 합계) */
export function TelemetrySummaryFooter({
  visibleEntries,
}: TelemetrySummaryFooterProps) {
  const { totals, currencies, avgTtftMs } =
    summarizePanelTelemetry(visibleEntries);

  return (
    <footer
      aria-label="측정 합계 요약"
      className="mt-auto border-t border-[var(--border-card)] bg-[var(--bg-elevated)] px-4 py-3 text-xs"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[var(--fg-primary)]">
          측정 합계 (<span className="font-tabular">{totals.requestCount}</span>건)
        </span>
        <span className="text-[11px] text-[var(--fg-muted)]">
          평균 첫 글자{" "}
          <strong className="font-tabular font-semibold text-[var(--fg-secondary)]">
            {avgTtftMs !== null ? `${avgTtftMs.toLocaleString()}ms` : "—"}
          </strong>
        </span>
      </div>

      {totals.unknownUsageCount > 0 || totals.partialUsageCount > 0 ? (
        <p
          role="status"
          className="mt-2 flex items-start gap-1 border-t border-[var(--border-hairline)] pt-2 text-[11px] leading-snug text-[var(--amber-ink)]"
        >
          <IconAlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            {totals.unknownUsageCount > 0 ? (
              <>
                <strong>
                  사용량을 알 수 없는 요청{" "}
                  <span className="font-tabular">{totals.unknownUsageCount}</span>건
                </strong>
                (합계 제외)
              </>
            ) : null}
            {totals.unknownUsageCount > 0 && totals.partialUsageCount > 0
              ? " · "
              : null}
            {totals.partialUsageCount > 0 ? (
              <strong>
                일부만 받은 요청{" "}
                <span className="font-tabular">{totals.partialUsageCount}</span>건
              </strong>
            ) : null}
            {" — "}실제 청구액은 더 클 수 있습니다.
          </span>
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[var(--border-hairline)] pt-2">
        {currencies.map((c) => {
          const allUnknown =
            c.requestCount > 0 && c.requestCount === c.unknownUsageCount;
          const hasPartialInCurrency = visibleEntries.some(
            (e) => e.currency === c.currency && e.usageStatus === "partial"
          );
          return (
            <div
              key={c.currency}
              className="inline-flex items-baseline gap-2 text-xs"
            >
              <span className="text-[var(--fg-secondary)]">
                {c.currency} (
                <span className="font-tabular">{c.requestCount}</span>건
                {c.unknownUsageCount > 0 ? (
                  <>
                    {" "}· 알 수 없음{" "}
                    <span className="font-tabular">{c.unknownUsageCount}</span>건
                  </>
                ) : null}
                )
              </span>
              {allUnknown ? (
                <strong className="font-semibold text-[var(--fg-muted)]">
                  알 수 없음
                </strong>
              ) : (
                <strong className="font-tabular font-bold text-[var(--accent-primary)]">
                  {formatTelemetryCost(c.cost, c.currency)}
                  {c.unknownUsageCount > 0 || hasPartialInCurrency ? "+" : ""}
                </strong>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border-hairline)] pt-2 text-[11px] text-[var(--fg-muted)]">
        <span>
          새 입력{" "}
          <strong className="font-tabular font-semibold text-[var(--fg-primary)]">
            {totals.newInputTokens.toLocaleString()}
          </strong>
        </span>
        <span>
          출력{" "}
          <strong className="font-tabular font-semibold text-[var(--fg-primary)]">
            {totals.outputTokens.toLocaleString()}
          </strong>
        </span>
        <span>
          캐시 읽기{" "}
          <strong className="font-tabular font-semibold text-[var(--teal-ink)]">
            {totals.cacheReadTokens.toLocaleString()}
          </strong>
        </span>
        <span>
          캐시 쓰기{" "}
          <strong className="font-tabular font-semibold text-[var(--amber-ink)]">
            {totals.cacheWriteTokens.toLocaleString()}
          </strong>
        </span>
      </div>
    </footer>
  );
}
