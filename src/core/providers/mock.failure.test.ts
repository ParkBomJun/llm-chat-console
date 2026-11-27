import { describe, expect, it } from "vitest";
import type { ProviderEvent } from "../types";
import { createMockAdapter, MOCK_ERROR_DELAY_MS } from "./mock";
import {
  collect,
  expectContractOrder,
  instantSleep,
  makeRequest,
  only,
} from "./mock.testkit";

describe("mock 어댑터: 오류", () => {
  it("첫 글자 없이 사용량과 오류만 내보낸다", async () => {
    const prompt = "검증을 시작해 주세요.";
    const { events, delays } = await collect(makeRequest(prompt), {
      scenario: "fake_error",
      seed: 2,
    });

    expectContractOrder(events);
    expect(delays).toEqual([MOCK_ERROR_DELAY_MS]);
    expect(events.map((e) => e.type)).toEqual(["usage", "error"]);
    expect(events[0]).toEqual({
      type: "usage",
      usage: {
        inputTokens: 0,
        outputTokens: 0,
        cacheReadTokens: prompt.length * 14 + 380,
        cacheWriteTokens: 0,
      },
    });
  });

  it("오류에 코드, 요약, 재시도 가능 여부, 경과 시간을 담는다", async () => {
    const { events } = await collect(makeRequest("검증을 시작해 주세요."), {
      scenario: "fake_error",
    });
    const [failure] = only(events, "error");

    expect(failure.elapsedMs).toBe(MOCK_ERROR_DELAY_MS);
    expect(failure.error.code).toBe("overloaded");
    expect(failure.error.providerCode).toBe("ERR_MOCK_STREAM_INTERRUPTED");
    expect(failure.error.message).toBe("가상 스트림 슬롯 응답 지연 한도 초과");
    expect(failure.error.detail).toContain("model-c");
    expect(failure.error.retryable).toBe(true);
  });

  it("auto에서는 오류 키워드가 있으면 오류로 끝난다", async () => {
    const { events } = await collect(makeRequest("타임아웃 상황을 보여 주세요."));
    expect(events[events.length - 1].type).toBe("error");
  });

  it("예외를 던지지 않는다", async () => {
    await expect(
      collect(makeRequest("x"), { scenario: "fake_error" })
    ).resolves.toBeDefined();
  });
});

describe("mock 어댑터: 중단", () => {
  it("첫 글자를 기다리는 중에 중단하면 바로 aborted로 끝난다", async () => {
    const controller = new AbortController();
    const events: ProviderEvent[] = [];
    const startedAt = Date.now();
    // 실제 타이머를 쓴다. 중단하지 않으면 520ms를 기다린다.
    const adapter = createMockAdapter({ scenario: "code_reply" });
    setTimeout(() => controller.abort(), 10);

    for await (const event of adapter.stream(
      makeRequest("안녕하세요", { signal: controller.signal })
    )) {
      events.push(event);
    }

    expect(events).toEqual([{ type: "done", stopReason: "aborted" }]);
    expect(Date.now() - startedAt).toBeLessThan(400);
  });

  it("글자를 내보내는 중에 중단하면 사용량 없이 aborted로 끝난다", async () => {
    const controller = new AbortController();
    const { sleep } = instantSleep();
    const adapter = createMockAdapter({ scenario: "code_reply", sleep });
    const events: ProviderEvent[] = [];

    for await (const event of adapter.stream(
      makeRequest("안녕하세요", { signal: controller.signal })
    )) {
      events.push(event);
      if (only(events, "text_delta").length === 5) controller.abort();
    }

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      ...Array.from({ length: 5 }, () => "text_delta"),
      "done",
    ]);
    expect(events[events.length - 1]).toEqual({
      type: "done",
      stopReason: "aborted",
    });
  });

  it("이미 중단된 신호로 시작하면 aborted만 내보낸다", async () => {
    const controller = new AbortController();
    controller.abort();
    const adapter = createMockAdapter({ scenario: "tool_restart" });
    const events: ProviderEvent[] = [];

    for await (const event of adapter.stream(
      makeRequest("재기동", { signal: controller.signal })
    )) {
      events.push(event);
    }

    expect(events).toEqual([{ type: "done", stopReason: "aborted" }]);
  });
});
