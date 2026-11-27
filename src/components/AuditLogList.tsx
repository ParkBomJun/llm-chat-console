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

/** 도구 실행 감사 로그 (자동 실행만 상태 배지, 승인·거절은 아이콘+글자) */
export function AuditLogList({ auditLogs }: AuditLogListProps) {
  return (
    <section aria-label="도구 실행 감사 로그">
      <div className="mb-2 flex items-center justify-between text-xs">
        <span className="inline-flex items-center gap-2 font-semibold text-[var(--fg-secondary)]">
          <IconClipboardList className="h-3.5 w-3.5 shrink-0" />
          도구 실행 감사 로그
        </span>
        <span className="text-[var(--fg-muted)]">
          <span className="font-tabular">{auditLogs.length}</span>건
        </span>
      </div>

      {auditLogs.length === 0 ? (
        <div className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--fg-muted)]">
          아직 기록된 도구 실행 이력이 없습니다. 조회 도구의 자동 실행이나{" "}
          <code className="font-mono">restart_service</code> 승인·거절 결과가
          이곳에 즉시 기록됩니다.
        </div>
      ) : (
        <ul className="space-y-2" aria-label="감사 로그 목록">
          {auditLogs.map((log) => {
            const isAuto = log.resolution === "auto";
            const isApproved = log.resolution === "approved";
            return (
              <li
                key={log.id}
                className="rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-[var(--fg-primary)]">
                    <span className="font-mono">{log.toolName}</span>
                    {log.target ? (
                      <>
                        {" "}
                        · <span className="font-mono">{log.target}</span>
                      </>
                    ) : null}
                  </span>

                  {isAuto ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--teal-ink)] bg-[var(--teal-soft)] px-2 py-0 text-[11px] font-semibold leading-5 text-[var(--teal-ink)]">
                      <IconZap className="h-3 w-3 shrink-0" />
                      자동 실행
                    </span>
                  ) : isApproved ? (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--teal-ink)]">
                      <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
                      승인됨
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--danger-ink)]">
                      <IconXOctagon className="h-3.5 w-3.5 shrink-0" />
                      거절됨
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[var(--fg-secondary)]">
                  {log.note}
                </p>
                <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--fg-muted)]">
                  <span className="max-w-[200px] truncate">
                    {log.conversationTitle} (
                    <span className="font-mono">{log.modelId}</span>)
                  </span>
                  <span className="font-tabular">{log.timestamp}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
