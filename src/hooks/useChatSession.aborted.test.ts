// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixture, sseResponse } from "@/core/providers/anthropic.testkit";
import type { TelemetryEntry } from "@/types/console";
import {
  advance,
  CLAUDE,
  pendingCard,
  setup,
  useClaude as selectClaude,
  type Session,
} from "./useChatSession.testkit";
import { summarizeTelemetry } from "./telemetrySummary";

const abortError = () => new DOMException("The operation was aborted.", "AbortError");

/**
 * Anthropic fetch 대역. 이름에 따라:
 * - "hang": 중단될 때까지 응답하지 않는다.
 * - "stall:<파일>": 그 고정 응답의 앞 이벤트 넷(message_start와 첫 글자)까지
 *   보내고, 중단될 때까지 멈춰 있는다.
 * - 그 밖: 고정 응답을 끝까지 보낸다.
 */
function stubAnthropic(script: string[]) {
  let count = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const signal =
        input instanceof Request ? input.signal : (init?.signal ?? null);
      const name = script[count++] ?? "text.sse";
      if (name === "hang") {
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener("abort", () => reject(abortError()));
        });
      }
      if (name.startsWith("stall:")) {
        const head = fixture(name.slice(6)).split("\n\n").slice(0, 4).join("\n\n");
        return sseResponse(`${head}\n\n`, {
          after: (controller) =>
            signal?.addEventListener("abort", () => controller.error(abortError())),
        });
      }
      return sseResponse(fixture(name));
    })
  );
}

const rows = (result: Session) => result.current.telemetry;
const abortedRows = (result: Session) =>
  rows(result).filter((t) => t.outcome === "aborted");

function sendWithClaude(result: Session, prompt: string) {
  selectClaude(result);
  act(() => {
    result.current.send(prompt);
  });
}

const UNKNOWN: Partial<TelemetryEntry> = {
  outcome: "aborted",
  usageStatus: "unknown",
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costCu: 0,
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("중단된 요청의 측정 행 (fetch 대역)", () => {
  it("응답이 오기 전에 중단하면 사용량을 알 수 없는 행을 남긴다", async () => {
    stubAnthropic(["hang"]);
    const { result } = setup();
    const before = rows(result).length;
    sendWithClaude(result, "Hello");
    await advance(300);

    act(() => result.current.stop());
    await advance(30_000);

    expect(rows(result)).toHaveLength(before + 1);
    expect(rows(result).at(-1)).toMatchObject({
      ...UNKNOWN,
      conversationId: result.current.activeConversationId,
      modelId: CLAUDE,
      currency: "USD",
      ttftMs: 0,
    });
    expect(rows(result).at(-1)?.recordedAt).toBeTruthy();
  });

  it("사용량 일부를 받은 뒤 중단하면 그 값을 쓰고 일부로 표시한다", async () => {
    stubAnthropic(["stall:text.sse"]);
    const { result } = setup();
    sendWithClaude(result, "Hello");
    await advance(300);
    expect(result.current.isGenerating).toBe(true);

    act(() => result.current.stop());
    // 끊는 순간에는 받은 사용량이 없어 알 수 없음으로 남는다.
    expect(abortedRows(result)).toHaveLength(1);
    expect(abortedRows(result)[0]).toMatchObject(UNKNOWN);
    await advance(30_000);

    // 어댑터가 끊기면서 넘겨준, message_start의 사용량으로 채워진다.
    expect(abortedRows(result)).toHaveLength(1);
    const row = abortedRows(result)[0];
    expect(row).toMatchObject({
      outcome: "aborted",
      usageStatus: "partial",
      inputTokens: 25,
      outputTokens: 1,
      currency: "USD",
    });
    expect(row.costCu).toBeGreaterThan(0);
  });

  it("키를 지워 끊긴 요청도 행을 남긴다", async () => {
    stubAnthropic(["thinking-tool-use.sse", "hang"]);
    const { result } = setup();
    sendWithClaude(result, "Check worker-relay-01.");
    await advance(300);
    const okRows = rows(result).filter((t) => t.outcome === "ok").length;

    act(() => result.current.setProviderKey("anthropic", null));
    await advance(30_000);

    // 끝난 첫 요청의 행은 그대로이고, 걸려 있던 둘째 요청이 중단 행이 된다.
    expect(rows(result).filter((t) => t.outcome === "ok")).toHaveLength(okRows);
    expect(abortedRows(result)).toHaveLength(1);
    expect(abortedRows(result)[0]).toMatchObject({ ...UNKNOWN, modelId: CLAUDE });
  });

  it("대화를 바꿔 끊긴 요청은 보내던 대화의 행으로 남는다", async () => {
    stubAnthropic(["hang"]);
    const { result } = setup();
    sendWithClaude(result, "Hello");
    await advance(300);
    const origin = result.current.activeConversationId;

    act(() => result.current.createConversation());
    await advance(30_000);

    expect(result.current.activeConversationId).not.toBe(origin);
    expect(abortedRows(result)).toHaveLength(1);
    expect(abortedRows(result)[0]).toMatchObject({ ...UNKNOWN, conversationId: origin });
  });

  it("끝까지 온 응답의 행에는 사용량 표시가 없고, 중단 행도 생기지 않는다", async () => {
    stubAnthropic(["text.sse"]);
    const { result } = setup();
    sendWithClaude(result, "Hello");
    await advance(30_000);
    act(() => result.current.stop());

    expect(abortedRows(result)).toEqual([]);
    const last = rows(result).at(-1);
    expect(last).toMatchObject({ outcome: "ok", inputTokens: 25 });
    expect(last && "usageStatus" in last).toBe(false);
  });

  it("승인을 기다리는 동안에는 보낸 요청이 없으므로 대화를 바꿔도 행이 생기지 않는다", async () => {
    stubAnthropic(["thinking-tool-restart.sse"]);
    const { result } = setup();
    sendWithClaude(result, "Restart svc-gateway.");
    await advance(30_000);
    expect(pendingCard(result)).toBeTruthy();
    const count = rows(result).length;

    act(() => result.current.stop());
    act(() => result.current.createConversation());
    await advance(30_000);

    expect(rows(result)).toHaveLength(count);
  });

  it("모두 비우면 끊긴 요청의 행도 남지 않고, 뒤늦게 생기지도 않는다", async () => {
    stubAnthropic(["stall:text.sse"]);
    const { result } = setup();
    sendWithClaude(result, "Hello");
    await advance(300);

    act(() => result.current.clearAll());
    await advance(30_000);

    expect(rows(result)).toEqual([]);
  });

  it("합계와 CSV에서 알 수 없는 요청이 0으로 섞이지 않고 따로 세어진다", async () => {
    stubAnthropic(["text.sse", "hang"]);
    const { result } = setup();
    sendWithClaude(result, "Hello");
    await advance(30_000);
    act(() => {
      result.current.send("Again");
    });
    await advance(300);
    act(() => result.current.stop());
    await advance(30_000);

    const mine = rows(result).filter(
      (t) => t.conversationId === result.current.activeConversationId
    );
    const totals = summarizeTelemetry(mine);
    expect(totals).toMatchObject({
      requestCount: 2,
      unknownUsageCount: 1,
      newInputTokens: 25,
    });
    expect(totals.byCurrency).toEqual([
      { currency: "USD", requestCount: 2, cost: mine[0].costCu, unknownUsageCount: 1 },
    ]);

    const lines = result.current.exportTelemetryCsv("conversation").trimEnd().split("\r\n");
    expect(lines).toHaveLength(3);
    expect(lines[1]).toMatch(/,정상,전체$/);
    expect(lines[2]).toMatch(/,claude-opus-5-5,,,,,USD,,,중단,알 수 없음$/);
  });
});

describe("중단된 요청의 측정 행 (mock)", () => {
  it("글자가 나오던 중에 중단하면 첫 글자 시간은 남고 사용량은 알 수 없음이다", async () => {
    const { result } = setup();
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("긴 설명을 부탁해");
    });
    await advance(1_500);

    act(() => result.current.stop());
    await advance(30_000);

    expect(abortedRows(result)).toHaveLength(1);
    expect(abortedRows(result)[0]).toMatchObject({ ...UNKNOWN, currency: "CU" });
    expect(abortedRows(result)[0].ttftMs).toBeGreaterThan(0);
  });
});
