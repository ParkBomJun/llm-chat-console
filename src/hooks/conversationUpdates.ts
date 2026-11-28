import type { ProviderEvent } from "@/core";
import type {
  ChatMessage,
  Conversation,
  InterruptReason,
} from "@/types/console";

/** 스트림이 채우고 있는 모델 응답 말풍선의 위치 */
export interface StreamTarget {
  conversationId: string;
  messageId: string;
}

export interface StreamEventContext {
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

    case "done":
      if (event.stopReason === "aborted") return conversations;
      return updateMessage(
        conversations,
        target,
        (m) => ({
          ...m,
          isStreaming: false,
          ...(event.message ? { providerMessage: event.message } : {}),
        }),
        () => ({
          summaryTag:
            event.stopReason === "tool_use" ? "도구 실행 중" : "응답 완료",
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
            errorCode: event.error.code,
            ...(event.error.providerCode
              ? { providerCode: event.error.providerCode }
              : {}),
            retryable: event.error.retryable,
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

/** 중단된 대화의 목록 요약. 사유마다 다르다. */
export const INTERRUPTED_SUMMARY: Record<InterruptReason, string> = {
  user: "중단됨",
  key_change: "키 변경으로 중단됨",
  reload: "새로 고침으로 중단됨",
};

/** 응답을 받는 동안에만 맞는 목록 요약. 응답이 멈췄는데 남아 있으면 틀린 표시다. */
export const IN_FLIGHT_SUMMARIES: readonly string[] = [
  "진행 중",
  "응답 생성 중",
  "스트리밍 중",
];

/**
 * 진행 중이던 모든 응답을 중단으로 마무리한다. 본문은 받은 데까지 그대로 두고
 * 사유만 필드에 적는다. 그 대화의 목록 요약도 중단으로 바꾼다("스트리밍 중"이
 * 남지 않게). 바뀐 것이 없는 대화는 같은 객체를 돌려준다.
 */
export function markInterrupted(
  conversations: Conversation[],
  reason: InterruptReason
): Conversation[] {
  return conversations.map((conv) => {
    if (!conv.messages.some((m) => m.isWaitingFirstToken || m.isStreaming)) {
      return conv;
    }
    return {
      ...conv,
      summaryTag: INTERRUPTED_SUMMARY[reason],
      messages: conv.messages.map((m) =>
        m.isWaitingFirstToken || m.isStreaming
          ? {
              ...m,
              isWaitingFirstToken: false,
              isStreaming: false,
              interruptedBy: reason,
            }
          : m
      ),
    };
  });
}

export function markErrorRetried(
  conversations: Conversation[],
  target: StreamTarget
): Conversation[] {
  return updateMessage(conversations, target, (m) =>
    m.fakeError ? { ...m, fakeError: { ...m.fakeError, retried: true } } : m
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
