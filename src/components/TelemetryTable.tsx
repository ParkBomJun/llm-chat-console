"use client";

import type { TelemetryEntry } from "@/types/console";
import { IconAlertTriangle, IconPlus, IconZap } from "./Icons";
import { formatTelemetryCost } from "./telemetryFormat";

interface TelemetryTableProps {
  entries: readonly TelemetryEntry[];
}

/** 요청별 1행 상세 측정표 (입력·출력·캐시 읽기·캐시 쓰기·비용·첫 글자) */
export function TelemetryTable({ entries }: TelemetryTableProps) {
  if (entries.length === 0) {
    return (
      <div className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 text-center text-xs text-[var(--fg-muted)]">
        표시할 요청 측정 기록이 없습니다. 메시지를 보내면 요청마다 한 줄씩
        기록됩니다.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
      <table className="w-full min-w-[400px] border-collapse text-left text-[11px]">
        <thead>
          <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap">
              모델
            </th>
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap text-right">
              입력
            </th>
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap text-right">
              출력
            </th>
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap text-right">
              캐시 읽기
            </th>
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap text-right">
              캐시 쓰기
            </th>
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap text-right">
              비용
            </th>
            <th className="px-1.5 py-1.5 font-semibold whitespace-nowrap text-right">
              첫 글자
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-hairline)]">
          {entries.map((row, idx) => (
            <tr
              key={row.id}
              className="hover:bg-[var(--bg-subtle)]/60 transition-colors"
            >
              <td className="px-1.5 py-2 whitespace-nowrap">
                <div className="inline-flex items-center gap-1 font-tabular font-semibold text-[var(--fg-primary)]">
                  {row.outcome === "error" ? (
                    <IconAlertTriangle
                      className="h-3 w-3 shrink-0 text-[var(--danger-ink)]"
                      aria-hidden="false"
                      aria-label="오류 요청"
                    />
                  ) : (
                    <span className="text-[10px] text-[var(--fg-muted)]">
                      #{idx + 1}
                    </span>
                  )}
                  <span>{row.modelId}</span>
                </div>
              </td>
              <td className="px-1.5 py-2 whitespace-nowrap text-right font-tabular text-[var(--fg-primary)]">
                {row.inputTokens.toLocaleString()}
              </td>
              <td className="px-1.5 py-2 whitespace-nowrap text-right font-tabular text-[var(--fg-primary)]">
                {row.outputTokens.toLocaleString()}
              </td>
              <td className="px-1.5 py-2 whitespace-nowrap text-right font-tabular">
                {row.cacheReadTokens > 0 ? (
                  <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1 py-0.5 text-[10px] font-semibold text-[var(--teal-ink)]">
                    <IconZap className="h-2.5 w-2.5 shrink-0" />
                    {row.cacheReadTokens.toLocaleString()}
                  </span>
                ) : (
                  <span className="text-[var(--fg-muted)]">0</span>
                )}
              </td>
              <td className="px-1.5 py-2 whitespace-nowrap text-right font-tabular">
                {row.cacheWriteTokens > 0 ? (
                  <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)] px-1 py-0.5 text-[10px] font-semibold text-[var(--amber-ink)]">
                    <IconPlus className="h-2.5 w-2.5 shrink-0" />
                    {row.cacheWriteTokens.toLocaleString()}
                  </span>
                ) : (
                  <span className="text-[var(--fg-muted)]">0</span>
                )}
              </td>
              <td className="px-1.5 py-2 whitespace-nowrap text-right font-tabular font-medium text-[var(--fg-primary)]">
                {formatTelemetryCost(row.costCu, row.currency)}
              </td>
              <td className="px-1.5 py-2 whitespace-nowrap text-right font-tabular text-[var(--fg-secondary)]">
                {row.ttftMs.toLocaleString()}ms
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
