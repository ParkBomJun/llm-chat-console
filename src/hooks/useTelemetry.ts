"use client";

import { useCallback, useState } from "react";
import { computeCost, getModelById, totalInputTokens } from "@/core";
import type { TokenUsage } from "@/core";
import { INITIAL_TELEMETRY } from "@/mock";
import type { ModelId, TelemetryEntry } from "@/types/console";

function cloneInitialTelemetry(): TelemetryEntry[] {
  return structuredClone(INITIAL_TELEMETRY);
}

export interface TelemetryRecord {
  id: string;
  conversationId: string;
  timestamp: string;
  modelId: ModelId;
  usage: TokenUsage;
  ttftMs: number;
  outcome: "ok" | "error";
}

/** 요청별 측정 기록 */
export function useTelemetry() {
  const [entries, setEntries] = useState<TelemetryEntry[]>(() =>
    cloneInitialTelemetry()
  );

  const record = useCallback((item: TelemetryRecord) => {
    const cost = computeCost(getModelById(item.modelId).pricing, item.usage);
    setEntries((prev) => [
      ...prev,
      {
        id: item.id,
        conversationId: item.conversationId,
        sequence: prev.length + 1,
        timestamp: item.timestamp,
        modelId: item.modelId,
        inputTokens: totalInputTokens(item.usage),
        outputTokens: item.usage.outputTokens,
        cacheReused: item.usage.cacheReadTokens > 0,
        costCu: Math.round(cost * 100) / 100,
        ttftMs: item.ttftMs,
        outcome: item.outcome,
      },
    ]);
  }, []);

  const clear = useCallback(() => setEntries([]), []);
  const restoreDefaults = useCallback(
    () => setEntries(cloneInitialTelemetry()),
    []
  );

  return { entries, record, clear, restoreDefaults };
}
