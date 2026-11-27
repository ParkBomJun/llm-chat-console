"use client";

import type { ThemePreference } from "@/types/console";
import { IconMonitor, IconMoon, IconSun } from "./Icons";

interface ThemeSwitcherProps {
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
}

const OPTIONS: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  Icon: typeof IconMonitor;
}> = [
  { value: "system", label: "시스템", Icon: IconMonitor },
  { value: "light", label: "라이트", Icon: IconSun },
  { value: "dark", label: "다크", Icon: IconMoon },
];

export function ThemeSwitcher({ preference, onChange }: ThemeSwitcherProps) {
  return (
    <div
      role="group"
      aria-label="테마 모드 선택"
      className="inline-flex items-center rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] p-0.5"
    >
      {OPTIONS.map(({ value, label, Icon }) => {
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(value)}
            title={`${label} 테마`}
            className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-xs transition-colors cursor-pointer ${
              active
                ? "border border-[var(--border-strong)] bg-[var(--bg-elevated)] font-semibold text-[var(--fg-primary)] shadow-2xs"
                : "border border-transparent text-[var(--fg-secondary)] hover:text-[var(--fg-primary)]"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">{label}</span>
            <span className="sr-only sm:hidden">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
