// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  advance,
  assistantBubbles,
  decide,
  messages,
  pendingCard,
  sendOnFreshConversation,
  setup,
} from "./useChatSession.testkit";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("도구 루프: 자동 실행", () => {
  it("조회 도구는 승인 없이 실행하고 결과로 답을 이어 간다", async () => {
    const { result } = setup();
    const rowsBefore = result.current.telemetry.length;
    await sendOnFreshConversation(result, "워커 상태 조회");

    const bubbles = assistantBubbles(result);
    expect(result.current.isGenerating).toBe(false);
    expect(bubbles.length).toBe(2);
    expect(bubbles[0].toolCalls).toMatchObject([
      {
        toolName: "get_worker_status",
        requiresApproval: false,
        status: "auto",
        result: { isError: false },
      },
    ]);
    expect(bubbles[0].toolApproval).toBeUndefined();
    expect(bubbles[1].content).toContain("상태 조회 결과입니다");
    expect(bubbles[1]).toMatchObject({ requestIndex: 2, isStreaming: false });
    // 요청 한 건마다 측정 행 하나
    expect(result.current.telemetry.length).toBe(rowsBefore + 2);
    // 감사 로그와 대화에 자동 실행으로 남는다
    expect(result.current.auditLogs[0]).toMatchObject({
      toolName: "get_worker_status",
      resolution: "auto",
      decision: "approved",
      target: bubbles[0].toolCalls?.[0].input.serviceId,
    });
    expect(
      messages(result).filter((m) => m.auditResult?.resolution === "auto").length
    ).toBe(1);
  });
});

describe("도구 루프: 승인과 거절", () => {
  it("재기동은 승인을 기다리며 멈추고, 그동안 스트림은 돌지 않는다", async () => {
    const { result } = setup();
    const rowsBefore = result.current.telemetry.length;
    await sendOnFreshConversation(result, "워커 재기동 요청");

    expect(result.current.isGenerating).toBe(false);
    expect(assistantBubbles(result).length).toBe(1);
    expect(pendingCard(result)?.toolApproval).toMatchObject({
      toolName: "restart_service",
      decision: "pending",
    });
    expect(result.current.telemetry.length).toBe(rowsBefore + 1);
    expect(result.current.auditLogs).toEqual([]);
  });

  it("승인하면 감사 로그에 남기고 실행 결과로 답을 이어 간다", async () => {
    const { result } = setup();
    const rowsBefore = result.current.telemetry.length;
    await sendOnFreshConversation(result, "워커 재기동 요청");

    expect(decide(result, "approved")).toBe(true);
    expect(result.current.isGenerating).toBe(true);
    await advance(30_000);

    const bubbles = assistantBubbles(result);
    expect(bubbles.length).toBe(2);
    expect(bubbles[0].toolApproval?.decision).toBe("approved");
    expect(bubbles[0].toolCalls?.[0]).toMatchObject({
      status: "approved",
      result: { isError: false },
    });
    expect(bubbles[1].content).toContain("재기동이 정상 완료되었습니다");
    expect(result.current.auditLogs[0]).toMatchObject({
      toolName: "restart_service",
      resolution: "approved",
      decision: "approved",
    });
    expect(result.current.telemetry.length).toBe(rowsBefore + 2);
    expect(result.current.isGenerating).toBe(false);
  });

  it("거절하면 오류 결과를 돌려보내고 모델이 이어서 답한다", async () => {
    const { result } = setup();
    await sendOnFreshConversation(result, "워커 재기동 요청");

    expect(decide(result, "rejected")).toBe(true);
    await advance(30_000);

    const bubbles = assistantBubbles(result);
    expect(bubbles[0].toolApproval?.decision).toBe("rejected");
    expect(bubbles[0].toolCalls?.[0]).toMatchObject({
      status: "rejected",
      result: { isError: true },
    });
    expect(bubbles[1].content).toContain("실행되지 않았습니다");
    expect(result.current.auditLogs[0]).toMatchObject({
      resolution: "rejected",
      decision: "rejected",
    });
  });

  it("같은 호출을 두 번 결정할 수 없다", async () => {
    const { result } = setup();
    await sendOnFreshConversation(result, "워커 재기동 요청");
    const cardId = pendingCard(result)?.id ?? "";
    const conversationId = result.current.activeConversationId ?? "";

    decide(result, "approved");
    await advance(30_000);
    let again = true;
    act(() => {
      again = result.current.decideTool(conversationId, cardId, "rejected");
    });

    expect(again).toBe(false);
    expect(result.current.auditLogs.length).toBe(1);
  });

  it("초기 예시 대화에 남아 있던 승인 요청도 결정하면 답을 이어 간다", async () => {
    const { result } = setup();
    const before = assistantBubbles(result).length;

    expect(decide(result, "approved")).toBe(true);
    await advance(30_000);

    const bubbles = assistantBubbles(result);
    expect(bubbles.length).toBe(before + 1);
    expect(bubbles[bubbles.length - 1].content).toContain(
      "재기동이 정상 완료되었습니다"
    );
    expect(result.current.auditLogs[0]).toMatchObject({
      target: "queue-dispatcher-02",
      resolution: "approved",
    });
  });
});
