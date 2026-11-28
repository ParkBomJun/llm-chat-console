"use client";

import { getProviderInfo } from "@/core";
import type { ThemePreference } from "@/types/console";
import {
  IconActivity,
  IconCheckCircle,
  IconKey,
  IconPanelLeft,
  IconSparkles,
  IconTerminal,
} from "./Icons";
import { ThemeSwitcher } from "./ThemeSwitcher";

interface ConsoleHeaderProps {
  conversationCount: number;
  currentConvTelemetryCount: number;
  auditLogCount: number;
  selectedProvider: string;
  providersWithKey: readonly string[];
  isDemo?: boolean;
  repositoryUrl?: string | null;
  leftDrawerOpen: boolean;
  rightDrawerOpen: boolean;
  settingsOpen: boolean;
  onOpenLeftDrawer: () => void;
  onOpenRightDrawer: () => void;
  onOpenSettings: () => void;
  themePref: ThemePreference;
  onThemeChange: (next: ThemePreference) => void;
}

const DEMO_DESCRIPTION =
  "mock 전용 데모입니다. 응답과 측정값은 브라우저 안에서 만든 가짜이며 외부로 나가는 요청이 없습니다.";

/** 상단 글로벌 헤더 (380px ~ 1440px 반응형, 데모 표시 및 제공자 상태 표시) */
export function ConsoleHeader({
  conversationCount,
  currentConvTelemetryCount,
  auditLogCount,
  selectedProvider,
  providersWithKey,
  isDemo = false,
  repositoryUrl = null,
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
  const providerName = getProviderInfo(selectedProvider).name;
  const fullProviderLabel = isMockActive
    ? `${providerName} 시뮬레이션`
    : `${providerName} 연결`;
  const compactProviderLabel = providerName.replace(/\s*\([^)]*\)$/, "");

  return (
    <header className="flex shrink-0 items-center justify-between gap-1 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 sm:gap-2 sm:px-4">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenLeftDrawer}
          aria-expanded={leftDrawerOpen}
          aria-label="대화 목록 패널 열기"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-card)] xl:hidden cursor-pointer"
        >
          <IconPanelLeft className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">대화</span>
          <span className="font-tabular text-[11px] text-[var(--fg-muted)]">
            ({conversationCount})
          </span>
        </button>

        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <h1
            title="다중 LLM 채팅 콘솔"
            className="shrink-0 text-xs font-bold tracking-tight text-[var(--fg-primary)] sm:text-sm"
          >
            <span className="sm:hidden">채팅 콘솔</span>
            <span className="hidden sm:inline">다중 LLM 채팅 콘솔</span>
          </h1>

          {isDemo ? (
            <span
              title={DEMO_DESCRIPTION}
              aria-label={`데모 모드: ${DEMO_DESCRIPTION}`}
              className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--amber-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--amber-ink)]"
            >
              <IconSparkles className="h-3 w-3 shrink-0" />
              <span>데모</span>
            </span>
          ) : null}

          {/* 테두리 없는 제공자 상태 표시 (데모 380px에서는 데모 배지와 겹치지 않게 생략) */}
          <span
            title={isDemo ? DEMO_DESCRIPTION : fullProviderLabel}
            aria-label={`현재 제공자: ${fullProviderLabel}`}
            className={`${
              isDemo ? "hidden sm:inline-flex" : "inline-flex"
            } min-w-0 items-center gap-1 text-[11px] font-medium text-[var(--fg-muted)]`}
          >
            <span aria-hidden="true" className="shrink-0 text-[var(--border-card)]">
              ·
            </span>
            {isMockActive ? (
              <IconTerminal className="h-3 w-3 shrink-0 text-[var(--fg-muted)]" />
            ) : (
              <IconCheckCircle className="h-3 w-3 shrink-0 text-[var(--teal-ink)]" />
            )}
            {isDemo ? (
              <>
                <span className="hidden lg:inline truncate">
                  {DEMO_DESCRIPTION}
                </span>
                <span className="hidden sm:inline lg:hidden truncate">
                  {fullProviderLabel}
                </span>
              </>
            ) : (
              <>
                <span className="hidden sm:inline truncate">
                  {fullProviderLabel}
                </span>
                <span className="truncate sm:hidden">
                  {compactProviderLabel}
                </span>
              </>
            )}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        {isDemo && repositoryUrl ? (
          <a
            href={repositoryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden md:inline-flex h-8 items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2.5 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-card)]"
          >
            저장소 ↗
          </a>
        ) : null}

        <button
          type="button"
          onClick={onOpenSettings}
          aria-expanded={settingsOpen}
          aria-label={
            isDemo
              ? "데모 안내 및 브라우저 저장 설정 열기"
              : "제공자 API 키 설정 열기"
          }
          className={`inline-flex h-8 items-center gap-1 rounded-md border px-2 text-xs font-semibold cursor-pointer ${
            keyCount > 0
              ? "border-[var(--border-emphasis)] bg-[var(--accent-soft)] text-[var(--fg-primary)]"
              : "border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--fg-primary)] hover:border-[var(--border-card)]"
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
          className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 text-xs font-medium text-[var(--fg-primary)] hover:border-[var(--border-card)] xl:hidden cursor-pointer"
        >
          <IconActivity className="h-4 w-4 shrink-0" />
          <span className="hidden sm:inline">측정·감사</span>
          <span className="font-tabular text-[11px] font-semibold text-[var(--accent-primary)]">
            {currentConvTelemetryCount}
            {auditLogCount > 0 ? `·${auditLogCount}` : ""}
          </span>
        </button>
      </div>
    </header>
  );
}
