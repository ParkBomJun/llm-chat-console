// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  advance,
  assistantBubbles,
  decide,
  messages,
  setup,
  stubAnthropic,
  useClaude,
} from "./useChatSession.testkit";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("도구 루프: 5회 한도", () => {
  it("다섯 번 요청한 뒤 멈추고 이유를 대화에 남긴다", async () => {
    const bodies = stubAnthropic(() => "tool-lookup-only.sse");
    const { result } = setup();
    useClaude(result);
    const rowsBefore = result.current.telemetry.length;

    act(() => {
      result.current.send("Keep checking the worker.");
    });
    await advance(200);

    const all = messages(result);
    const notice = all[all.length - 1];
    expect(bodies.length).toBe(5);
    expect(result.current.isGenerating).toBe(false);
    expect(notice.content).toContain("최대 5회 한도");
    expect(notice).toMatchObject({
      localOnly: true,
      loopStop: { reason: "limit", requestCount: 5, maxRequests: 5 },
    });
    // 다섯 번째 응답이 요청한 도구는 실행하지 않는다.
    const responses = all.filter((m) => m.toolCalls);
    expect(responses.map((m) => m.toolCalls?.[0].status)).toEqual([
      "auto",
      "auto",
      "auto",
      "auto",
      "skipped",
    ]);
    expect(responses.map((m) => m.toolCalls?.[0].skipReason)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      "limit",
    ]);
    expect(result.current.auditLogs.length).toBe(4);
    expect(result.current.telemetry.length).toBe(rowsBefore + 5);
  });
});

describe("도구 루프: 도중 중단", () => {
  it("두 번째 요청을 받는 중에 멈추면 거기서 끝나고 더 요청하지 않는다", async () => {
    const { result } = setup();
    const rowsBefore = result.current.telemetry.length;
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("워커 상태 조회");
    });
    // 첫 응답이 끝나고 두 번째 응답의 글자가 나오는 중
    await advance(3_200);
    expect(assistantBubbles(result).length).toBe(2);
    expect(result.current.isGenerating).toBe(true);

    act(() => result.current.stop());
    await advance(30_000);

    const bubbles = assistantBubbles(result);
    expect(result.current.isGenerating).toBe(false);
    expect(bubbles.length).toBe(2);
    expect(bubbles[1].interruptedBy).toBe("user");
    expect(bubbles[1].content).not.toContain("중단되었습니다");
    expect(bubbles.some((m) => m.isStreaming || m.isWaitingFirstToken)).toBe(false);
    // 끝난 첫 요청의 행과, 끊긴 둘째 요청의 중단 행
    expect(result.current.telemetry.length).toBe(rowsBefore + 2);
    expect(result.current.telemetry.at(-1)).toMatchObject({
      outcome: "aborted",
      usageStatus: "unknown",
    });
  });
});

describe("도구 루프: Anthropic 요청 (fetch 대역)", () => {
  it("승인을 기다리는 사이 시스템 프롬프트를 바꿔도 그 턴에는 처음 값을 보낸다", async () => {
    const bodies = stubAnthropic((index) =>
      index === 1 ? "tool-only.sse" : "text.sse"
    );
    const { result } = setup();
    useClaude(result);
    act(() => result.current.setSystem("First system prompt."));
    act(() => {
      result.current.send("Restart worker-relay-01.");
    });
    await advance(200);
    expect(bodies.length).toBe(1);

    act(() => result.current.setSystem("Edited while waiting."));
    expect(decide(result, "approved")).toBe(true);
    await advance(200);

    expect(bodies.length).toBe(2);
    expect(bodies[1].system).toEqual(bodies[0].system);
    expect(bodies[1].tools).toEqual(bodies[0].tools);
    const sent = bodies[1].messages as { role: string; content: unknown }[];
    expect(sent.map((m) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(sent[2].content).toMatchObject([
      { type: "tool_result", tool_use_id: "toolu_01ToolOnlyExample" },
    ]);
    expect(assistantBubbles(result).pop()?.content).toBe("Hello!");
  });

  it("다음 사용자 메시지에는 지난 도구 호출과 결과를 짝지어 보낸다", async () => {
    const bodies = stubAnthropic((index) =>
      index === 1 ? "tool-lookup-only.sse" : "text.sse"
    );
    const { result } = setup();
    useClaude(result);
    act(() => {
      result.current.send("Check worker-relay-01.");
    });
    await advance(200);
    act(() => {
      result.current.send("Thanks.");
    });
    await advance(200);

    const sent = bodies[2].messages as { role: string; content: unknown }[];
    expect(sent.map((m) => m.role)).toEqual([
      "user",
      "assistant",
      "user",
      "assistant",
      "user",
    ]);
    expect(sent[1].content).toMatchObject([{ type: "tool_use" }]);
    expect(sent[2].content).toMatchObject([{ type: "tool_result" }]);
    expect(sent[4].content).toBe("Thanks.");
  });
});

describe("오류 상태와 재시도", () => {
  it("오류에 code, providerCode, retryable을 따로 싣는다", async () => {
    const { result } = setup();
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("아무 질문", "fake_error");
    });
    await advance(2_000);

    expect(assistantBubbles(result)[0].fakeError).toMatchObject({
      code: "ERR_MOCK_STREAM_INTERRUPTED",
      errorCode: "overloaded",
      providerCode: "ERR_MOCK_STREAM_INTERRUPTED",
      retryable: true,
    });
  });

  it("mock에서 다시 시도하면 정상 응답으로 복구된다", async () => {
    const { result } = setup();
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("오류를 일으켜 주세요");
    });
    await advance(2_000);
    const failed = assistantBubbles(result)[0];

    act(() => {
      result.current.retry(failed.id, failed.fakeError?.retryPrompt ?? "");
    });
    await advance(30_000);

    const last = assistantBubbles(result).pop();
    expect(last?.fakeError).toBeUndefined();
    expect(last?.content).toContain("가상 분석 결과입니다");
  });
});
