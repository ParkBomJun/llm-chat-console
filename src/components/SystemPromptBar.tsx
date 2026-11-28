"use client";

import { useState } from "react";
import {
  CACHE_DEMO_SYSTEM_PROMPT,
  estimatePromptTokens,
} from "./systemPromptPreset";
import { IconCheckCircle, IconSparkles, IconTrash, IconZap } from "./Icons";

const CACHE_MIN_TOKENS = 512;

interface SystemPromptBarProps {
  system: string;
  onSystemChange: (next: string) => void;
}

/**
 * 시스템 프롬프트 입력란.
 * 모든 화면 폭에서 기본으로 접힌 한 줄(상태 표시 + 펼치기)로 두고,
 * 펼쳤을 때만 입력칸·예시 버튼·안내문을 보여 준다.
 */
export function SystemPromptBar({
  system,
  onSystemChange,
}: SystemPromptBarProps) {
  const [expanded, setExpanded] = useState(false);
  const approxTokens = estimatePromptTokens(system);
  const meetsCacheThreshold = approxTokens >= CACHE_MIN_TOKENS;

  return (
    <section
      aria-label="시스템 프롬프트 설정"
      className={`shrink-0 border-b bg-[var(--bg-elevated)] px-4 py-2 ${
        expanded ? "border-[var(--border-card)]" : "border-[var(--border-hairline)]"
      }`}
    >
      <div className="mx-auto flex w-full max-w-[68ch] flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="shrink-0 font-semibold text-[var(--fg-primary)]">
              시스템 프롬프트
            </span>
            <span aria-hidden="true" className="text-[var(--fg-muted)]">
              ·
            </span>
            {approxTokens === 0 ? (
              <span className="truncate text-[var(--fg-muted)]">
                비어 있음 (<span className="font-tabular">0</span> tok)
              </span>
            ) : meetsCacheThreshold ? (
              <span className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[var(--teal-ink)]">
                <IconCheckCircle className="h-3.5 w-3.5 shrink-0" />
                <span>
                  약 <span className="font-tabular">{approxTokens.toLocaleString()}</span>{" "}
                  tok · 캐시 길이 충족
                </span>
              </span>
            ) : (
              <span className="inline-flex min-w-0 items-center gap-1 truncate font-medium text-[var(--amber-ink)]">
                <IconZap className="h-3.5 w-3.5 shrink-0" />
                <span>
                  약 <span className="font-tabular">{approxTokens.toLocaleString()}</span>{" "}
                  tok · 512 미만
                </span>
              </span>
            )}
          </div>

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            className="shrink-0 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 py-1 text-xs font-medium text-[var(--fg-secondary)] hover:border-[var(--border-card)] hover:text-[var(--fg-primary)] cursor-pointer"
          >
            {expanded ? "접기" : "펼치기"}
          </button>
        </div>

        {expanded ? (
          <div className="flex flex-col gap-2 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor="system-prompt-input"
                className="text-xs font-medium text-[var(--fg-secondary)]"
              >
                공통 시스템 지침 입력
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSystemChange(CACHE_DEMO_SYSTEM_PROMPT)}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-panel)] px-2 py-1 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                >
                  <IconSparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                  <span>캐시 시연용 긴 예시 채우기</span>
                </button>

                {system.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => onSystemChange("")}
                    className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1 text-xs text-[var(--fg-secondary)] hover:text-[var(--danger-ink)] cursor-pointer"
                  >
                    <IconTrash className="h-3.5 w-3.5 shrink-0" />
                    <span>비우기</span>
                  </button>
                ) : null}
              </div>
            </div>

            <textarea
              id="system-prompt-input"
              rows={2}
              value={system}
              onChange={(e) => onSystemChange(e.target.value)}
              placeholder="모델에 공통으로 전달할 시스템 지침 입력 (선택)"
              className="max-h-24 w-full resize-y rounded-md border border-[var(--border-card)] bg-[var(--bg-canvas)] px-3 py-2 text-xs leading-relaxed text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
            />

            <p className="text-xs leading-snug text-[var(--fg-muted)]">
              프롬프트 캐시 안내: 시스템 프롬프트(도구 정의 포함)가{" "}
              <strong className="font-semibold text-[var(--fg-secondary)]">
                512토큰보다 짧으면 캐시 토큰이 0으로 나옵니다.
              </strong>
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
