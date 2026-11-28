import { describe, expect, it } from "vitest";
import type { TokenUsage } from "@/core";
import type { ChatMessage, Conversation } from "@/types/console";
import {
  abortedEntriesForReload,
  fillLateUsage,
  makeTelemetryEntry,
  type TelemetryRecord,
} from "./telemetryEntries";

const USAGE: TokenUsage = {
  inputTokens: 1000,
  outputTokens: 200,
  cacheReadTokens: 500,
  cacheWriteTokens: 0,
};
const AT = "2026-11-28T01:00:00.000Z";

const record = (overrides: Partial<TelemetryRecord> = {}): TelemetryRecord => ({
  id: "tel-7",
  conversationId: "conv-1",
  timestamp: "10:00:00",
  modelId: "claude-opus-5-5",
  usage: USAGE,
  ttftMs: 300,
  outcome: "ok",
  ...overrides,
});

describe("측정 행 만들기", () => {
  it("끝까지 온 응답은 받은 사용량 그대로이고 사용량 표시가 없다", () => {
    const entry = makeTelemetryEntry(record(), 3, AT);

    expect(entry).toMatchObject({
      sequence: 3,
      recordedAt: AT,
      inputTokens: 1500,
      outputTokens: 200,
      cacheReadTokens: 500,
      cacheReused: true,
      currency: "USD",
      outcome: "ok",
    });
    expect(entry.costCu).toBeGreaterThan(0);
    expect("usageStatus" in entry).toBe(false);
  });

  it("사용량 없이 중단된 요청은 알 수 없음이고, 숫자 필드는 0이다", () => {
    const entry = makeTelemetryEntry(
      record({ outcome: "aborted", usage: null, ttftMs: 0 }),
      1,
      AT
    );

    expect(entry).toMatchObject({
      outcome: "aborted",
      usageStatus: "unknown",
      inputTokens: 0,
      outputTokens: 0,
      costCu: 0,
      currency: "USD",
    });
  });

  it("사용량을 받은 뒤 중단된 요청은 받은 값을 쓰고 일부로 표시한다", () => {
    const entry = makeTelemetryEntry(record({ outcome: "aborted" }), 1, AT);

    expect(entry).toMatchObject({ usageStatus: "partial", inputTokens: 1500 });
    expect(entry.costCu).toBeGreaterThan(0);
  });

  it("끝까지 왔는데 사용량이 없으면 0이 아니라 알 수 없음이다", () => {
    const entry = makeTelemetryEntry(record({ usage: null }), 1, AT);

    expect(entry).toMatchObject({ outcome: "ok", usageStatus: "unknown" });
  });
});

describe("오류로 끝난 요청의 측정 행", () => {
  it("응답이 시작되기 전에 거절된 요청은 0이고 사용량 표시가 없다", () => {
    const entry = makeTelemetryEntry(record({ outcome: "error", usage: null }), 1, AT);

    expect(entry).toMatchObject({ outcome: "error", inputTokens: 0, costCu: 0 });
    expect("usageStatus" in entry).toBe(false);
  });

  it("응답이 오다가 난 오류는 받은 사용량이 없으면 알 수 없음이다", () => {
    const entry = makeTelemetryEntry(
      record({ outcome: "error", usage: null, responseStarted: true }),
      1,
      AT
    );

    expect(entry).toMatchObject({ outcome: "error", usageStatus: "unknown", costCu: 0 });
  });

  it("응답이 오다가 난 오류는 받은 사용량이 있으면 그 값을 쓰고 일부로 표시한다", () => {
    const entry = makeTelemetryEntry(
      record({ outcome: "error", responseStarted: true }),
      1,
      AT
    );

    expect(entry).toMatchObject({ usageStatus: "partial", inputTokens: 1500 });
    expect(entry.costCu).toBeGreaterThan(0);
  });
});

describe("끊긴 뒤에 온 사용량 채우기", () => {
  const unknown = makeTelemetryEntry(
    record({ outcome: "aborted", usage: null, ttftMs: 120 }),
    1,
    AT
  );

  it("알 수 없던 행을 받은 값으로 채우고 일부로 바꾼다", () => {
    const [filled] = fillLateUsage([unknown], "tel-7", USAGE);

    expect(filled).toMatchObject({
      id: "tel-7",
      outcome: "aborted",
      usageStatus: "partial",
      inputTokens: 1500,
      outputTokens: 200,
      ttftMs: 120,
    });
    expect(filled.costCu).toBeGreaterThan(0);
  });

  it("행이 없거나 이미 값이 있는 행이면 아무것도 바꾸지 않는다", () => {
    const complete = makeTelemetryEntry(record(), 1, AT);
    const entries = [complete];

    expect(fillLateUsage(entries, "tel-7", { ...USAGE, outputTokens: 9 })).toBe(entries);
    expect(fillLateUsage(entries, "tel-none", USAGE)).toBe(entries);
  });
});

describe("새로 고침으로 끊긴 요청의 행", () => {
  const message = (overrides: Partial<ChatMessage>): ChatMessage => ({
    id: "msg-1",
    role: "assistant",
    content: "",
    timestamp: "10:00:00",
    modelId: "gemini-4-hydrogen",
    ...overrides,
  });
  const conversation = (messages: ChatMessage[]): Conversation => ({
    id: "conv-9",
    title: "t",
    summaryTag: "",
    updatedAt: "",
    selectedModelId: "model-b",
    messages,
  });

  it("받던 중이던 응답마다 알 수 없음 행을 하나씩 만든다", () => {
    const saved = [
      conversation([
        message({ id: "msg-1" }),
        message({ id: "msg-2", isStreaming: true, content: "절반" }),
        message({ id: "msg-3", isWaitingFirstToken: true }),
      ]),
    ];
    const existing = [makeTelemetryEntry(record(), 1, AT)];

    const added = abortedEntriesForReload(saved, existing, "11:00:00", AT);

    expect(added.map((e) => [e.id, e.sequence])).toEqual([
      ["tel-reload-msg-2", 2],
      ["tel-reload-msg-3", 3],
    ]);
    expect(added[0]).toMatchObject({
      conversationId: "conv-9",
      modelId: "gemini-4-hydrogen",
      outcome: "aborted",
      usageStatus: "unknown",
      currency: "USD",
      ttftMs: 0,
      costCu: 0,
    });
  });

  it("이미 행이 있는 응답과, 받던 중이 아닌 응답에는 만들지 않는다", () => {
    const saved = [conversation([message({ id: "msg-2", isStreaming: true })])];
    const [row] = abortedEntriesForReload(saved, [], "11:00:00", AT);

    expect(abortedEntriesForReload(saved, [row], "11:00:01", AT)).toEqual([]);
    expect(
      abortedEntriesForReload([conversation([message({})])], [], "11:00:00", AT)
    ).toEqual([]);
  });
});
