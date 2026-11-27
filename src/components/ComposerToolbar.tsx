"use client";

import {
  ALL_MODELS,
  getProviderInfo,
  providerNeedsKey,
  type ModelInfo,
} from "@/core";
import type { ModelId, SimulationMode } from "@/types/console";
import { IconSend, IconSquare } from "./Icons";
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
  canSubmit: boolean;
  simulationMode: SimulationMode;
  onModelChange: (next: ModelId) => void;
  onSimulationModeChange: (next: SimulationMode) => void;
  onStop: () => void;
}

/** 입력칸 하단에 결합된 한 줄 도구줄 (모델 선택 + 응답 유형 + 보내기/중단) */
export function ComposerToolbar({
  groups,
  availableIds,
  selectedModelId,
  isMockSelected,
  isGenerating,
  canSubmit,
  simulationMode,
  onModelChange,
  onSimulationModeChange,
  onStop,
}: ComposerToolbarProps) {
  return (
    <div className="flex items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-panel)]/60 px-2 py-1">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <label htmlFor="model-selector" className="sr-only">
          모델 선택
        </label>
        <select
          id="model-selector"
          value={selectedModelId}
          onChange={(e) => onModelChange(e.target.value)}
          className="h-7 min-w-0 flex-1 max-w-[240px] truncate rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-xs font-medium text-[var(--fg-primary)] cursor-pointer"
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
              className="h-7 min-w-0 max-w-[116px] sm:max-w-[152px] truncate rounded border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-xs text-[var(--fg-secondary)] cursor-pointer"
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
  );
}
