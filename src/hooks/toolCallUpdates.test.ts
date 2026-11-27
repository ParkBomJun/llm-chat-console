import { describe, expect, it } from "vitest";
import type { Conversation, ToolCallState } from "@/types/console";
import { skipToolCallsOfTurn, skipUnresolvedToolCalls } from "./toolCallUpdates";

const call = (callId: string, done: boolean): ToolCallState => ({
  callId,
  toolName: "get_worker_status",
  input: {},
  requiresApproval: false,
  status: done ? "auto" : "pending",
  ...(done ? { result: { content: "ok", isError: false } } : {}),
});

const conversation = (): Conversation => ({
  id: "c1",
  title: "t",
  summaryTag: "",
  updatedAt: "",
  selectedModelId: "model-a",
  messages: [
    {
      id: "m1",
      role: "assistant",
      content: "",
      timestamp: "",
      turnId: "turn-1",
      toolCalls: [call("a", true), call("b", false)],
    },
  ],
});

const callsOf = (conversations: Conversation[]) =>
  conversations[0].messages[0].toolCalls ?? [];

describe("실행하지 않은 도구 호출의 사유", () => {
  it("요청 한도로 멈추면 남은 호출에 limit을 싣는다", () => {
    const next = skipUnresolvedToolCalls(
      [conversation()],
      { conversationId: "c1", messageId: "m1" },
      "10:00",
      "limit"
    );

    expect(callsOf(next)[1]).toMatchObject({
      status: "skipped",
      skipReason: "limit",
      decidedAt: "10:00",
    });
  });

  it("턴이 중단되면 남은 호출에 aborted를 싣는다", () => {
    const next = skipToolCallsOfTurn([conversation()], "turn-1", "10:00");

    expect(callsOf(next)[1]).toMatchObject({
      status: "skipped",
      skipReason: "aborted",
    });
  });

  it("이미 실행한 호출에는 사유를 붙이지 않는다", () => {
    const next = skipToolCallsOfTurn([conversation()], "turn-1", "10:00");

    expect(callsOf(next)[0].status).toBe("auto");
    expect(callsOf(next)[0].skipReason).toBeUndefined();
  });
});
