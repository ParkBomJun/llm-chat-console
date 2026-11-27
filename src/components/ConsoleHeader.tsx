"use client";

import type { ThemePreference } from "@/types/console";
import { IconActivity, IconKey, IconPanelLeft } from "./Icons";
import { ThemeSwitcher } from "./ThemeSwitcher";

interface ConsoleHeaderProps {
  conversationCount: number;
  currentConvTelemetryCount: number;
  auditLogCount: number;
  selectedProvider: string;
  providersWithKey: readonly string[];
  leftDrawerOpen: boolean;
  rightDrawerOpen: boolean;
  settingsOpen: boolean;
  onOpenLeftDrawer: () => void;
  onOpenRightDrawer: () => void;
  onOpenSettings: () => void;
  themePref: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
}

/** 상단 글로벌 헤더 (380px ~ 1440px 반응형) */
export function ConsoleHeader({
  conversationCount,
  currentConvTelemetryCount,
  auditLogCount,
  selectedProvider,
  providersWithKey,
  leftDrawerOpen,
  rightDrawerOpen,
  settingsOpen,
  onOpenLeftDrawer,
  onOpenRightDrawer,
  onOpenSettings,
  themePref,
  onThemeChange,
}: ConsoleHeaderProps) {
  const keyCount = providersWithKey.length;
  const isMockActive = selectedProvider === "mock";

  return (
    <header className="flex shrink-0 items-center justify-between gap-1.5 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-2 sm:gap-2 sm:px-4">
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
        <button
          type="button"
          onClick={onOpenLeftDrawer}
          aria-expanded={leftDrawerOpen}
          aria-label="대화 목록 패널 열기"
          className="inline-flex xl:hidden items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-1.5 sm:px-2 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer shrink-0"
        >
          <IconPanelLeft className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">대화</span>
          <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
            ({conversationCount})
          </span>
        </button>

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-xs font-bold tracking-tight text-[var(--fg-primary)] sm:text-base">
              다중 LLM 채팅 콘솔
            </h1>
            <span className="hidden md:inline-flex items-center rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--fg-secondary)]">
              {isMockActive
                ? "MOCK 시뮬레이션"
                : `${selectedProvider.toUpperCase()} 연결`}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-expanded={settingsOpen}
          aria-label="제공자 API 키 설정 열기"
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-semibold cursor-pointer ${
            keyCount > 0
              ? "border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] text-[var(--teal-ink)]"
              : "border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--fg-primary)] hover:border-[var(--border-strong)]"
          }`}
        >
          <IconKey className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden sm:inline">설정</span>
          {keyCount > 0 ? (
            <span className="font-tabular text-[11px]">({keyCount})</span>
          ) : null}
        </button>

        <ThemeSwitcher preference={themePref} onChange={onThemeChange} />

        <button
          type="button"
          onClick={onOpenRightDrawer}
          aria-expanded={rightDrawerOpen}
          aria-label="요청별 측정 및 감사 로그 패널 열기"
          className="inline-flex xl:hidden items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-1.5 py-1.5 sm:px-2 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-strong)] cursor-pointer"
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
