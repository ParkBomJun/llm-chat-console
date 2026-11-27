import { describe, expect, it } from "vitest";
import type { ToolDefinition } from "../types";
import { MOCK_CHAR_INTERVAL_MS } from "./mock";
import { collect, expectContractOrder, makeRequest, only } from "./mock.testkit";

describe("mock 어댑터: 정상 응답", () => {
  it("첫 글자, 글자 조각들, 사용량, 종료 순서로 내보낸다", async () => {
    const { events } = await collect(makeRequest("정책을 설명해 주세요."), {
      scenario: "code_reply",
    });
    const deltas = only(events, "text_delta");

    expectContractOrder(events);
    expect(events[0]).toEqual({ type: "first_token", ttftMs: 520 });
    expect(deltas.length).toBe(events.length - 3);
    expect(events[events.length - 2].type).toBe("usage");
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "end_turn",
    });
    expect(only(events, "tool_call")).toEqual([]);
  });

  it("글자 조각은 한 글자씩이고 이어 붙이면 본문이 된다", async () => {
    const { events } = await collect(makeRequest("정책을 설명해 주세요."), {
      scenario: "code_reply",
    });
    const deltas = only(events, "text_delta");
    const text = deltas.map((d) => d.text).join("");

    expect(deltas.every((d) => Array.from(d.text).length === 1)).toBe(true);
    expect(text.startsWith('[model-c] "정책을 설명해 주세요."')).toBe(true);
    expect(text).toContain("maxOutputTokens: 4096");
  });

  it("첫 글자 전에 모델별 시간만큼, 이후 글자 사이마다 14ms씩 기다린다", async () => {
    const { events, delays } = await collect(makeRequest("안녕하세요"), {
      scenario: "code_reply",
    });
    const deltaCount = only(events, "text_delta").length;

    expect(delays[0]).toBe(520);
    expect(delays.slice(1)).toEqual(
      Array.from({ length: deltaCount - 1 }, () => MOCK_CHAR_INTERVAL_MS)
    );
  });

  it("첫 글자 대기는 260ms보다 짧아지지 않는다", async () => {
    const { events } = await collect(
      makeRequest("안녕하세요", { model: "model-a" }),
      { scenario: "code_reply" }
    );
    expect(events[0]).toEqual({ type: "first_token", ttftMs: 260 });
  });

  it("사용량은 프롬프트와 본문 길이로 정해진다", async () => {
    const prompt = "정책을 설명해 주세요.";
    const { events } = await collect(makeRequest(prompt), {
      scenario: "code_reply",
      seed: 2,
    });
    const [{ usage }] = only(events, "usage");
    const deltaCount = only(events, "text_delta").length;

    expect(usage).toEqual({
      inputTokens: prompt.length * 16 + 420,
      outputTokens: Math.round(deltaCount * 1.35),
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
    });
  });

  it("seed가 홀수면 입력을 캐시 읽기로 센다", async () => {
    const { events } = await collect(makeRequest("안녕하세요"), {
      scenario: "code_reply",
      seed: 3,
    });
    const [{ usage }] = only(events, "usage");

    expect(usage.inputTokens).toBe(0);
    expect(usage.cacheReadTokens).toBe(5 * 16 + 420);
  });

  it("같은 요청과 seed면 같은 이벤트가 나온다", async () => {
    const first = await collect(makeRequest("안녕하세요"), { seed: 7 });
    const second = await collect(makeRequest("안녕하세요"), { seed: 7 });
    expect(second.events).toEqual(first.events);
  });
});

describe("mock 어댑터: 도구 요청", () => {
  it("본문이 끝난 뒤 도구 호출, 사용량, 종료 순서로 내보낸다", async () => {
    const { events } = await collect(makeRequest("워커를 살펴봐 주세요."), {
      scenario: "tool_restart",
      seed: 502,
    });
    const types = events.map((e) => e.type);

    expectContractOrder(events);
    expect(types[0]).toBe("first_token");
    expect(types.slice(-3)).toEqual(["tool_call", "usage", "done"]);
    expect(types.lastIndexOf("text_delta")).toBe(types.length - 4);
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "tool_use",
    });
  });

  it("restart_service 호출에 대상, 유예 시간, 사유를 담는다", async () => {
    const { events } = await collect(makeRequest("워커를 살펴봐 주세요."), {
      scenario: "tool_restart",
      seed: 502,
    });
    const [{ call }] = only(events, "tool_call");

    expect(call).toEqual({
      id: "mock-call-502",
      name: "restart_service",
      input: {
        serviceId: "worker-relay-03",
        graceSeconds: 10,
        reason: '사용자 요청("워커를 살펴봐 주세요.")에 따른 안전 재기동',
      },
    });
  });

  it("일반 응답과 같이 seed가 홀수면 입력을 캐시 읽기로 센다", async () => {
    const even = await collect(makeRequest("점검"), {
      scenario: "tool_restart",
      seed: 502,
    });
    const odd = await collect(makeRequest("점검"), {
      scenario: "tool_restart",
      seed: 503,
    });

    expect(only(even.events, "usage")[0].usage.cacheReadTokens).toBe(0);
    expect(only(odd.events, "usage")[0].usage.cacheReadTokens).toBeGreaterThan(0);
  });

  it("auto에서는 재기동 키워드가 있으면 도구를 요청한다", async () => {
    const { events } = await collect(makeRequest("서비스 재기동이 필요합니다."));
    expect(only(events, "tool_call").length).toBe(1);
  });

  it("요청에 없는 도구는 호출하지 않는다", async () => {
    const noTools: ToolDefinition[] = [];
    const { events } = await collect(
      makeRequest("서비스 재기동이 필요합니다.", { tools: noTools }),
      { scenario: "tool_restart" }
    );

    expectContractOrder(events);
    expect(only(events, "tool_call")).toEqual([]);
    expect(events[events.length - 1]).toMatchObject({
      type: "done",
      stopReason: "end_turn",
    });
  });
});
