"use client";

import { useState } from "react";
import type { AuditLogEntry, TelemetryEntry } from "@/types/console";
import {
  IconActivity,
  IconAlertTriangle,
  IconCheckCircle,
  IconCircleOff,
  IconClipboardList,
  IconX,
  IconXOctagon,
  IconZap,
} from "./Icons";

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
  const totalInputTokens = visibleEntries.reduce(
    (sum, item) => sum + item.inputTokens,
    0
  );
  const totalOutputTokens = visibleEntries.reduce(
    (sum, item) => sum + item.outputTokens,
    0
  );
  const cacheHitCount = visibleEntries.filter((item) => item.cacheReused).length;
  const totalCostCu =
    Math.round(
      visibleEntries.reduce((sum, item) => sum + item.costCu, 0) * 100
    ) / 100;
  const avgTtftMs =
    totalRequests > 0
      ? Math.round(
          visibleEntries.reduce((sum, item) => sum + item.ttftMs, 0) /
            totalRequests
        )
      : 0;

  const panelBody = (
    <div className="flex h-full flex-col bg-[var(--bg-panel)] text-[var(--fg-primary)]">
      {/* 상단 헤더 */}
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5 py-3">
        <div>
          <h2 className="flex items-center gap-1.5 text-xs font-bold tracking-wider uppercase text-[var(--fg-secondary)]">
            <IconActivity className="h-3.5 w-3.5 shrink-0" />
            <span>요청별 측정 패널</span>
          </h2>
          <p className="mt-0.5 text-[11px] text-[var(--fg-muted)]">
            가상 연산 단위(CU) 기준 · 실제 과금 아님
          </p>
        </div>

        <div className="flex items-center gap-1.5">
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

      {/* 중앙 스크롤 영역: 요청별 한 줄 측정표 + 도구 감사 로그 */}
      <div className="flex-1 overflow-y-auto p-3 space-y-4">
        <section aria-label="요청별 측정 기록">
          <div className="mb-1.5 flex items-center justify-between text-[11px] text-[var(--fg-muted)]">
            <span className="font-semibold text-[var(--fg-secondary)]">
              요청별 상세 (1요청 1행)
            </span>
            <span className="font-tabular">{totalRequests}건 표시 중</span>
          </div>

          {visibleEntries.length === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-4 text-center text-xs text-[var(--fg-muted)]">
              표시할 요청 측정 기록이 없습니다. 메시지를 보내면 요청마다 한 줄씩
              기록됩니다.
            </div>
          ) : (
            <div className="overflow-x-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)]">
              <table className="w-full min-w-[390px] border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--fg-secondary)]">
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">
                      모델
                    </th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap text-right">
                      입·출력 토큰
                    </th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap">
                      캐시
                    </th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap text-right">
                      비용(CU)
                    </th>
                    <th className="px-2 py-1.5 font-semibold whitespace-nowrap text-right">
                      첫 글자
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {visibleEntries.map((row, idx) => (
                    <tr
                      key={row.id}
                      className="hover:bg-[var(--bg-subtle)]/60 transition-colors"
                    >
                      <td className="px-2 py-2 whitespace-nowrap">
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
                      <td className="px-2 py-2 whitespace-nowrap text-right font-tabular text-[var(--fg-primary)]">
                        {row.inputTokens.toLocaleString()} /{" "}
                        {row.outputTokens.toLocaleString()}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap">
                        {row.cacheReused ? (
                          <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--teal-ink)]">
                            <IconZap className="h-2.5 w-2.5 shrink-0" />
                            재사용
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-0.5 rounded-[3px] border border-dashed border-[var(--border-strong)] bg-transparent px-1.5 py-0.5 text-[10px] text-[var(--fg-muted)]">
                            <IconCircleOff className="h-2.5 w-2.5 shrink-0" />
                            미사용
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-right font-tabular font-medium text-[var(--fg-primary)]">
                        {row.costCu.toFixed(2)}
                      </td>
                      <td className="px-2 py-2 whitespace-nowrap text-right font-tabular text-[var(--fg-secondary)]">
                        {row.ttftMs.toLocaleString()}ms
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 도구 승인 감사 로그 */}
        <section aria-label="도구 실행 감사 로그">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-[var(--fg-secondary)]">
              <IconClipboardList className="h-3.5 w-3.5 shrink-0" />
              도구 실행 감사 로그
            </span>
            <span className="font-tabular text-[var(--fg-muted)]">
              {auditLogs.length}건
            </span>
          </div>

          {auditLogs.length === 0 ? (
            <div className="rounded-md border border-dashed border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 text-[11px] text-[var(--fg-muted)]">
              아직 기록된 승인·거절 이력이 없습니다. 채팅 내{" "}
              <code className="font-mono">restart_service</code> 카드에서 버튼을
              누르면 이곳에 즉시 기록됩니다.
            </div>
          ) : (
            <ul className="space-y-1.5" aria-label="감사 로그 목록">
              {auditLogs.map((log) => {
                const approved = log.decision === "approved";
                return (
                  <li
                    key={log.id}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-semibold text-[var(--fg-primary)]">
                        {log.toolName} · {log.serviceId}
                      </span>
                      {approved ? (
                        <span className="inline-flex items-center gap-1 rounded-[3px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--teal-ink)]">
                          <IconCheckCircle className="h-3 w-3 shrink-0" />
                          승인됨
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-[3px] border border-double border-[var(--danger-ink)] bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--danger-ink)]">
                          <IconXOctagon className="h-3 w-3 shrink-0" />
                          거절됨
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[var(--fg-secondary)]">
                      {log.note}
                    </p>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-[var(--fg-muted)] font-tabular">
                      <span className="truncate max-w-[180px]">
                        {log.conversationTitle} ({log.modelId})
                      </span>
                      <span>{log.timestamp}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* 맨 아래 고정 합계 푸터 */}
      <footer
        aria-label="측정 합계 요약"
        className="mt-auto border-t-2 border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 py-3"
      >
        <div className="flex items-center justify-between text-xs font-bold text-[var(--fg-primary)]">
          <span>측정 합계 ({totalRequests}건)</span>
          <span className="font-tabular text-sm text-[var(--accent-primary)]">
            총 {totalCostCu.toFixed(2)} CU
          </span>
        </div>

        <dl className="mt-2 grid grid-cols-3 gap-1.5 text-[11px]">
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5">
            <dt className="text-[var(--fg-muted)]">입·출력 합계</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--fg-primary)]">
              {totalInputTokens.toLocaleString()} /{" "}
              {totalOutputTokens.toLocaleString()}
            </dd>
          </div>
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5">
            <dt className="text-[var(--fg-muted)]">캐시 재사용</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--fg-primary)]">
              {cacheHitCount} / {totalRequests}건
            </dd>
          </div>
          <div className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5">
            <dt className="text-[var(--fg-muted)]">평균 첫 글자</dt>
            <dd className="mt-0.5 font-tabular font-semibold text-[var(--fg-primary)]">
              {avgTtftMs.toLocaleString()}ms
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
        className="hidden xl:block xl:w-[430px] xl:shrink-0 border-l border-[var(--border-hairline)]"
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
          <div className="relative z-50 h-full w-[min(94vw,430px)] border-l border-[var(--border-strong)] shadow-xl">
            {panelBody}
          </div>
        </div>
      )}
    </>
  );
}
