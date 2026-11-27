"use client";

import type { RefObject } from "react";
import { MODELS } from "@/core";
import type { ModelId, SimulationMode } from "@/types/console";
import { IconSend, IconSquare, IconWrench } from "./Icons";

const SIMULATION_OPTIONS: ReadonlyArray<{
  value: SimulationMode;
  label: string;
}> = [
  { value: "auto", label: "자동 판별" },
  { value: "code_reply", label: "코드 스트리밍" },
  { value: "tool_restart", label: "restart_service 요청" },
  { value: "fake_error", label: "가짜 오류 발생" },
];

interface ChatComposerProps {
  draft: string;
  onDraftChange: (next: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isGenerating: boolean;
  selectedModelId: ModelId;
  onModelChange: (next: ModelId) => void;
  simulationMode: SimulationMode;
  onSimulationModeChange: (next: SimulationMode) => void;
  composerRef: RefObject<HTMLTextAreaElement | null>;
}

/** 하단 입력 및 모델 선택 영역 */
export function ChatComposer({
  draft,
  onDraftChange,
  onSubmit,
  onStop,
  isGenerating,
  selectedModelId,
  onModelChange,
  simulationMode,
  onSimulationModeChange,
  composerRef,
}: ChatComposerProps) {
  return (
    <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2.5 sm:px-6 sm:py-3">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="mx-auto flex w-full max-w-[68ch] flex-col gap-2"
      >
        {/* 모델 선택 드롭다운 + 시뮬레이션 모드 선택 */}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 min-w-0">
            <label
              htmlFor="model-selector"
              className="shrink-0 text-xs font-semibold text-[var(--fg-secondary)]"
            >
              모델 선택
            </label>
            <select
              id="model-selector"
              value={selectedModelId}
              onChange={(e) => onModelChange(e.target.value)}
              className="min-w-0 flex-1 sm:flex-none rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--fg-primary)] cursor-pointer"
            >
              {MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name} · {m.tierLabel} ({m.pricing.inputPerMTok / 1000}/
                  {m.pricing.outputPerMTok / 1000} {m.pricing.currency})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <label
              htmlFor="sim-mode-selector"
              className="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fg-muted)]"
            >
              <IconWrench className="h-3 w-3 shrink-0" />
              <span>응답 유형</span>
            </label>
            <select
              id="sim-mode-selector"
              value={simulationMode}
              onChange={(e) =>
                onSimulationModeChange(e.target.value as SimulationMode)
              }
              className="min-w-0 flex-1 sm:flex-none rounded-md border border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2 py-1 text-xs text-[var(--fg-secondary)] cursor-pointer"
            >
              {SIMULATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 입력창 및 보내기 버튼 */}
        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0">
            <label htmlFor="chat-composer-input" className="sr-only">
              메시지 입력
            </label>
            <textarea
              ref={composerRef}
              id="chat-composer-input"
              rows={2}
              value={draft}
              onChange={(e) => onDraftChange(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  onSubmit();
                }
              }}
              placeholder="메시지 입력 (예: 재시작 요청, 오류 시뮬레이션)"
              className="w-full resize-none rounded-md border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-2 text-sm leading-snug text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
            />
          </div>

          {isGenerating ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="응답 스트리밍 중단"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md border-2 border-[var(--danger-ink)] bg-[var(--danger-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--danger-ink)] cursor-pointer"
            >
              <IconSquare className="h-3.5 w-3.5 shrink-0" />
              <span>중단</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={draft.trim().length === 0}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <IconSend className="h-3.5 w-3.5 shrink-0" />
              <span>보내기</span>
            </button>
          )}
        </div>

        <p className="text-[11px] text-[var(--fg-muted)]">
          Enter 전송 · Shift+Enter 줄바꿈 · 모든 응답과 측정값은 클라이언트
          가짜 데이터로만 동작합니다.
        </p>
      </form>
    </div>
  );
}
