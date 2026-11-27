import { describe, expect, it } from "vitest";
import type { ProviderEvent } from "../types";
import { createGeminiAdapter } from "./gemini";
import {
  collectGemini,
  fakeGeminiFetch,
  GEMINI_TEST_KEY,
  geminiErrorResponse,
  geminiFixture,
  makeGeminiRequest,
  sseResponse,
  steppingClock,
} from "./gemini.testkit";
import { expectContractOrder, only } from "./mock.testkit";

async function failWith(status: number, fixtureName: string) {
  const { fetch, requests } = fakeGeminiFetch(() =>
    geminiErrorResponse(status, fixtureName)
  );
  const events = await collectGemini(fetch);
  expectContractOrder(events);
  expect(events.map((e) => e.type)).toEqual(["error"]);
  return { failure: only(events, "error")[0], requests };
}

describe("Gemini 어댑터: HTTP 오류", () => {
  it("401은 auth로 바꾼다", async () => {
    const { failure } = await failWith(401, "error-401.json");

    expect(failure.error).toEqual({
      code: "auth",
      providerCode: "authentication",
      message: "API 키 인증에 실패했습니다",
      detail: "API key not valid. Please pass a valid API key.",
      retryable: false,
    });
  });

  it("429는 rate_limit으로 바꾸고, 스스로 다시 보내지 않는다", async () => {
    const { failure, requests } = await failWith(429, "error-429.json");

    expect(failure.error).toMatchObject({
      code: "rate_limit",
      providerCode: "rate_limit_exceeded",
      retryable: true,
    });
    expect(requests.length).toBe(1);
  });

  it("503은 overloaded로 바꾼다", async () => {
    const { failure, requests } = await failWith(503, "error-503.json");

    expect(failure.error).toMatchObject({ code: "overloaded", retryable: true });
    expect(requests.length).toBe(1);
  });

  it("본문을 읽을 수 없는 400은 상태 코드로 분류한다", async () => {
    const { fetch } = fakeGeminiFetch(() => new Response("nope", { status: 400 }));
    const [failure] = only(await collectGemini(fetch), "error");

    expect(failure.error.code).toBe("invalid_request");
    expect(failure.error.retryable).toBe(false);
  });
});

describe("Gemini 어댑터: 스트림 도중 오류와 연결 끊김", () => {
  it("스트림 안의 error 이벤트를 오류로 끝낸다", async () => {
    const { fetch } = fakeGeminiFetch(() =>
      sseResponse(geminiFixture("stream-error.sse"))
    );
    const events = await collectGemini(fetch);

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual(["first_token", "text_delta", "error"]);
    expect(only(events, "error")[0].error).toMatchObject({
      code: "unknown",
      providerCode: "gateway_timeout",
      retryable: true,
    });
  });

  it("연결조차 못 하면 network로 끝낸다", async () => {
    const fetch: typeof globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const events = await collectGemini(fetch);

    expect(events.map((e) => e.type)).toEqual(["error"]);
    expect(only(events, "error")[0].error).toMatchObject({
      code: "network",
      retryable: true,
    });
  });

  it("interaction.completed 없이 닫히면 network로 끝낸다", async () => {
    const partial = geminiFixture("text.sse").split("event: interaction.completed")[0];
    const { fetch } = fakeGeminiFetch(() => sseResponse(partial));
    const events = await collectGemini(fetch);

    expectContractOrder(events);
    expect(events[events.length - 1]).toMatchObject({
      type: "error",
      error: { code: "network" },
    });
  });
});

describe("Gemini 어댑터: 중단", () => {
  it("글자를 받는 중에 중단하면 aborted로 끝난다", async () => {
    const controller = new AbortController();
    const partial = geminiFixture("text.sse").split("event: step.stop")[0];
    const { fetch } = fakeGeminiFetch((request) =>
      sseResponse(partial, {
        after: (stream) =>
          request.signal?.addEventListener("abort", () =>
            stream.error(new DOMException("Aborted", "AbortError"))
          ),
      })
    );
    const adapter = createGeminiAdapter({
      apiKey: GEMINI_TEST_KEY,
      fetch,
      now: steppingClock(),
    });
    const events: ProviderEvent[] = [];

    for await (const event of adapter.stream(
      makeGeminiRequest({ signal: controller.signal })
    )) {
      events.push(event);
      if (only(events, "text_delta").length === 2) controller.abort();
    }

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "text_delta",
      "text_delta",
      "done",
    ]);
    expect(events[events.length - 1]).toEqual({ type: "done", stopReason: "aborted" });
  });

  it("이미 중단된 신호로 시작하면 요청을 보내지 않는다", async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetch, requests } = fakeGeminiFetch(() =>
      sseResponse(geminiFixture("text.sse"))
    );
    const events = await collectGemini(
      fetch,
      makeGeminiRequest({ signal: controller.signal })
    );

    expect(events).toEqual([{ type: "done", stopReason: "aborted" }]);
    expect(requests.length).toBe(0);
  });
});

describe("Gemini 어댑터: 키 노출 방지", () => {
  it("어떤 이벤트에도 키가 들어가지 않는다", async () => {
    const scenarios = [
      () => sseResponse(geminiFixture("text.sse")),
      () => sseResponse(geminiFixture("function-call.sse")),
      () => geminiErrorResponse(401, "error-401.json"),
      () => geminiErrorResponse(429, "error-429.json"),
    ];
    for (const respond of scenarios) {
      const events = await collectGemini(fakeGeminiFetch(respond).fetch);
      expect(JSON.stringify(events)).not.toContain(GEMINI_TEST_KEY);
    }
  });

  it("오류 본문이 키를 되돌려 보내도 가린다", async () => {
    const { fetch } = fakeGeminiFetch(
      () =>
        new Response(
          JSON.stringify({
            error: { code: "authentication", message: `Bad key ${GEMINI_TEST_KEY}` },
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        )
    );
    const events = await collectGemini(fetch);

    expect(JSON.stringify(events)).not.toContain(GEMINI_TEST_KEY);
    expect(only(events, "error")[0].error.detail).toBe("Bad key [redacted]");
  });
});
