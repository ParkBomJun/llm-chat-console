"use client";

import { useMemo, type RefObject } from "react";
import {
  ALL_MODELS,
  getModelById,
  getProviderInfo,
  providerNeedsKey,
  type ModelInfo,
} from "@/core";
import type { ModelId, SimulationMode } from "@/types/console";
import {
  IconAlertTriangle,
  IconCircleOff,
  IconKey,
  IconPlus,
  IconSend,
  IconSquare,
  IconWrench,
} from "./Icons";
import { formatModelRateLabel, hasFreeTierPricing } from "./telemetryFormat";

const SIMULATION_OPTIONS: ReadonlyArray<{
  value: SimulationMode;
  label: string;
}> = [
  { value: "auto", label: "자동 판별" },
  { value: "code_reply", label: "코드 스트리밍" },
  { value: "tool_restart", label: "restart_service 요청" },
  { value: "fake_error", label: "가짜 오류 발생" },
];

interface ProviderModelGroup {
  provider: string;
  title: string;
  needsKey: boolean;
  hasKey: boolean;
  models: ModelInfo[];
}

function buildProviderGroups(
  availableModels: readonly ModelInfo[],
  providersWithKey: readonly string[]
): ProviderModelGroup[] {
  const catalogMap = new Map<string, ModelInfo>();
  for (const m of [...ALL_MODELS, ...availableModels]) {
    if (!catalogMap.has(m.id)) {
      catalogMap.set(m.id, m);
    }
  }

  const byProvider = new Map<string, ModelInfo[]>();
  for (const m of catalogMap.values()) {
    const list = byProvider.get(m.provider) ?? [];
    list.push(m);
    byProvider.set(m.provider, list);
  }

  return Array.from(byProvider.entries()).map(([provider, models]) => {
    const info = getProviderInfo(provider);
    const needsKey = providerNeedsKey(provider);
    const hasKey = !needsKey || providersWithKey.includes(provider);
    return {
      provider,
      title: info.name,
      needsKey,
      hasKey,
      models,
    };
  });
}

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

/** 하단 입력 및 제공자별 모델 선택 영역 */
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

  return (
    <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 py-2 sm:px-6 sm:py-2.5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="mx-auto flex w-full max-w-[68ch] flex-col gap-2"
      >
        {/* 가짜 기록이 섞인 대화를 실제 제공자로 보낼 때의 경고 안내 */}
        {sendsFakeHistory ? (
          <div
            role="status"
            aria-label="가짜 기록 포함 안내"
            className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-dashed border-[var(--amber-ink)] bg-[var(--amber-soft)] px-2.5 py-1.5 text-xs text-[var(--fg-primary)]"
          >
            <span className="inline-flex items-center gap-1.5 font-medium">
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
                className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
              >
                <IconPlus className="h-3 w-3 shrink-0" />
                <span>새 대화 시작</span>
              </button>
            ) : null}
          </div>
        ) : null}

        {/* 제공자별 모델 선택 드롭다운 + 시뮬레이션 모드 */}
        <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2 min-w-0 flex-1">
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
              className="min-w-0 flex-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-panel)] px-2.5 py-1.5 font-mono text-xs font-semibold text-[var(--fg-primary)] cursor-pointer"
            >
              {groups.map((group) => {
                const groupLabel = group.hasKey
                  ? `${group.title} — 활성`
                  : `${group.title} — 비활성 (API 키 미입력)`;
                return (
                  <optgroup key={group.provider} label={groupLabel}>
                    {group.models.map((m) => {
                      const enabled = availableIds.has(m.id);
                      const rateText = formatModelRateLabel(m.pricing);
                      const freeNote = hasFreeTierPricing(m.id)
                        ? " · 유료 요금 기준"
                        : "";
                      return (
                        <option key={m.id} value={m.id} disabled={!enabled}>
                          {enabled
                            ? `${m.name} · ${m.tierLabel} (${rateText}${freeNote})`
                            : `${m.name} (${rateText}${freeNote}) — 키 미입력으로 비활성`}
                        </option>
                      );
                    })}
                  </optgroup>
                );
              })}
            </select>
          </div>

          {isMockSelected ? (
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
          ) : null}
        </div>

        {/* 키가 없는 제공자 비활성 사유 표시 */}
        {disabledGroups.length > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-[4px] border border-dashed border-[var(--border-hairline)] bg-[var(--bg-panel)] px-2.5 py-1 text-[11px] text-[var(--fg-secondary)]">
            <span className="inline-flex items-center gap-1">
              <IconCircleOff className="h-3 w-3 shrink-0 text-[var(--fg-muted)]" />
              <span>
                {disabledGroups.map((g) => g.title).join(", ")} 모델 비활성: API
                키가 설정되지 않았습니다.
              </span>
            </span>
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] underline underline-offset-2 cursor-pointer"
            >
              <IconKey className="h-3 w-3 shrink-0" />
              <span>API 키 설정</span>
            </button>
          </div>
        ) : null}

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
              placeholder={
                isMockSelected
                  ? "메시지 입력 (예: 상태 조회, 재시작 요청, 오류 시뮬레이션)"
                  : `${selectedModel.name}에 보낼 메시지 입력`
              }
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
          {isMockSelected
            ? "Enter 전송 · Shift+Enter 줄바꿈 · 현재 가상 제공자(mock) 모드 — 네트워크 호출 없이 동작합니다."
            : `Enter 전송 · Shift+Enter 줄바꿈 · 현재 ${selectedProviderName} API로 브라우저에서 직접 요청합니다.${
                selectedHasFreeTier
                  ? " (무료 등급 사용 시에도 측정 비용은 유료 요금 기준으로 표시)"
                  : ""
              }`}
        </p>
      </form>
    </div>
  );
}
