import { describe, expect, it } from "vitest";
import { INITIAL_CONVERSATIONS, INITIAL_TELEMETRY } from "@/mock";
import type { TelemetryEntry } from "@/types/console";
import { buildTelemetryCsv, toCsvRows } from "./telemetryExport";

const entry = (overrides: Partial<TelemetryEntry> = {}): TelemetryEntry => ({
  id: "tel-1",
  conversationId: "conv-01",
  sequence: 1,
  timestamp: "10:00:00",
  recordedAt: "2026-11-28T01:00:00.000Z",
  modelId: "gemini-4-hydrogen",
  inputTokens: 5200,
  outputTokens: 55,
  cacheReadTokens: 4096,
  cacheWriteTokens: 0,
  cacheReused: true,
  costCu: 0.002376,
  currency: "USD",
  ttftMs: 380,
  outcome: "ok",
  ...overrides,
});

describe("측정 내보내기", () => {
  it("전체 입력에서 캐시분을 빼 새 입력으로 쓰고, 제공자와 대화 제목을 채운다", () => {
    const [row] = toCsvRows([entry()], INITIAL_CONVERSATIONS);

    expect(row).toMatchObject({
      time: "2026-11-28T01:00:00.000Z",
      conversationTitle: INITIAL_CONVERSATIONS[0].title,
      provider: "gemini",
      model: "gemini-4-hydrogen",
      inputTokens: 1104,
      cacheReadTokens: 4096,
      cost: 0.002376,
    });
  });

  it("기록 시각이 없는 행은 표시용 시각을, 지워진 대화의 행은 빈 제목을 쓴다", () => {
    const [row] = toCsvRows(
      [entry({ recordedAt: undefined, conversationId: "gone" })],
      INITIAL_CONVERSATIONS
    );

    expect(row).toMatchObject({ time: "10:00:00", conversationTitle: "" });
  });

  it("대화를 지정하면 그 대화의 행만, 지정하지 않으면 전체를 담는다", () => {
    const only = buildTelemetryCsv(INITIAL_TELEMETRY, INITIAL_CONVERSATIONS, "conv-01");
    const all = buildTelemetryCsv(INITIAL_TELEMETRY, INITIAL_CONVERSATIONS);
    const rows = (csv: string) => csv.trimEnd().split("\r\n").length - 1;

    expect(rows(only)).toBe(
      INITIAL_TELEMETRY.filter((t) => t.conversationId === "conv-01").length
    );
    expect(rows(all)).toBe(INITIAL_TELEMETRY.length);
  });

  it("메시지 본문은 들어가지 않는다", () => {
    const csv = buildTelemetryCsv(INITIAL_TELEMETRY, INITIAL_CONVERSATIONS);

    for (const conversation of INITIAL_CONVERSATIONS) {
      for (const m of conversation.messages) {
        if (m.content.length > 20) expect(csv).not.toContain(m.content.slice(0, 20));
      }
    }
  });
});
