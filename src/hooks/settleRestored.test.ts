import { describe, expect, it } from "vitest";
import type { ChatMessage, Conversation, ToolCallState } from "@/types/console";
import { highestUid, settleRestoredConversations } from "./settleRestored";

const call = (overrides: Partial<ToolCallState> = {}): ToolCallState => ({
  callId: "call-1",
  toolName: "restart_service",
  input: { serviceId: "worker-relay-01" },
  requiresApproval: true,
  status: "pending",
  ...overrides,
});

const message = (overrides: Partial<ChatMessage>): ChatMessage => ({
  id: "m1",
  role: "assistant",
  modelId: "claude-opus-5-5",
  content: "Restarting.",
  timestamp: "10:00:00",
  ...overrides,
});

const settle = (m: ChatMessage) => {
  const conversation: Conversation = {
    id: "c1",
    title: "t",
    summaryTag: "응답 생성 중",
    updatedAt: "10:00",
    selectedModelId: "claude-opus-5-5",
    messages: [m],
  };
  const [settled] = settleRestoredConversations([conversation], "11:00:00");
  return { conversation, settled, message: settled.messages[0] };
};

const original = { role: "assistant" as const, content: "Restarting." };
const card = {
  id: "tool-1",
  callId: "call-1",
  toolName: "restart_service",
  input: {},
  decision: "pending" as const,
};

describe("불러온 대화의 승인 대기 호출", () => {
  it("응답이 끝까지 왔고 남은 것이 승인 대기뿐이면 그대로 둔다", () => {
    const { conversation, settled } = settle(
      message({ providerMessage: original, toolCalls: [call()], toolApproval: card })
    );

    expect(settled).toBe(conversation);
  });

  it("받던 중이던 응답의 호출은 만료로 닫고 카드도 닫는다", () => {
    const { message: m, settled } = settle(
      message({ isStreaming: true, toolCalls: [call()], toolApproval: card })
    );

    expect(m.toolCalls?.[0]).toMatchObject({
      status: "skipped",
      skipReason: "expired",
      decidedAt: "11:00:00",
    });
    expect(m.toolApproval?.decision).toBe("rejected");
    expect(m).toMatchObject({ isStreaming: false, interruptedBy: "reload" });
    expect(settled.summaryTag).toBe("새로 고침으로 중단됨");
  });

  it("자동 실행 결과가 기록되지 않은 호출이 섞여 있으면 모두 만료로 닫는다", () => {
    const { message: m } = settle(
      message({
        providerMessage: original,
        toolCalls: [
          call({ callId: "auto-1", toolName: "get_worker_status", requiresApproval: false, status: "auto" }),
          call(),
        ],
        toolApproval: card,
      })
    );

    expect(m.toolCalls?.map((c) => c.skipReason)).toEqual(["expired", "expired"]);
  });

  it("실제 제공자의 응답인데 원본 메시지가 없으면 만료로 닫는다", () => {
    const { message: m } = settle(message({ toolCalls: [call()], toolApproval: card }));

    expect(m.toolCalls?.[0].skipReason).toBe("expired");
  });

  it("mock 응답은 원본 메시지가 없어도 이어 갈 수 있어 그대로 둔다", () => {
    const { conversation, settled } = settle(
      message({ modelId: "model-c", toolCalls: [call()], toolApproval: card })
    );

    expect(settled).toBe(conversation);
  });

  it("이미 결정했거나 닫힌 호출은 건드리지 않는다", () => {
    const { conversation, settled } = settle(
      message({
        toolCalls: [
          call({ status: "approved", result: { content: "ok", isError: false } }),
          call({ callId: "call-2", status: "skipped", skipReason: "limit" }),
        ],
      })
    );

    expect(settled).toBe(conversation);
  });
});

describe("일련번호 이어 가기", () => {
  it("id 끝의 숫자 중 가장 큰 값을 준다", () => {
    expect(highestUid(["msg-501", "conv-01", "tel-1203", "toolu_01Abc", "plain"])).toBe(1203);
    expect(highestUid([])).toBe(0);
  });
});
