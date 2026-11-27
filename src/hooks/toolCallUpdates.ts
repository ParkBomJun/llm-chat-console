import type {
  ChatMessage,
  Conversation,
  ToolApprovalCardData,
  ToolCallState,
  ToolSkipReason,
} from "@/types/console";
import type { StreamTarget } from "./conversationUpdates";

function mapMessage(
  conversations: Conversation[],
  target: StreamTarget,
  patch: (message: ChatMessage) => ChatMessage
): Conversation[] {
  return conversations.map((c) =>
    c.id !== target.conversationId
      ? c
      : {
          ...c,
          messages: c.messages.map((m) =>
            m.id === target.messageId ? patch(m) : m
          ),
        }
  );
}

function toApprovalCard(
  call: ToolCallState,
  id: string
): ToolApprovalCardData {
  return {
    id,
    callId: call.callId,
    toolName: call.toolName,
    input: call.input,
    decision: "pending",
  };
}

/** 대화 끝에 메시지를 덧붙인다. */
export function appendMessages(
  conversations: Conversation[],
  conversationId: string,
  messages: ChatMessage[],
  patch: Partial<Pick<Conversation, "summaryTag" | "updatedAt">> = {}
): Conversation[] {
  return conversations.map((c) =>
    c.id !== conversationId
      ? c
      : { ...c, ...patch, messages: [...c.messages, ...messages] }
  );
}

/**
 * 응답이 요청한 도구 호출 한 건을 말풍선에 기록한다.
 * 승인이 필요한 호출이고 이미 떠 있는 대기 카드가 없으면 승인 카드로도 올린다.
 */
export function addToolCall(
  conversations: Conversation[],
  target: StreamTarget,
  call: ToolCallState,
  approvalCardId: string
): Conversation[] {
  return mapMessage(conversations, target, (m) => {
    const showCard =
      call.requiresApproval && m.toolApproval?.decision !== "pending";
    return {
      ...m,
      toolCalls: [...(m.toolCalls ?? []), call],
      ...(showCard ? { toolApproval: toApprovalCard(call, approvalCardId) } : {}),
    };
  });
}

export interface ToolResultUpdate {
  callId: string;
  status: "auto" | "approved" | "rejected";
  result: { content: string; isError: boolean };
  decidedAt: string;
}

/**
 * 도구 호출의 결과와 결정을 기록한다.
 * 승인 카드가 이 호출의 것이면 결정을 반영하고, 같은 응답에 대기 중인 호출이
 * 더 있으면 카드를 그 호출로 넘긴다.
 */
export function applyToolResult(
  conversations: Conversation[],
  target: StreamTarget,
  update: ToolResultUpdate
): Conversation[] {
  return mapMessage(conversations, target, (m) => {
    const toolCalls = (m.toolCalls ?? []).map((c) =>
      c.callId === update.callId
        ? {
            ...c,
            status: update.status,
            result: update.result,
            decidedAt: update.decidedAt,
          }
        : c
    );
    let toolApproval = m.toolApproval;
    if (
      toolApproval &&
      toolApproval.callId === update.callId &&
      update.status !== "auto"
    ) {
      const nextPending = toolCalls.find((c) => c.status === "pending");
      toolApproval = nextPending
        ? toApprovalCard(nextPending, `${toolApproval.id}-${nextPending.callId}`)
        : { ...toolApproval, decision: update.status, decidedAt: update.decidedAt };
    }
    return { ...m, toolCalls, ...(toolApproval ? { toolApproval } : {}) };
  });
}

/** 메시지 하나에서 결과가 없는 호출을 "실행하지 않음"으로 닫는다. */
export function closeUnresolvedCalls(
  m: ChatMessage,
  decidedAt: string,
  skipReason: ToolSkipReason
): ChatMessage {
  if (!m.toolCalls?.some((c) => !c.result)) return m;
  return {
    ...m,
    toolCalls: m.toolCalls.map((c) =>
      c.result ? c : { ...c, status: "skipped" as const, skipReason, decidedAt }
    ),
    // 대기 중이던 카드는 실행되지 않았으므로 차단된 것으로 닫는다.
    ...(m.toolApproval?.decision === "pending"
      ? {
          toolApproval: {
            ...m.toolApproval,
            decision: "rejected" as const,
            decidedAt,
          },
        }
      : {}),
  };
}

/** 결과가 없는 호출을 "실행하지 않음"으로 닫는다(요청 한도, 중단). */
export function skipUnresolvedToolCalls(
  conversations: Conversation[],
  target: StreamTarget,
  decidedAt: string,
  skipReason: ToolSkipReason
): Conversation[] {
  return mapMessage(conversations, target, (m) =>
    closeUnresolvedCalls(m, decidedAt, skipReason)
  );
}

/** 진행 중이던 턴이 끊겼을 때, 그 턴의 응답들에 남은 미처리 호출을 중단으로 닫는다. */
export function skipToolCallsOfTurn(
  conversations: Conversation[],
  turnId: string,
  decidedAt: string
): Conversation[] {
  let next = conversations;
  for (const c of conversations) {
    for (const m of c.messages) {
      if (m.turnId === turnId && m.toolCalls?.some((call) => !call.result)) {
        next = skipUnresolvedToolCalls(
          next,
          { conversationId: c.id, messageId: m.id },
          decidedAt,
          "aborted"
        );
      }
    }
  }
  return next;
}
