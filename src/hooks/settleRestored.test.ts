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

describe("불러온 대화의 중단 문구", () => {
  it("받던 중이던 응답은 본문을 그대로 두고 사유만 필드에 적는다", () => {
    const { message: m } = settle(message({ isStreaming: true, content: "절반" }));

    expect(m).toMatchObject({ content: "절반", isStreaming: false, interruptedBy: "reload" });
  });

  it.each([
    ["받던 글자\n\n*(사용자 요청으로 스트리밍이 중단되었습니다.)*", "받던 글자", "user"],
    ["*(첫 글자 수신 전 사용자에 의해 요청이 취소되었습니다.)*", "", "user"],
    ["받던 글자\n\n*(새로 고침으로 스트리밍이 중단되었습니다.)*", "받던 글자", "reload"],
    ["*(첫 글자 수신 전 새로 고침으로 요청이 중단되었습니다.)*", "", "reload"],
  ])("예전에 본문 끝에 붙여 저장한 문구를 떼고 사유를 필드로 옮긴다: %s", (saved, content, reason) => {
    const { message: m, settled } = settle(message({ content: saved }));

    expect(m).toMatchObject({ content, interruptedBy: reason });
    // 예전 버전은 중단한 뒤에도 받는 중이라는 요약을 남겼다. 사유에 맞게 고친다.
    expect(settled.summaryTag).toBe(reason === "user" ? "중단됨" : "새로 고침으로 중단됨");
  });

  it.each([
    ["user", "중단됨"],
    ["key_change", "키 변경으로 중단됨"],
    ["reload", "새로 고침으로 중단됨"],
  ] as const)("중단된 응답인데 요약이 스트리밍 중으로 저장돼 있으면 고친다: %s", (reason, tag) => {
    const conversation: Conversation = {
      id: "c1",
      title: "t",
      summaryTag: "스트리밍 중",
      updatedAt: "10:00",
      selectedModelId: "claude-opus-5-5",
      messages: [message({ content: "받던 글자", interruptedBy: reason })],
    };

    const [settled] = settleRestoredConversations([conversation], "11:00:00");

    expect(settled.summaryTag).toBe(tag);
    expect(settled.messages[0]).toBe(conversation.messages[0]);
  });

  it("받는 중이 아닌 요약과, 중단되지 않은 대화의 요약은 그대로 둔다", () => {
    const done: Conversation = {
      id: "c1",
      title: "t",
      summaryTag: "오류 복구 필요",
      updatedAt: "10:00",
      selectedModelId: "claude-opus-5-5",
      messages: [message({ interruptedBy: "user" })],
    };
    const plain: Conversation = { ...done, id: "c2", summaryTag: "스트리밍 중", messages: [message({})] };

    const settled = settleRestoredConversations([done, plain], "11:00:00");

    expect(settled[0]).toBe(done);
    expect(settled[1]).toBe(plain);
  });

  it("이미 사유가 적힌 응답은 문구만 떼고 사유를 바꾸지 않는다", () => {
    const { message: m } = settle(
      message({
        content: "글자\n\n*(새로 고침으로 스트리밍이 중단되었습니다.)*",
        interruptedBy: "reload",
      })
    );

    expect(m).toMatchObject({ content: "글자", interruptedBy: "reload" });
  });

  it("문구가 본문 가운데에 있거나 사용자 메시지에 있으면 건드리지 않는다", () => {
    const quoted = "*(사용자 요청으로 스트리밍이 중단되었습니다.)* 라는 문구는 이런 뜻입니다.";
    const fromUser = "*(사용자 요청으로 스트리밍이 중단되었습니다.)*";

    expect(settle(message({ content: quoted })).settled.messages[0].content).toBe(quoted);
    const user = settle(message({ role: "user", content: fromUser }));
    expect(user.settled).toBe(user.conversation);
  });

  it("한 번 정리한 대화를 다시 정리해도 바뀌지 않는다", () => {
    const { settled } = settle(
      message({ content: "글자\n\n*(사용자 요청으로 스트리밍이 중단되었습니다.)*" })
    );

    expect(settleRestoredConversations([settled], "12:00:00")[0]).toBe(settled);
  });
});

describe("일련번호 이어 가기", () => {
  it("id 끝의 숫자 중 가장 큰 값을 준다", () => {
    expect(highestUid(["msg-501", "conv-01", "tel-1203", "toolu_01Abc", "plain"])).toBe(1203);
    expect(highestUid([])).toBe(0);
  });
});
