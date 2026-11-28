"use client";

import {
  ALL_MODELS,
  getModelById,
  getProviderInfo,
  providerNeedsKey,
  type ModelInfo,
} from "@/core";
import type { ModelId, SimulationMode } from "@/types/console";
import { IconSend, IconSquare } from "./Icons";
import { formatCompactModelRate } from "./telemetryFormat";

const SIMULATION_OPTIONS: ReadonlyArray<{
  value: SimulationMode;
  label: string;
}> = [
  { value: "auto", label: "자동 판별" },
  { value: "code_reply", label: "코드 스트리밍" },
  { value: "tool_restart", label: "restart_service 요청" },
  { value: "fake_error", label: "가짜 오류 발생" },
];

export interface ProviderModelGroup {
  provider: string;
  title: string;
  needsKey: boolean;
  hasKey: boolean;
  models: ModelInfo[];
}

export function buildProviderGroups(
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

interface ComposerToolbarProps {
  groups: readonly ProviderModelGroup[];
  availableIds: ReadonlySet<string>;
  selectedModelId: ModelId;
  isMockSelected: boolean;
  isGenerating: boolean;
  isDemo?: boolean;
  canSubmit: boolean;
  simulationMode: SimulationMode;
  onModelChange: (next: ModelId) => void;
  onSimulationModeChange: (next: SimulationMode) => void;
  onStop: () => void;
}

/**
 * 입력칸 하단에 결합된 도구줄.
 * 모델 선택 상자에는 짧은 모델 이름만 표시하고, 단가는 옆(넓은 화면) 또는 아래 줄(좁은 화면)에 표시한다.
 */
export function ComposerToolbar({
  groups,
  availableIds,
  selectedModelId,
  isMockSelected,
  isGenerating,
  isDemo = false,
  canSubmit,
  simulationMode,
  onModelChange,
  onSimulationModeChange,
  onStop,
}: ComposerToolbarProps) {
  const selectedModel = getModelById(selectedModelId);
  const compactRate = formatCompactModelRate(selectedModel.pricing);

  return (
    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-panel)]/60">
      <div className="flex items-center justify-between gap-2 px-2 py-1">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <label htmlFor="model-selector" className="sr-only">
            모델 선택
          </label>
          <select
            id="model-selector"
            value={selectedModelId}
            onChange={(e) => onModelChange(e.target.value)}
            title={`${selectedModel.name} · ${selectedModel.tierLabel} (${compactRate})`}
            className="h-7 min-w-0 flex-1 sm:flex-none sm:max-w-[200px] truncate rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-xs font-medium text-[var(--fg-primary)] cursor-pointer"
          >
            {groups.map((group) => {
              const groupLabel = group.hasKey
                ? `${group.title} — 활성`
                : isDemo
                  ? `${group.title} — 내려받아 로컬에서 실행하면 쓸 수 있음`
                  : `${group.title} — 비활성 (API 키 미입력)`;
              return (
                <optgroup key={group.provider} label={groupLabel}>
                  {group.models.map((m) => {
                    const enabled = availableIds.has(m.id);
                    const disabledReason = isDemo
                      ? "내려받아 로컬에서 실행하면 쓸 수 있다"
                      : "키 미입력으로 비활성";
                    return (
                      <option key={m.id} value={m.id} disabled={!enabled}>
                        {enabled ? m.name : `${m.name} — ${disabledReason}`}
                      </option>
                    );
                  })}
                </optgroup>
              );
            })}
          </select>

          {/* 넓은 화면: 모델 선택 바로 옆에 100만 토큰당 단가 표시 */}
          <span
            aria-label="선택된 모델 단가"
            className="hidden sm:inline-flex min-w-0 items-center gap-1 truncate text-[11px] text-[var(--fg-muted)]"
          >
            <span className="font-tabular">{compactRate}</span>
            {selectedModel.hasFreeTier ? (
              <span className="font-medium text-[var(--amber-ink)]">
                · 유료 요금 기준
              </span>
            ) : null}
          </span>

          {isMockSelected ? (
            <>
              <label htmlFor="sim-mode-selector" className="sr-only">
                응답 유형
              </label>
              <select
                id="sim-mode-selector"
                value={simulationMode}
                onChange={(e) =>
                  onSimulationModeChange(e.target.value as SimulationMode)
                }
                className="h-7 min-w-0 max-w-[112px] sm:max-w-[144px] truncate rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--fg-secondary)] cursor-pointer"
              >
                {SIMULATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </>
          ) : null}
        </div>

        {isGenerating ? (
          <button
            type="button"
            onClick={onStop}
            aria-label="응답 스트리밍 중단"
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded border border-[var(--danger-ink)] bg-[var(--danger-soft)] px-3 text-xs font-semibold text-[var(--danger-ink)] cursor-pointer"
          >
            <IconSquare className="h-3 w-3 shrink-0" />
            <span>중단</span>
          </button>
        ) : (
          <button
            type="submit"
            disabled={!canSubmit}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded bg-[var(--accent-primary)] px-3 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <IconSend className="h-3 w-3 shrink-0" />
            <span>보내기</span>
          </button>
        )}
      </div>

      {/* 좁은 화면(380px 등): 선택 상자 아래 한 줄로 등급과 단가를 잘림 없이 표시 */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] px-2 py-1 text-[11px] text-[var(--fg-muted)] sm:hidden">
        <span className="truncate">{selectedModel.tierLabel}</span>
        <span className="shrink-0">
          <span className="font-tabular">{compactRate}</span>
          {selectedModel.hasFreeTier ? (
            <span className="font-medium text-[var(--amber-ink)]">
              {" "}· 유료 요금 기준
            </span>
          ) : null}
        </span>
      </div>
    </div>
  );
}
