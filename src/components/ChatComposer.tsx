"use client";

import { useMemo, type RefObject } from "react";
import { getModelById, getProviderInfo, type ModelInfo } from "@/core";
import type { ModelId, SimulationMode } from "@/types/console";
import { buildProviderGroups, ComposerToolbar } from "./ComposerToolbar";
import { IconAlertTriangle, IconKey, IconPlus } from "./Icons";
import { hasFreeTierPricing } from "./telemetryFormat";

interface ChatComposerProps {
  draft: string;
  onDraftChange: (next: string) => void;
  onSubmit: () => void;
  onStop: () => void;
  isGenerating: boolean;
  selectedModelId: ModelId;
  sendsFakeHistory?: boolean;
  availableModels: readonly ModelInfo[];
  providersWithKey: readonly string[];
  onModelChange: (next: ModelId) => void;
  onOpenSettings: () => void;
  onCreateConversation?: () => void;
  simulationMode: SimulationMode;
  onSimulationModeChange: (next: SimulationMode) => void;
  composerRef: RefObject<HTMLTextAreaElement | null>;
}

/**
 * 하단 통합 입력 영역.
 * 입력칸과 모델·응답 유형 도구줄을 하나의 1px 카드로 묶고,
 * 하단 안내와 키 미설정 사유를 한 줄로 합쳐 380px에서도 화면 1/3 이하 높이를 유지한다.
 */
export function ChatComposer({
  draft,
  onDraftChange,
  onSubmit,
  onStop,
  isGenerating,
  selectedModelId,
  sendsFakeHistory = false,
  availableModels,
  providersWithKey,
  onModelChange,
  onOpenSettings,
  onCreateConversation,
  simulationMode,
  onSimulationModeChange,
  composerRef,
}: ChatComposerProps) {
  const availableIds = useMemo(
    () => new Set(availableModels.map((m) => m.id)),
    [availableModels]
  );
  const groups = useMemo(
    () => buildProviderGroups(availableModels, providersWithKey),
    [availableModels, providersWithKey]
  );
  const disabledGroups = groups.filter((g) => g.needsKey && !g.hasKey);
  const selectedModel = getModelById(selectedModelId);
  const selectedProviderName = getProviderInfo(selectedModel.provider).name;
  const isMockSelected = selectedModel.provider === "mock";
  const selectedHasFreeTier = hasFreeTierPricing(selectedModel.id);

  const disabledNames = disabledGroups.map((g) => g.title).join(", ");
  const helperSummary = isMockSelected
    ? "Enter 전송 · 가상(mock) 모드"
    : `Enter 전송 · ${selectedProviderName} 직접 호출${
        selectedHasFreeTier ? " (유료 요금 기준)" : ""
      }`;

  return (
    <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 sm:px-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="mx-auto flex w-full max-w-[68ch] flex-col gap-2"
      >
        {sendsFakeHistory ? (
          <div
            role="status"
            aria-label="가짜 기록 포함 안내"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--amber-ink)] bg-[var(--amber-soft)] px-3 py-2 text-xs text-[var(--fg-primary)]"
          >
            <span className="inline-flex items-center gap-2 font-medium">
              <IconAlertTriangle className="h-3.5 w-3.5 shrink-0 text-[var(--amber-ink)]" />
              <span>
                이 대화에는 가짜 기록이 들어 있습니다. 보내면 그 기록이{" "}
                {selectedProviderName} 모델에게 함께 전송됩니다.
              </span>
            </span>
            {onCreateConversation ? (
              <button
                type="button"
                onClick={onCreateConversation}
                className="inline-flex items-center gap-1 rounded border border-[var(--border-card)] bg-[var(--bg-elevated)] px-2 py-1 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <IconPlus className="h-3 w-3 shrink-0" />
                <span>새 대화 시작</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* 입력칸 + 한 줄 도구줄 통합 박스 */}
        <div className="overflow-hidden rounded-md border border-[var(--border-card)] bg-[var(--bg-canvas)]">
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
            placeholder={
              isMockSelected
                ? "메시지 입력 (예: 상태 조회, 재시작 요청, 오류 시뮬레이션)"
                : `${selectedModel.name}에 보낼 메시지 입력`
            }
            className="block w-full resize-none border-0 bg-transparent px-3 py-2 text-sm leading-5 text-[var(--fg-primary)] placeholder:text-[var(--fg-muted)]"
          />

          <ComposerToolbar
            groups={groups}
            availableIds={availableIds}
            selectedModelId={selectedModelId}
            isMockSelected={isMockSelected}
            isGenerating={isGenerating}
            canSubmit={draft.trim().length > 0}
            simulationMode={simulationMode}
            onModelChange={onModelChange}
            onSimulationModeChange={onSimulationModeChange}
            onStop={onStop}
          />
        </div>

        {/* 한 줄로 합친 도움말 및 키 미설정 안내 */}
        <div className="flex items-center justify-between gap-2 text-[11px] leading-4 text-[var(--fg-muted)]">
          <p className="min-w-0 truncate">
            {disabledGroups.length > 0
              ? `${helperSummary} · ${disabledNames} 모델 비활성: API 키가 설정되지 않았습니다.`
              : `${helperSummary} · Shift+Enter 줄바꿈`}
          </p>
          {disabledGroups.length > 0 ? (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex shrink-0 items-center gap-1 font-semibold text-[var(--accent-primary)] underline underline-offset-2 cursor-pointer"
            >
              <IconKey className="h-3 w-3 shrink-0" />
              <span>API 키 설정</span>
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
