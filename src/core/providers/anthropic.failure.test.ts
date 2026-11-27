import { describe, expect, it } from "vitest";
import type { ProviderEvent } from "../types";
import { createAnthropicAdapter } from "./anthropic";
import {
  collect,
  errorResponse,
  fakeFetch,
  fixture,
  makeRequest,
  sseResponse,
  steppingClock,
  TEST_KEY,
} from "./anthropic.testkit";
import { expectContractOrder, only } from "./mock.testkit";

async function failWith(status: number, fixtureName: string) {
  const { fetch, requests } = fakeFetch(() => errorResponse(status, fixtureName));
  const events = await collect(fetch);
  expectContractOrder(events);
  expect(events.map((e) => e.type)).toEqual(["error"]);
  return { failure: only(events, "error")[0], requests };
}

describe("Anthropic 어댑터: HTTP 오류", () => {
  it("401은 auth로 바꾼다", async () => {
    const { failure } = await failWith(401, "error-401.json");

    expect(failure.error).toEqual({
      code: "auth",
      providerCode: "authentication_error",
      message: "API 키 인증에 실패했습니다",
      detail: "invalid x-api-key",
      retryable: false,
    });
    expect(failure.elapsedMs).toBe(100);
  });

  it("403도 auth로 바꾼다", async () => {
    const { fetch } = fakeFetch(
      () =>
        new Response(
          JSON.stringify({
            type: "error",
            error: { type: "permission_error", message: "Not allowed." },
          }),
          { status: 403, headers: { "content-type": "application/json" } }
        )
    );
    const [failure] = only(await collect(fetch), "error");
    expect(failure.error.code).toBe("auth");
  });

  it("429는 rate_limit으로 바꾸고 다시 시도할 수 있다고 표시한다", async () => {
    const { failure } = await failWith(429, "error-429.json");

    expect(failure.error.code).toBe("rate_limit");
    expect(failure.error.providerCode).toBe("rate_limit_error");
    expect(failure.error.retryable).toBe(true);
  });

  it("529는 overloaded로 바꾸고 다시 시도할 수 있다고 표시한다", async () => {
    const { failure } = await failWith(529, "error-529.json");

    expect(failure.error.code).toBe("overloaded");
    expect(failure.error.providerCode).toBe("overloaded_error");
    expect(failure.error.retryable).toBe(true);
  });

  it("400은 invalid_request로 바꾼다", async () => {
    const { failure } = await failWith(400, "error-400.json");

    expect(failure.error.code).toBe("invalid_request");
    expect(failure.error.retryable).toBe(false);
  });

  it("본문을 읽을 수 없는 500은 unknown으로 바꾼다", async () => {
    const { fetch } = fakeFetch(() => new Response("oops", { status: 500 }));
    const [failure] = only(await collect(fetch), "error");

    expect(failure.error.code).toBe("unknown");
    expect(failure.error.providerCode).toBe("http_500");
    expect(failure.error.retryable).toBe(true);
  });

  it("실패한 요청을 스스로 다시 보내지 않는다", async () => {
    const { requests } = await failWith(529, "error-529.json");
    expect(requests.length).toBe(1);
  });
});

describe("Anthropic 어댑터: 스트림 도중 오류와 연결 끊김", () => {
  it("스트림 안의 error 이벤트를 받은 사용량과 함께 오류로 끝낸다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("stream-error.sse")));
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "text_delta",
      "usage",
      "error",
    ]);
    expect(only(events, "error")[0].error.code).toBe("overloaded");
  });

  it("연결조차 못 하면 network로 끝낸다", async () => {
    const fetch: typeof globalThis.fetch = async () => {
      throw new TypeError("fetch failed");
    };
    const events = await collect(fetch);

    expect(events.map((e) => e.type)).toEqual(["error"]);
    expect(only(events, "error")[0].error).toMatchObject({
      code: "network",
      retryable: true,
    });
  });

  it("응답 도중 연결이 끊기면 network로 끝낸다", async () => {
    const partial = fixture("text.sse").split("event: content_block_stop")[0];
    const { fetch } = fakeFetch(() =>
      sseResponse(partial, {
        after: (controller) => controller.error(new TypeError("terminated")),
      })
    );
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(events[events.length - 1]).toMatchObject({
      type: "error",
      error: { code: "network", retryable: true },
    });
    expect(only(events, "usage").length).toBe(1);
  });

  it("message_stop 없이 조용히 닫혀도 network로 끝낸다", async () => {
    const partial = fixture("text.sse").split("event: message_delta")[0];
    const { fetch } = fakeFetch(() => sseResponse(partial));
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(events[events.length - 1]).toMatchObject({
      type: "error",
      error: { code: "network" },
    });
  });
});

describe("Anthropic 어댑터: 중단", () => {
  it("글자를 받는 중에 중단하면 aborted로 끝나고 요청에도 신호가 전달된다", async () => {
    const controller = new AbortController();
    const partial = fixture("text.sse").split("event: content_block_stop")[0];
    const { fetch, requests } = fakeFetch((request) =>
      sseResponse(partial, {
        // 본문을 닫지 않고 있다가 중단 신호가 오면 fetch처럼 AbortError를 낸다.
        after: (stream) =>
          request.signal?.addEventListener("abort", () =>
            stream.error(new DOMException("Aborted", "AbortError"))
          ),
      })
    );
    const adapter = createAnthropicAdapter({
      apiKey: TEST_KEY,
      fetch,
      now: steppingClock(),
    });
    const events: ProviderEvent[] = [];

    for await (const event of adapter.stream(
      makeRequest({ signal: controller.signal })
    )) {
      events.push(event);
      if (only(events, "text_delta").length === 2) controller.abort();
    }

    expectContractOrder(events);
    expect(requests[0].signal).not.toBeNull();
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "text_delta",
      "text_delta",
      "usage",
      "done",
    ]);
    expect(events[events.length - 1]).toEqual({
      type: "done",
      stopReason: "aborted",
    });
  });

  it("이미 중단된 신호로 시작하면 요청을 보내지 않고 aborted로 끝난다", async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetch, requests } = fakeFetch(() => sseResponse(fixture("text.sse")));
    const events = await collect(fetch, makeRequest({ signal: controller.signal }));

    expect(events).toEqual([{ type: "done", stopReason: "aborted" }]);
    expect(requests.length).toBe(0);
  });
});

describe("Anthropic 어댑터: 키 노출 방지", () => {
  it("어떤 이벤트에도 키가 들어가지 않는다", async () => {
    const scenarios = [
      () => sseResponse(fixture("text.sse")),
      () => sseResponse(fixture("tool-use.sse")),
      () => errorResponse(401, "error-401.json"),
      () => errorResponse(429, "error-429.json"),
    ];
    for (const respond of scenarios) {
      const events = await collect(fakeFetch(respond).fetch);
      expect(JSON.stringify(events)).not.toContain(TEST_KEY);
    }
  });

  it("오류 본문이 키를 되돌려 보내도 가린다", async () => {
    const { fetch } = fakeFetch(
      () =>
        new Response(
          JSON.stringify({
            type: "error",
            error: {
              type: "authentication_error",
              message: `invalid x-api-key: ${TEST_KEY}`,
            },
          }),
          { status: 401, headers: { "content-type": "application/json" } }
        )
    );
    const events = await collect(fetch);

    expect(JSON.stringify(events)).not.toContain(TEST_KEY);
    expect(only(events, "error")[0].error.detail).toBe(
      "invalid x-api-key: [redacted]"
    );
  });
});
