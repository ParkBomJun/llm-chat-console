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
export function useTelemetry(startEmpty = false) {
  const [entries, setEntries] = useState<TelemetryEntry[]>(() =>
    startEmpty ? [] : cloneInitialTelemetry()
  );

  const record = useCallback((item: TelemetryRecord) => {
    const { pricing } = getModelById(item.modelId);
    const cost = computeCost(pricing, item.usage);
    // CU는 기존 표시와 같게 둘째 자리, 실제 통화는 작은 금액이 0이 되지 않게 여섯째 자리
    const scale = pricing.currency === "CU" ? 100 : 1_000_000;
    setEntries((prev) => [
      ...prev,
      {
        id: item.id,
        conversationId: item.conversationId,
        sequence: prev.length + 1,
        timestamp: item.timestamp,
        recordedAt: new Date().toISOString(),
        modelId: item.modelId,
        inputTokens: totalInputTokens(item.usage),
        outputTokens: item.usage.outputTokens,
        cacheReadTokens: item.usage.cacheReadTokens,
        cacheWriteTokens: item.usage.cacheWriteTokens,
        cacheReused: item.usage.cacheReadTokens > 0,
        costCu: Math.round(cost * scale) / scale,
        currency: pricing.currency,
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

  /** 저장된 기록으로 통째로 바꾼다. */
  const replace = useCallback(
    (next: TelemetryEntry[]) => setEntries(next),
    []
  );

  return { entries, record, clear, restoreDefaults, replace };
}
