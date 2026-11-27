"use client";

import type { AuditLogEntry } from "@/types/console";
import {
  IconCheckCircle,
  IconClipboardList,
  IconXOctagon,
  IconZap,
} from "./Icons";

interface AuditLogListProps {
  auditLogs: AuditLogEntry[];
}

/** 도구 실행 감사 로그 (자동 실행 · 승인됨 · 거절됨 구분) */
export function AuditLogList({ auditLogs }: AuditLogListProps) {
  return (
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
          아직 기록된 도구 실행 이력이 없습니다. 조회 도구의 자동 실행이나{" "}
          <code className="font-mono">restart_service</code> 승인·거절 결과가
          이곳에 즉시 기록됩니다.
        </div>
      ) : (
        <ul className="space-y-1.5" aria-label="감사 로그 목록">
          {auditLogs.map((log) => {
            const isAuto = log.resolution === "auto";
            const isApproved = log.resolution === "approved";
            return (
              <li
                key={log.id}
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-semibold text-[var(--fg-primary)] truncate">
                    {log.toolName}
                    {log.target ? ` · ${log.target}` : ""}
                  </span>

                  {isAuto ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--teal-ink)]">
                      <IconZap className="h-3 w-3 shrink-0" />
                      자동 실행
                    </span>
                  ) : isApproved ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--teal-ink)]">
                      <IconCheckCircle className="h-3 w-3 shrink-0" />
                      승인됨
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-[3px] border border-double border-[var(--danger-ink)] bg-[var(--danger-soft)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--danger-ink)]">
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
  );
}
