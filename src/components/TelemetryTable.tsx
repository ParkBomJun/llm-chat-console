"use client";

import { isUsageUnknown } from "@/hooks/telemetrySummary";
import type { TelemetryEntry } from "@/types/console";
import { IconAlertTriangle, IconCircleOff, IconZap } from "./Icons";
import {
  formatTelemetryCost,
  getUncachedInputTokens,
  hasFreeTierPricing,
} from "./telemetryFormat";

interface TelemetryTableProps {
  entries: readonly TelemetryEntry[];
}

function UnknownCell() {
  return (
    <span
      title="알 수 없음"
      aria-label="알 수 없음"
      className="font-sans font-normal text-[var(--fg-muted)]"
    >
      <span className="hidden sm:inline">알 수 없음</span>
      <span className="sm:hidden">—</span>
    </span>
  );
}

/**
 * 요청별 상세 측정표.
 * 행 구분은 가는 선(divide-y)만 쓰고, 중단·미상·일부 수신 행을 구분해 표시한다.
 */
export function TelemetryTable({ entries }: TelemetryTableProps) {
  if (entries.length === 0) {
    return (
      <div className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-4 text-center text-xs text-[var(--fg-muted)]">
        표시할 요청 측정 기록이 없습니다. 메시지를 보내면 요청마다 한 줄씩
        기록됩니다.
      </div>
    );
  }

  return (
    <div className="w-full overflow-hidden border-y border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
      <table className="w-full table-auto border-collapse text-left text-[10px] sm:text-[11px]">
        <thead>
          <tr className="border-b border-[var(--border-hairline)] text-[var(--fg-secondary)]">
            <th className="px-1 py-2 font-semibold whitespace-nowrap">모델</th>
            <th className="px-1 py-2 font-semibold whitespace-nowrap text-right">
              새 입력
            </th>
            <th className="px-1 py-2 font-semibold whitespace-nowrap text-right">
              출력
            </th>
            <th className="px-1 py-2 font-semibold whitespace-nowrap text-right">
              캐시읽기
            </th>
            <th className="px-1 py-2 font-semibold whitespace-nowrap text-right">
              캐시쓰기
            </th>
            <th className="px-1 py-2 font-semibold whitespace-nowrap text-right">
              비용
            </th>
            <th className="px-1 py-2 font-semibold whitespace-nowrap text-right">
              첫글자
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-hairline)]">
          {entries.map((row, idx) => {
            const unknown = isUsageUnknown(row);
            const partial = row.usageStatus === "partial";
            const partialSuffix = partial ? "+" : "";
            const partialTitle = partial ? "받은 데까지의 값" : undefined;
            const newInput = getUncachedInputTokens(row);
            const freeTier = hasFreeTierPricing(row.modelId);
            const abortedBeforeFirstToken =
              row.outcome === "aborted" && row.ttftMs === 0;

            return (
              <tr
                key={row.id}
                className="hover:bg-[var(--bg-subtle)]/50 transition-colors"
              >
                <td className="max-w-[78px] px-1 py-2 align-top sm:max-w-[112px]">
                  <div className="flex flex-col items-start gap-0.5 leading-tight">
                    <div className="flex items-start gap-1 text-[var(--fg-primary)] break-all">
                      {row.outcome === "error" ? (
                        <IconAlertTriangle
                          className="mt-0.5 h-3 w-3 shrink-0 text-[var(--danger-ink)]"
                          aria-hidden="false"
                          aria-label="오류 요청"
                        />
                      ) : row.outcome === "aborted" ? (
                        <IconCircleOff
                          className="mt-0.5 h-3 w-3 shrink-0 text-[var(--amber-ink)]"
                          aria-hidden="false"
                          aria-label="중단된 요청"
                        />
                      ) : (
                        <span className="shrink-0 font-tabular text-[10px] text-[var(--fg-muted)]">
                          #{idx + 1}
                        </span>
                      )}
                      <span className="font-mono font-semibold">
                        {row.modelId}
                      </span>
                    </div>
                    {row.outcome === "aborted" ? (
                      <span className="text-[10px] font-semibold text-[var(--amber-ink)]">
                        중단
                      </span>
                    ) : row.outcome === "error" ? (
                      <span className="text-[10px] font-semibold text-[var(--danger-ink)]">
                        오류
                      </span>
                    ) : null}
                  </div>
                </td>

                <td
                  title={partialTitle}
                  className="px-1 py-2 align-top whitespace-nowrap text-right font-tabular text-[var(--fg-primary)]"
                >
                  {unknown ? (
                    <UnknownCell />
                  ) : (
                    `${newInput.toLocaleString()}${partialSuffix}`
                  )}
                </td>

                <td
                  title={partialTitle}
                  className="px-1 py-2 align-top whitespace-nowrap text-right font-tabular text-[var(--fg-primary)]"
                >
                  {unknown ? (
                    <UnknownCell />
                  ) : (
                    `${row.outputTokens.toLocaleString()}${partialSuffix}`
                  )}
                </td>

                <td
                  title={partialTitle}
                  className="px-1 py-2 align-top whitespace-nowrap text-right font-tabular"
                >
                  {unknown ? (
                    <UnknownCell />
                  ) : row.cacheReadTokens > 0 ? (
                    <span className="inline-flex items-center justify-end gap-1 font-semibold text-[var(--teal-ink)]">
                      <IconZap className="h-3 w-3 shrink-0" />
                      {row.cacheReadTokens.toLocaleString()}
                      {partialSuffix}
                    </span>
                  ) : (
                    <span className="text-[var(--fg-muted)]">0</span>
                  )}
                </td>

                <td
                  title={partialTitle}
                  className="px-1 py-2 align-top whitespace-nowrap text-right font-tabular"
                >
                  {unknown ? (
                    <UnknownCell />
                  ) : row.cacheWriteTokens > 0 ? (
                    <span className="font-semibold text-[var(--amber-ink)]">
                      +{row.cacheWriteTokens.toLocaleString()}
                      {partialSuffix}
                    </span>
                  ) : (
                    <span className="text-[var(--fg-muted)]">0</span>
                  )}
                </td>

                <td className="px-1 py-2 align-top text-right">
                  <div className="flex flex-col items-end leading-tight">
                    {unknown ? (
                      <span
                        title="사용량을 받지 못해 알 수 없음"
                        className="whitespace-nowrap font-sans font-medium text-[var(--fg-muted)]"
                      >
                        알 수 없음
                      </span>
                    ) : (
                      <span
                        title={partialTitle}
                        className="whitespace-nowrap font-tabular font-semibold text-[var(--fg-primary)]"
                      >
                        {formatTelemetryCost(row.costCu, row.currency)}
                        {partialSuffix}
                      </span>
                    )}
                    {partial ? (
                      <span
                        title="받은 데까지의 값"
                        className="mt-0.5 whitespace-nowrap text-[10px] font-medium text-[var(--amber-ink)]"
                      >
                        일부만 수신
                      </span>
                    ) : null}
                    {freeTier && !unknown ? (
                      <span className="mt-0.5 whitespace-nowrap text-[10px] font-medium text-[var(--amber-ink)]">
                        유료 요금 기준
                      </span>
                    ) : null}
                  </div>
                </td>

                <td className="px-1 py-2 align-top whitespace-nowrap text-right font-tabular text-[var(--fg-secondary)]">
                  {abortedBeforeFirstToken ? (
                    <span
                      title="첫 글자 수신 전 중단됨"
                      aria-label="첫 글자 수신 전 중단됨"
                      className="text-[var(--fg-muted)]"
                    >
                      —
                    </span>
                  ) : (
                    `${row.ttftMs.toLocaleString()}ms`
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
