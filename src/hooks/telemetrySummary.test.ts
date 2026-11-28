import { describe, expect, it } from "vitest";
import type { TelemetryEntry } from "@/types/console";
import { isUsageUnknown, summarizeTelemetry } from "./telemetrySummary";

const entry = (overrides: Partial<TelemetryEntry> = {}): TelemetryEntry => ({
  id: "tel-1",
  conversationId: "conv-01",
  sequence: 1,
  timestamp: "10:00:00",
  modelId: "claude-opus-5-5",
  inputTokens: 1000,
  outputTokens: 100,
  cacheReadTokens: 600,
  cacheWriteTokens: 100,
  cacheReused: true,
  costCu: 0.0041,
  currency: "USD",
  ttftMs: 400,
  outcome: "ok",
  ...overrides,
});

const unknown = (overrides: Partial<TelemetryEntry> = {}) =>
  entry({
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    cacheReused: false,
    costCu: 0,
    ttftMs: 0,
    outcome: "aborted",
    usageStatus: "unknown",
    ...overrides,
  });

describe("측정 합계", () => {
  it("사용량을 알 수 없는 요청은 합계에 더하지 않고 건수로 따로 센다", () => {
    const totals = summarizeTelemetry([entry(), unknown(), unknown()]);

    expect(totals).toMatchObject({
      requestCount: 3,
      unknownUsageCount: 2,
      partialUsageCount: 0,
      newInputTokens: 300,
      outputTokens: 100,
      cacheReadTokens: 600,
      cacheWriteTokens: 100,
    });
    expect(totals.byCurrency).toEqual([
      { currency: "USD", requestCount: 3, cost: 0.0041, unknownUsageCount: 2 },
    ]);
  });

  it("알 수 없는 행에 숫자가 들어 있어도 더하지 않는다", () => {
    const totals = summarizeTelemetry([
      unknown({ inputTokens: 999, outputTokens: 999, costCu: 9 }),
    ]);

    expect(totals.newInputTokens).toBe(0);
    expect(totals.outputTokens).toBe(0);
    expect(totals.byCurrency[0].cost).toBe(0);
  });

  it("일부만 받은 요청은 받은 값을 더하고 건수를 알려 준다", () => {
    const partial = entry({
      outcome: "aborted",
      usageStatus: "partial",
      inputTokens: 25,
      outputTokens: 1,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costCu: 0.00012,
    });
    const totals = summarizeTelemetry([entry(), partial]);

    expect(totals.partialUsageCount).toBe(1);
    expect(totals.unknownUsageCount).toBe(0);
    expect(totals.newInputTokens).toBe(325);
    expect(totals.outputTokens).toBe(101);
    expect(totals.byCurrency[0].cost).toBe(0.00422);
  });

  it("통화별로 따로 더하고, 알 수 없는 건수도 통화별로 센다", () => {
    const totals = summarizeTelemetry([
      entry({ currency: "CU", costCu: 4.97, modelId: "model-b" }),
      entry(),
      unknown({ currency: "CU", modelId: "model-b" }),
    ]);

    expect(totals.byCurrency).toEqual([
      { currency: "CU", requestCount: 2, cost: 4.97, unknownUsageCount: 1 },
      { currency: "USD", requestCount: 1, cost: 0.0041, unknownUsageCount: 0 },
    ]);
  });

  it("작은 금액을 여러 번 더해도 오차가 쌓이지 않는다", () => {
    const rows = Array.from({ length: 10 }, () => entry({ costCu: 0.000001 }));

    expect(summarizeTelemetry(rows).byCurrency[0].cost).toBe(0.00001);
  });

  it("행이 없으면 모두 0이고 통화 목록은 비어 있다", () => {
    expect(summarizeTelemetry([])).toMatchObject({
      requestCount: 0,
      unknownUsageCount: 0,
      byCurrency: [],
    });
  });

  it("isUsageUnknown은 알 수 없는 행만 가린다", () => {
    expect(isUsageUnknown(unknown())).toBe(true);
    expect(isUsageUnknown(entry({ usageStatus: "partial" }))).toBe(false);
    expect(isUsageUnknown(entry())).toBe(false);
  });
});
