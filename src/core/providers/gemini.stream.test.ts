import { describe, expect, it } from "vitest";
import { getModelById } from "../models";
import { computeCost } from "../pricing";
import { toTokenUsage } from "./gemini-steps";
import {
  collectGemini,
  fakeGeminiFetch,
  GEMINI_TEST_KEY,
  geminiFixture,
  makeGeminiRequest,
  sseResponse,
} from "./gemini.testkit";
import { expectContractOrder, only } from "./mock.testkit";

const respondWith = (name: string) =>
  fakeGeminiFetch(() => sseResponse(geminiFixture(name)));

describe("Gemini 어댑터: 정상 스트림", () => {
  it("첫 글자, 글자 조각들, 사용량, 종료 순서로 내보낸다", async () => {
    const events = await collectGemini(respondWith("text.sse").fetch);

    expectContractOrder(events);
    expect(events).toEqual([
      { type: "first_token", ttftMs: 100 },
      { type: "text_delta", text: "Hello, my name is Phil" },
      { type: "text_delta", text: ", and I live in Germany." },
      {
        type: "usage",
        usage: {
          inputTokens: 7,
          outputTokens: 12,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
        },
      },
      {
        type: "done",
        stopReason: "end_turn",
        message: {
          role: "assistant",
          content: [
            { type: "text", text: "Hello, my name is Phil, and I live in Germany." },
          ],
        },
      },
    ]);
  });

  it("step.start에 실려 온 첫 글자도 내보내고, 생각 스텝은 화면에 내보내지 않는다", async () => {
    const events = await collectGemini(respondWith("thinking-text.sse").fetch);

    expectContractOrder(events);
    expect(only(events, "text_delta").map((d) => d.text)).toEqual([
      "Based on the clues provided, here",
      " is the answer to your question...",
    ]);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "text_delta",
      "text_delta",
      "usage",
      "done",
    ]);
  });

  it("생각 스텝은 서명과 요약을 조립해 불투명한 값으로 메시지에 싣는다", async () => {
    const events = await collectGemini(respondWith("thinking-text.sse").fetch);
    const [done] = only(events, "done");

    expect(done.message?.content).toEqual([
      {
        type: "opaque",
        provider: "gemini",
        data: {
          type: "thought",
          signature: "EpoGCpcGAXLI2nx/...",
          summary: [
            { type: "text", text: "**Evaluating the clues**\n\nI'm considering..." },
          ],
        },
      },
      {
        type: "text",
        text: "Based on the clues provided, here is the answer to your question...",
      },
    ]);
  });

  it("출력 한도로 끝나면 max_tokens로 끝난다", async () => {
    const events = await collectGemini(respondWith("max-tokens.sse").fetch);

    expectContractOrder(events);
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "max_tokens",
    });
  });
});

describe("Gemini 어댑터: 요청", () => {
  it("키를 x-goog-api-key 헤더로 보내고 상태 없는 스트리밍으로 요청한다", async () => {
    const { fetch, requests } = respondWith("text.sse");
    await collectGemini(fetch, makeGeminiRequest({ system: "You are a console." }));

    const [request] = requests;
    expect(requests.length).toBe(1);
    expect(new URL(request.url).hostname).toBe("generativelanguage.googleapis.com");
    expect(new URL(request.url).pathname.endsWith("/interactions")).toBe(true);
    expect(request.headers.get("x-goog-api-key")).toBe(GEMINI_TEST_KEY);
    expect(request.url).not.toContain(GEMINI_TEST_KEY);
    expect(request.body).toMatchObject({
      model: "gemini-4-hydrogen",
      store: false,
      stream: true,
      system_instruction: "You are a console.",
      generation_config: { max_output_tokens: 1024 },
      input: [{ type: "user_input", content: [{ type: "text", text: "Hello" }] }],
    });
    // SDK 전용 옵션은 본문에 실리지 않는다.
    expect("automatic_continuation" in request.body).toBe(false);
  });

  it("도구 정의를 function 선언으로 보낸다", async () => {
    const { fetch, requests } = respondWith("text.sse");
    await collectGemini(fetch);

    expect(requests[0].body.tools).toEqual(
      ["get_worker_status", "list_recent_alerts", "restart_service"].map((name) =>
        expect.objectContaining({
          type: "function",
          name,
          parameters: expect.objectContaining({ type: "object" }),
        })
      )
    );
  });
});

describe("Gemini 어댑터: 함수 호출", () => {
  it("인자 조각을 모아 도구 호출 하나로 내보내고 tool_use로 끝난다", async () => {
    const events = await collectGemini(respondWith("function-call.sse").fetch);

    expectContractOrder(events);
    expect(events.map((e) => e.type)).toEqual([
      "first_token",
      "tool_call",
      "usage",
      "done",
    ]);
    expect(only(events, "tool_call")[0].call).toEqual({
      id: "un6k8t18",
      name: "get_worker_status",
      input: { serviceId: "worker-relay-01" },
    });
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "tool_use",
    });
  });

  it("돌려보낼 메시지에 생각 스텝과 함수 호출을 받은 순서대로 담는다", async () => {
    const events = await collectGemini(respondWith("function-call.sse").fetch);
    const [done] = only(events, "done");

    expect(done.message?.content).toEqual([
      {
        type: "opaque",
        provider: "gemini",
        data: { type: "thought", signature: "EpoGCpcGAXLI2nx/..." },
      },
      {
        type: "tool_call",
        call: {
          id: "un6k8t18",
          name: "get_worker_status",
          input: { serviceId: "worker-relay-01" },
        },
      },
    ]);
  });
});

describe("Gemini 어댑터: 사용량 변환", () => {
  it("전체 입력에서 캐시분을 빼고, 생각 토큰을 출력에 더한다", async () => {
    const events = await collectGemini(respondWith("cached-usage.sse").fetch);
    const [{ usage }] = only(events, "usage");

    // total_input 5200 중 cached 4096, output 20 + thought 35
    expect(usage).toEqual({
      inputTokens: 1104,
      outputTokens: 55,
      cacheReadTokens: 4096,
      cacheWriteTokens: 0,
    });
  });

  it("네 항목이 겹치지 않아 합이 API의 총 토큰 수와 같다", () => {
    const usage = toTokenUsage({
      total_input_tokens: 5200,
      total_cached_tokens: 4096,
      total_output_tokens: 20,
      total_thought_tokens: 35,
    });
    const sum =
      usage.inputTokens +
      usage.cacheReadTokens +
      usage.cacheWriteTokens +
      usage.outputTokens;

    expect(sum).toBe(5255);
  });

  it("캐시 필드가 없거나 입력보다 커도 음수가 되지 않는다", () => {
    expect(toTokenUsage({ total_input_tokens: 7, total_output_tokens: 12 })).toEqual({
      inputTokens: 7,
      outputTokens: 12,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
    expect(
      toTokenUsage({ total_input_tokens: 10, total_cached_tokens: 50 }).inputTokens
    ).toBe(0);
  });

  it("도구 사용 토큰은 새 입력에 더하고, 합은 여전히 API의 총 토큰 수와 같다", () => {
    // total_tokens 5,555 = 입력 5,200 + 출력 20 + 생각 35 + 도구 사용 300
    const usage = toTokenUsage({
      total_input_tokens: 5200,
      total_cached_tokens: 4096,
      total_output_tokens: 20,
      total_thought_tokens: 35,
      total_tool_use_tokens: 300,
    });

    expect(usage).toEqual({
      inputTokens: 1404,
      outputTokens: 55,
      cacheReadTokens: 4096,
      cacheWriteTokens: 0,
    });
    expect(
      usage.inputTokens + usage.cacheReadTokens + usage.outputTokens
    ).toBe(5555);
  });

  it("도구 사용 토큰은 입력 단가로 계산되고 캐시 읽기에는 섞이지 않는다", () => {
    const { pricing } = getModelById("gemini-4-hydrogen");
    const base = {
      total_input_tokens: 5200,
      total_cached_tokens: 4096,
      total_output_tokens: 20,
      total_thought_tokens: 35,
    };
    const without = computeCost(pricing, toTokenUsage(base));
    const withTools = computeCost(
      pricing,
      toTokenUsage({ ...base, total_tool_use_tokens: 300 })
    );

    // 300 × $1.50 / M
    expect(withTools - without).toBeCloseTo(0.00045, 10);
  });

  it("도구 사용 토큰이 0이거나 없으면 결과가 같다", () => {
    const base = { total_input_tokens: 138, total_output_tokens: 20 };
    expect(toTokenUsage({ ...base, total_tool_use_tokens: 0 })).toEqual(
      toTokenUsage(base)
    );
  });

  it("생각 토큰은 출력 단가로, 캐시분은 캐시 단가로 계산된다", () => {
    const { pricing } = getModelById("gemini-4-hydrogen");
    const usage = toTokenUsage({
      total_input_tokens: 5200,
      total_cached_tokens: 4096,
      total_output_tokens: 20,
      total_thought_tokens: 35,
    });

    // 1,104 × $1.50 + 4,096 × $0.075 + 55 × $7.50 (모두 /M)
    expect(computeCost(pricing, usage)).toBeCloseTo(0.0023757, 10);
  });
});
