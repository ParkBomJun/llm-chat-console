"use client";

import { useState } from "react";
import type { AuditLogEntry, TelemetryEntry } from "@/types/console";
import { AuditLogList } from "./AuditLogList";
import { IconActivity, IconX } from "./Icons";
import { formatCsvExportFilename } from "./telemetryFormat";
import { TelemetrySummaryFooter } from "./TelemetrySummaryFooter";
import { TelemetryTable } from "./TelemetryTable";

interface TelemetryPanelProps {
  entries: TelemetryEntry[];
  activeConversationId: string | null;
  auditLogs: AuditLogEntry[];
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onExportCsv?: (scope: "conversation" | "all") => string;
}

function triggerCsvDownload(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function TelemetryPanel({
  entries,
  activeConversationId,
  auditLogs,
  mobileOpen,
  onCloseMobile,
  onExportCsv,
}: TelemetryPanelProps) {
  const [scope, setScope] = useState<"current" | "all">("current");

  const currentConvEntries = activeConversationId
    ? entries.filter((e) => e.conversationId === activeConversationId)
    : [];
  const visibleEntries = scope === "all" ? entries : currentConvEntries;

  const handleExport = (exportScope: "conversation" | "all") => {
    if (!onExportCsv) return;
    const csv = onExportCsv(exportScope);
    triggerCsvDownload(csv, formatCsvExportFilename());
  };

  const panelBody = (
    <div className="flex h-full flex-col bg-[var(--bg-panel)] text-[var(--fg-primary)]">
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

      <div className="flex-1 space-y-4 overflow-y-auto p-3 sm:p-4">
        <section aria-label="요청별 측정 기록">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[var(--fg-secondary)]">
                요청별 상세
              </span>
              <span>
                (<span className="font-tabular">{visibleEntries.length}</span>건)
              </span>
            </div>

            <div
              role="group"
              aria-label="측정 CSV 내보내기"
              className="flex flex-wrap items-center gap-1"
            >
              <button
                type="button"
                disabled={!onExportCsv || currentConvEntries.length === 0}
                onClick={() => handleExport("conversation")}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--fg-primary)] hover:border-[var(--border-card)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                현재 대화 CSV
              </button>
              <button
                type="button"
                disabled={!onExportCsv || entries.length === 0}
                onClick={() => handleExport("all")}
                className="rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 text-[11px] font-medium text-[var(--fg-primary)] hover:border-[var(--border-card)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                전체 CSV
              </button>
            </div>
          </div>
          <TelemetryTable entries={visibleEntries} />
        </section>

        <AuditLogList auditLogs={auditLogs} />
      </div>

      <TelemetrySummaryFooter visibleEntries={visibleEntries} />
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
