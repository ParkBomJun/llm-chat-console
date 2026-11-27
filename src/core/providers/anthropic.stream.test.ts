import { describe, expect, it } from "vitest";
import { computeCost } from "../pricing";
import { getModelById } from "../models";
import {
  collect,
  fakeFetch,
  fixture,
  makeRequest,
  sseResponse,
  TEST_KEY,
} from "./anthropic.testkit";
import { expectContractOrder, only } from "./mock.testkit";

describe("Anthropic 어댑터: 정상 스트림", () => {
  it("첫 글자, 글자 조각들, 사용량, 종료 순서로 내보낸다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("text.sse")));
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(events).toEqual([
      { type: "first_token", ttftMs: 100 },
      { type: "text_delta", text: "Hello" },
      { type: "text_delta", text: "!" },
      {
        type: "usage",
        usage: {
          inputTokens: 25,
          outputTokens: 15,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      },
      {
        type: "done",
        stopReason: "end_turn",
        message: {
          role: "assistant",
          content: [{ type: "text", text: "Hello!" }],
        },
      },
    ]);
  });

  it("생각 블록은 내보내지 않고, 첫 글자 시점은 보이는 글자로 잰다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("thinking.sse")));
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "text_delta",
      "usage",
      "done",
    ]);
    expect(only(events, "text_delta")[0].text).toBe(
      "The greatest common divisor of 1071 and 462 is **21**."
    );
  });

  it("max_tokens로 잘리면 깨진 도구 호출은 버리고 max_tokens로 끝난다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("max-tokens.sse")));
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(only(events, "tool_call")).toEqual([]);
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "max_tokens",
    });
  });
});

describe("Anthropic 어댑터: 요청", () => {
  it("브라우저 직접 호출 헤더와 키를 보내고 스트리밍을 켠다", async () => {
    const { fetch, requests } = fakeFetch(() => sseResponse(fixture("text.sse")));
    await collect(fetch);

    const [request] = requests;
    expect(requests.length).toBe(1);
    expect(request.url).toBe("https://api.anthropic.com/v1/messages");
    // SDK 1.x는 API 키를 Authorization: Bearer로 보낸다.
    expect(request.headers.get("authorization")).toBe(`Bearer ${TEST_KEY}`);
    expect(
      request.headers.get("anthropic-dangerous-direct-browser-access")
    ).toBe("true");
    expect(request.headers.get("anthropic-version")).toBeTruthy();
    expect(request.body.stream).toBe(true);
    expect(request.body.model).toBe("claude-opus-5-5");
    expect(request.body.max_tokens).toBe(1024);
  });

  it("system이 있으면 캐시 대상으로 지정한다", async () => {
    const { fetch, requests } = fakeFetch(() => sseResponse(fixture("text.sse")));
    await collect(fetch, makeRequest({ system: "You are a console." }));

    expect(requests[0].body.system).toEqual([
      {
        type: "text",
        text: "You are a console.",
        cache_control: { type: "ephemeral" },
      },
    ]);
  });

  it("system이 없으면 system을 보내지 않는다", async () => {
    const { fetch, requests } = fakeFetch(() => sseResponse(fixture("text.sse")));
    await collect(fetch);
    expect("system" in requests[0].body).toBe(false);
  });

  it("도구 정의와 도구 호출·결과가 담긴 대화 기록을 API 형식으로 바꾼다", async () => {
    const { fetch, requests } = fakeFetch(() => sseResponse(fixture("text.sse")));
    await collect(
      fetch,
      makeRequest({
        messages: [
          { role: "user", content: "Restart the worker." },
          {
            role: "assistant",
            content: [
              { type: "text", text: "Requesting a restart." },
              {
                type: "tool_call",
                call: {
                  id: "toolu_01",
                  name: "restart_service",
                  input: { serviceId: "worker-relay-01" },
                },
              },
            ],
          },
          {
            role: "user",
            content: [
              {
                type: "tool_result",
                callId: "toolu_01",
                content: "rejected by user",
                isError: true,
              },
            ],
          },
        ],
      })
    );

    const { body } = requests[0];
    expect(body.tools).toEqual(
      ["get_worker_status", "list_recent_alerts", "restart_service"].map((name) =>
        expect.objectContaining({
          name,
          input_schema: expect.objectContaining({ type: "object" }),
        })
      )
    );
    expect(body.messages).toEqual([
      { role: "user", content: "Restart the worker." },
      {
        role: "assistant",
        content: [
          { type: "text", text: "Requesting a restart." },
          {
            type: "tool_use",
            id: "toolu_01",
            name: "restart_service",
            input: { serviceId: "worker-relay-01" },
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_01",
            content: "rejected by user",
            is_error: true,
          },
        ],
      },
    ]);
  });
});

describe("Anthropic 어댑터: 도구 호출", () => {
  it("글자 뒤에 도구 호출을 내보내고 tool_use로 끝난다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("tool-use.sse")));
    const events = await collect(fetch);
    const types = events.map((e) => e.type);

    expectContractOrder(events);
    expect(types.slice(-3)).toEqual(["tool_call", "usage", "done"]);
    expect(
      only(events, "text_delta")
        .map((d) => d.text)
        .join("")
    ).toBe("Okay, let's check the weather for San Francisco, CA:");
    expect(only(events, "tool_call")[0].call).toEqual({
      id: "toolu_01T1x1fJ34qAmk2tNTrN7Up6",
      name: "get_weather",
      input: { location: "San Francisco, CA" },
    });
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "tool_use",
    });
  });

  it("글자 없이 도구 호출만 와도 first_token이 한 번 나온다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("tool-only.sse")));
    const events = await collect(fetch);

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "tool_call",
      "usage",
      "done",
    ]);
    expect(only(events, "tool_call")[0].call.input).toEqual({
      serviceId: "worker-relay-01",
      graceSeconds: 10,
      reason: "lag",
    });
  });
});

describe("Anthropic 어댑터: 캐시 사용량", () => {
  it("캐시 쓰기 토큰을 겹치지 않는 항목으로 옮긴다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("cache-write.sse")));
    const [{ usage }] = only(await collect(fetch), "usage");

    expect(usage).toEqual({
      inputTokens: 8,
      outputTokens: 4,
      cacheReadTokens: 0,
      cacheWriteTokens: 5120,
    });
  });

  it("캐시 읽기 토큰을 옮기고, 종료 이벤트에 없는 입력 항목은 처음 값을 지킨다", async () => {
    const { fetch } = fakeFetch(() => sseResponse(fixture("cache-read.sse")));
    const [{ usage }] = only(await collect(fetch), "usage");

    expect(usage).toEqual({
      inputTokens: 2048,
      outputTokens: 503,
      cacheReadTokens: 1800,
      cacheWriteTokens: 248,
    });
  });

  it("캐시 읽기는 새 입력보다 싸게, 캐시 쓰기는 비싸게 계산된다", async () => {
    const { pricing } = getModelById("claude-opus-5-5");
    const zero = {
      inputTokens: 0,
      outputTokens: 0,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    };
    const fresh = computeCost(pricing, { ...zero, inputTokens: 5120 });
    const write = computeCost(pricing, { ...zero, cacheWriteTokens: 5120 });
    const read = computeCost(pricing, { ...zero, cacheReadTokens: 5120 });

    expect(read).toBeLessThan(fresh);
    expect(write).toBeGreaterThan(fresh);
    expect(write).toBeCloseTo(0.0256, 10);
  });
});
