"use client";

import { useEffect, useRef, useState } from "react";
import {
  CACHE_DEMO_SYSTEM_PROMPT,
  estimatePromptTokens,
} from "./systemPromptPreset";
import { IconCheckCircle, IconSparkles, IconTrash, IconZap } from "./Icons";

const CACHE_MIN_TOKENS = 512;
const WIDE_VIEWPORT_PX = 640;

interface SystemPromptBarProps {
  system: string;
  onSystemChange: (next: string) => void;
}

/** 시스템 프롬프트 입력란 (380px 등 좁은 화면에서는 기본 접힘) */
export function SystemPromptBar({
  system,
  onSystemChange,
}: SystemPromptBarProps) {
  const [expanded, setExpanded] = useState(false);
  const manualToggleRef = useRef(false);

  useEffect(() => {
    const syncByWidth = () => {
      if (manualToggleRef.current) return;
      setExpanded(window.innerWidth >= WIDE_VIEWPORT_PX);
    };
    syncByWidth();
    window.addEventListener("resize", syncByWidth);
    return () => window.removeEventListener("resize", syncByWidth);
  }, []);

  const approxTokens = estimatePromptTokens(system);
  const meetsCacheThreshold = approxTokens >= CACHE_MIN_TOKENS;

  return (
    <section
      aria-label="시스템 프롬프트 설정"
      className="shrink-0 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-1.5 sm:px-5"
    >
      <div className="mx-auto flex w-full max-w-[68ch] flex-col gap-1">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <label
              htmlFor="system-prompt-input"
              className="text-xs font-bold text-[var(--fg-primary)]"
            >
              시스템 프롬프트
            </label>

            {approxTokens === 0 ? (
              <span className="rounded-[3px] border border-dashed border-[var(--border-strong)] px-1.5 py-0.5 font-tabular text-[10px] text-[var(--fg-muted)]">
                비어 있음 (0 tok)
              </span>
            ) : meetsCacheThreshold ? (
              <span className="inline-flex items-center gap-1 rounded-[3px] border border-solid border-[var(--teal-ink)] bg-[var(--teal-soft)] px-1.5 py-0.5 font-tabular text-[10px] font-semibold text-[var(--teal-ink)]">
                <IconCheckCircle className="h-2.5 w-2.5 shrink-0" />
                약 {approxTokens.toLocaleString()} tok · 캐시 길이 충족
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-[3px] border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)] px-1.5 py-0.5 font-tabular text-[10px] font-semibold text-[var(--amber-ink)]">
                <IconZap className="h-2.5 w-2.5 shrink-0" />
                약 {approxTokens.toLocaleString()} tok · 512 미만
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                onSystemChange(CACHE_DEMO_SYSTEM_PROMPT);
                manualToggleRef.current = true;
                setExpanded(true);
              }}
              className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <IconSparkles className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />
              <span>캐시 시연용 긴 예시 채우기</span>
            </button>

            {system.length > 0 ? (
              <button
                type="button"
                onClick={() => onSystemChange("")}
                className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-0.5 text-[11px] text-[var(--fg-secondary)] hover:text-[var(--danger-ink)] cursor-pointer"
              >
                <IconTrash className="h-3 w-3 shrink-0" />
                <span>비우기</span>
              </button>
            ) : null}

            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => {
                manualToggleRef.current = true;
                setExpanded((prev) => !prev);
              }}
              className="rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-0.5 text-[11px] text-[var(--fg-secondary)] hover:text-[var(--fg-primary)] cursor-pointer"
            >
              {expanded ? "접기" : "펼치기"}
            </button>
          </div>
        </div>

        {expanded ? (
          <>
            <textarea
              id="system-prompt-input"
              rows={system.length > 160 ? 3 : 1}
              value={system}
              onChange={(e) => onSystemChange(e.target.value)}
              placeholder="모델에 공통으로 전달할 시스템 지침 입력 (선택)"
              className="w-full resize-y rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs leading-relaxed text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
            />
            <p className="text-[11px] leading-snug text-[var(--fg-muted)]">
              프롬프트 캐시 안내: 시스템 프롬프트(도구 정의 포함)가{" "}
              <strong className="font-semibold text-[var(--fg-secondary)]">
                512토큰보다 짧으면 캐시 토큰이 0으로 나옵니다.
              </strong>
            </p>
          </>
        ) : null}
      </div>
    </section>
  );
}
