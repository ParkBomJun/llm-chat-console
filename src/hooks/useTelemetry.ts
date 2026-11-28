"use client";

import { useCallback, useState } from "react";
import type { TokenUsage } from "@/core";
import { INITIAL_TELEMETRY } from "@/mock";
import type { TelemetryEntry } from "@/types/console";
import {
  fillLateUsage,
  makeTelemetryEntry,
  type TelemetryRecord,
} from "./telemetryEntries";

export type { TelemetryRecord };

function cloneInitialTelemetry(): TelemetryEntry[] {
  return structuredClone(INITIAL_TELEMETRY);
}

/** 요청별 측정 기록 */
export function useTelemetry(startEmpty = false) {
  const [entries, setEntries] = useState<TelemetryEntry[]>(() =>
    startEmpty ? [] : cloneInitialTelemetry()
  );

  const record = useCallback((item: TelemetryRecord) => {
    const recordedAt = new Date().toISOString();
    setEntries((prev) => [
      ...prev,
      makeTelemetryEntry(item, prev.length + 1, recordedAt),
    ]);
  }, []);

  /** 중단으로 남긴 행에, 끊긴 뒤에 도착한 사용량을 채운다. */
  const fillUsage = useCallback(
    (id: string, usage: TokenUsage) =>
      setEntries((prev) => fillLateUsage(prev, id, usage)),
    []
  );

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

  return { entries, record, fillUsage, clear, restoreDefaults, replace };
}
