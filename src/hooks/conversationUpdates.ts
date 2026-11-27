import type { ProviderEvent } from "@/core";
import type { ChatMessage, Conversation } from "@/types/console";

/** 스트림이 채우고 있는 모델 응답 말풍선의 위치 */
export interface StreamTarget {
  conversationId: string;
  messageId: string;
}

export interface StreamEventContext {
  /** tool_call 이벤트로 만들 승인 카드의 id */
  toolApprovalId?: string;
  /** error 이벤트 뒤 다시 시도할 때 보낼 프롬프트 */
  retryPrompt?: string;
}

function updateMessage(
  conversations: Conversation[],
  target: StreamTarget,
  patchMessage: (message: ChatMessage) => ChatMessage,
  patchConversation?: (conversation: Conversation) => Partial<Conversation>
): Conversation[] {
  return conversations.map((c) => {
    if (c.id !== target.conversationId) return c;
    const next: Conversation = {
      ...c,
      messages: c.messages.map((m) =>
        m.id === target.messageId ? patchMessage(m) : m
      ),
    };
    return patchConversation ? { ...next, ...patchConversation(next) } : next;
  });
}

/** 어댑터 이벤트 하나를 대화 목록에 반영한다. */
export function applyProviderEvent(
  conversations: Conversation[],
  target: StreamTarget,
  event: ProviderEvent,
  context: StreamEventContext = {}
): Conversation[] {
  switch (event.type) {
    case "first_token":
      return updateMessage(conversations, target, (m) => ({
        ...m,
        isWaitingFirstToken: false,
        isStreaming: true,
      }));

    case "text_delta":
      return updateMessage(
        conversations,
        target,
        (m) => ({ ...m, content: m.content + event.text }),
        () => ({ summaryTag: "스트리밍 중" })
      );

    case "tool_call":
      return updateMessage(conversations, target, (m) => ({
        ...m,
        toolApproval: {
          id: context.toolApprovalId ?? event.call.id,
          toolName: event.call.name,
          input: event.call.input,
          decision: "pending",
        },
      }));

    case "done":
      if (event.stopReason === "aborted") return conversations;
      return updateMessage(
        conversations,
        target,
        (m) => ({ ...m, isStreaming: false }),
        () => ({
          summaryTag:
            event.stopReason === "tool_use" ? "도구 승인 대기" : "응답 완료",
        })
      );

    case "error":
      return updateMessage(
        conversations,
        target,
        (m) => ({
          ...m,
          isWaitingFirstToken: false,
          isStreaming: false,
          fakeError: {
            // 화면에는 제공자가 준 원래 식별자를 먼저 보여 준다.
            code: event.error.providerCode ?? event.error.code,
            title: event.error.message,
            detail: event.error.detail ?? "",
            retryPrompt: context.retryPrompt ?? "",
          },
        }),
        () => ({ summaryTag: "오류 복구 필요" })
      );

    default:
      return conversations;
  }
}

/** 진행 중이던 모든 응답에 사용자 중단 안내를 붙인다. */
export function markInterrupted(conversations: Conversation[]): Conversation[] {
  return conversations.map((conv) => ({
    ...conv,
    messages: conv.messages.map((m) =>
      m.isWaitingFirstToken || m.isStreaming
        ? {
            ...m,
            isWaitingFirstToken: false,
            isStreaming: false,
            content: m.content
              ? `${m.content}\n\n*(사용자 요청으로 스트리밍이 중단되었습니다.)*`
              : "*(첫 글자 수신 전 사용자에 의해 요청이 취소되었습니다.)*",
          }
        : m
    ),
  }));
}

export function markErrorRetried(
  conversations: Conversation[],
  target: StreamTarget
): Conversation[] {
  return updateMessage(conversations, target, (m) =>
    m.fakeError ? { ...m, fakeError: { ...m.fakeError, retried: true } } : m
  );
}

export interface ToolResolution extends StreamTarget {
  decision: "approved" | "rejected";
  decidedAt: string;
  summaryTag: string;
  updatedAt: string;
  notice: ChatMessage;
}

/** 승인 카드에 결정을 기록하고 감사 안내 메시지를 덧붙인다. */
export function resolveToolApproval(
  conversations: Conversation[],
  resolution: ToolResolution
): Conversation[] {
  const { decision, decidedAt, summaryTag, updatedAt, notice } = resolution;
  return updateMessage(
    conversations,
    resolution,
    (m) =>
      m.toolApproval
        ? { ...m, toolApproval: { ...m.toolApproval, decision, decidedAt } }
        : m,
    (c) => ({ summaryTag, updatedAt, messages: [...c.messages, notice] })
  );
}

export interface ExchangeStart {
  conversationId: string;
  /** true면 이 id로 새 대화를 만들어 맨 앞에 둔다. */
  isNewConversation: boolean;
  promptText: string;
  updatedAt: string;
  selectedModelId: string;
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
}

function titleFromPrompt(promptText: string): string {
  return promptText.length > 22 ? `${promptText.slice(0, 22)}…` : promptText;
}

/** 사용자 메시지와 비어 있는 모델 응답 말풍선을 추가한다. */
export function beginExchange(
  conversations: Conversation[],
  start: ExchangeStart
): Conversation[] {
  const { promptText, updatedAt, selectedModelId } = start;
  const added = [start.userMessage, start.assistantMessage];

  if (start.isNewConversation) {
    return [
      {
        id: start.conversationId,
        title: titleFromPrompt(promptText),
        summaryTag: "진행 중",
        updatedAt,
        selectedModelId,
        messages: added,
      },
      ...conversations,
    ];
  }

  return conversations.map((c) =>
    c.id !== start.conversationId
      ? c
      : {
          ...c,
          title: c.messages.length === 0 ? titleFromPrompt(promptText) : c.title,
          summaryTag: "응답 생성 중",
          updatedAt,
          selectedModelId,
          messages: [...c.messages, ...added],
        }
  );
}
