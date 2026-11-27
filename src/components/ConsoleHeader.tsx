"use client";

import type { ThemePreference } from "@/types/console";
import { IconActivity, IconPanelLeft } from "./Icons";
import { ThemeSwitcher } from "./ThemeSwitcher";

interface ConsoleHeaderProps {
  conversationCount: number;
  currentConvTelemetryCount: number;
  auditLogCount: number;
  leftDrawerOpen: boolean;
  rightDrawerOpen: boolean;
  onOpenLeftDrawer: () => void;
  onOpenRightDrawer: () => void;
  themePref: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
}

/** 상단 글로벌 헤더 (380px ~ 1440px 반응형) */
export function ConsoleHeader({
  conversationCount,
  currentConvTelemetryCount,
  auditLogCount,
  leftDrawerOpen,
  rightDrawerOpen,
  onOpenLeftDrawer,
  onOpenRightDrawer,
  themePref,
  onThemeChange,
}: ConsoleHeaderProps) {
  return (
    <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-2 sm:px-4">
      <div className="flex items-center gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenLeftDrawer}
          aria-expanded={leftDrawerOpen}
          aria-label="대화 목록 패널 열기"
          className="inline-flex xl:hidden items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer shrink-0"
        >
          <IconPanelLeft className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">대화</span>
          <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
            ({conversationCount})
          </span>
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-sm font-bold tracking-tight text-[var(--fg-primary)] sm:text-base">
              다중 LLM 채팅 콘솔
            </h1>
            <span className="hidden md:inline-flex items-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--fg-secondary)]">
              MOCK-ONLY
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <ThemeSwitcher
          preference={themePref}
          onChange={onThemeChange}
        />

        <button
          type="button"
          onClick={onOpenRightDrawer}
          aria-expanded={rightDrawerOpen}
          aria-label="요청별 측정 및 감사 로그 패널 열기"
          className="inline-flex xl:hidden items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1.5 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer"
        >
          <IconActivity className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">측정·감사</span>
          <span className="font-tabular text-[11px] text-[var(--accent-primary)] font-semibold">
            {currentConvTelemetryCount}
            {auditLogCount > 0 ? `·${auditLogCount}` : ""}
          </span>
        </button>
      </div>
    </header>
  );
}
