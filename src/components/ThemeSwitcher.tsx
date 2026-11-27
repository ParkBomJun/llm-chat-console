"use client";

import type { ThemePreference } from "@/types/console";
import { IconMonitor, IconMoon, IconSun } from "./Icons";

interface ThemeSwitcherProps {
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
}

const LABELS: Record<ThemePreference, string> = {
  system: "시스템 테마",
  light: "라이트 테마",
  dark: "다크 테마",
};

function nextPreference(current: ThemePreference): ThemePreference {
  if (current === "system") {
    const isDarkNow =
      typeof document !== "undefined" &&
      document.documentElement.getAttribute("data-theme") === "dark";
    return isDarkNow ? "light" : "dark";
  }
  if (current === "dark") return "light";
  return "system";
}

/** 단일 아이콘 테마 전환 버튼 (시스템 / 라이트 / 다크 순환) */
export function ThemeSwitcher({ preference, onChange }: ThemeSwitcherProps) {
  const Icon =
    preference === "light"
      ? IconSun
      : preference === "dark"
        ? IconMoon
        : IconMonitor;
  const currentLabel = LABELS[preference];
  const nextLabel = LABELS[nextPreference(preference)];

  return (
    <button
      type="button"
      onClick={() => onChange(nextPreference(preference))}
      aria-label={`화면 테마 전환 (현재: ${currentLabel}, 클릭 시 ${nextLabel})`}
      title={`현재 ${currentLabel} · 클릭하면 ${nextLabel}로 전환`}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] text-[var(--fg-primary)] hover:border-[var(--border-card)] cursor-pointer"
    >
      <Icon className="h-4 w-4 shrink-0" />
    </button>
  );
}
