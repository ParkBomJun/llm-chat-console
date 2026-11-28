// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS } from "@/core";
import { TEST_KEY } from "@/core/providers/anthropic.testkit";
import { GEMINI_TEST_KEY } from "@/core/providers/gemini.testkit";
import { stubProviders } from "./useChatSession.storage.testkit";
import { advance, CLAUDE, setup, type Session } from "./useChatSession.testkit";
import { summarizeTelemetry } from "./telemetrySummary";

const GEMINI = GEMINI_MODELS[1].id;

async function sendWith(result: Session, provider: "anthropic" | "gemini") {
  const key = provider === "anthropic" ? TEST_KEY : GEMINI_TEST_KEY;
  act(() => result.current.setProviderKey(provider, key));
  act(() => result.current.createConversation());
  act(() => result.current.changeModel(provider === "anthropic" ? CLAUDE : GEMINI));
  act(() => {
    result.current.send("Hello");
  });
  await advance(30_000);
}

const lastRow = (result: Session) => result.current.telemetry.at(-1);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("오류로 끝난 요청의 사용량 (fetch 대역)", () => {
  it("Anthropic: 응답 도중 오류는 받은 데까지의 사용량을 쓰고 일부로 표시한다", async () => {
    stubProviders({ anthropic: ["stream-error.sse"] });
    const { result } = setup();
    await sendWith(result, "anthropic");

    expect(lastRow(result)).toMatchObject({
      outcome: "error",
      usageStatus: "partial",
      inputTokens: 25,
      outputTokens: 1,
      currency: "USD",
    });
    expect(lastRow(result)?.costCu).toBeGreaterThan(0);
  });

  it("Gemini: 응답 도중 오류는 사용량이 오지 않으므로 알 수 없음이다", async () => {
    stubProviders({ gemini: ["stream-error.sse"] });
    const { result } = setup();
    await sendWith(result, "gemini");

    expect(lastRow(result)).toMatchObject({
      outcome: "error",
      usageStatus: "unknown",
      inputTokens: 0,
      outputTokens: 0,
      costCu: 0,
    });
    const mine = result.current.telemetry.filter(
      (t) => t.conversationId === result.current.activeConversationId
    );
    expect(summarizeTelemetry(mine)).toMatchObject({
      requestCount: 1,
      unknownUsageCount: 1,
    });
    expect(result.current.exportTelemetryCsv("conversation")).toMatch(
      /,USD,,\d*,오류,알 수 없음\r\n$/
    );
  });

  it.each([
    ["anthropic", "error-401.json"],
    ["anthropic", "error-429.json"],
    ["anthropic", "error-529.json"],
    ["gemini", "error-401.json"],
    ["gemini", "error-503.json"],
  ] as const)(
    "%s %s: 응답이 시작되기 전에 거절된 요청은 지금처럼 0으로 둔다",
    async (provider, name) => {
      stubProviders({ [provider]: [name] });
      const { result } = setup();
      await sendWith(result, provider);

      const row = lastRow(result);
      expect(row).toMatchObject({ outcome: "error", inputTokens: 0, costCu: 0 });
      expect(row && "usageStatus" in row).toBe(false);
    }
  );
});
