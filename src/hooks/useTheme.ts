"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { ResolvedTheme, ThemePreference } from "@/types/console";

const STORAGE_KEY = "console-theme-pref";
const listeners = new Set<() => void>();
/** 저장소를 쓸 수 없을 때도 이번 세션의 선택은 유지한다. */
let sessionPreference: ThemePreference | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function readPreference(): ThemePreference {
  if (sessionPreference) return sessionPreference;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
  } catch {
    // ignore
  }
  return "system";
}

function readServerPreference(): ThemePreference {
  return "system";
}

/** 저장된 테마 선택을 읽고, 시스템 다크·라이트 변경을 따라간다. */
export function useTheme() {
  const preference = useSyncExternalStore(
    subscribe,
    readPreference,
    readServerPreference
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const applyTheme = () => {
      const nextResolved: ResolvedTheme =
        preference === "system"
          ? media.matches
            ? "dark"
            : "light"
          : preference;
      document.documentElement.setAttribute("data-theme", nextResolved);
    };

    applyTheme();
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [preference]);

  const setPreference = useCallback((next: ThemePreference) => {
    sessionPreference = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore
    }
    listeners.forEach((listener) => listener());
  }, []);

  return { preference, setPreference };
}
