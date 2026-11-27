import type { AssistantMessage, ProviderMessage } from "@/core";
import type { ChatMessage } from "@/types/console";

/**
 * 응답 하나를 모델에게 되돌려 보낼 assistant 메시지로 옮긴다.
 * 어댑터가 준 원본(providerMessage)이 있으면 그것을 쓴다. 없으면(초기 예시
 * 대화, 도중에 끊긴 응답) 화면에 있는 글자와 도구 호출로 만든다.
 */
export function toAssistantMessage(message: ChatMessage): AssistantMessage {
  if (message.providerMessage) return message.providerMessage;
  return {
    role: "assistant",
    content: [
      ...(message.content
        ? [{ type: "text" as const, text: message.content }]
        : []),
      ...(message.toolCalls ?? []).map((c) => ({
        type: "tool_call" as const,
        call: { id: c.callId, name: c.toolName, input: c.input },
      })),
    ],
  };
}

/** 도구 호출 조각을 뺀 메시지. 남는 조각이 없으면 null. */
function withoutToolCalls(message: AssistantMessage): AssistantMessage | null {
  if (typeof message.content === "string") {
    return message.content ? message : null;
  }
  const content = message.content.filter((p) => p.type !== "tool_call");
  const hasText = content.some((p) => p.type === "text" && p.text);
  return hasText ? { role: "assistant", content } : null;
}

/**
 * 화면의 대화 기록을 모델에게 보낼 기록으로 바꾼다.
 *
 * - 감사 안내와 화면 전용 안내는 뺀다.
 * - 도구 호출은 결과가 모두 있을 때만 호출과 결과를 짝지어 넣는다. 결과가
 *   빠진 호출을 보내면 API가 거부하므로, 그런 응답은 글자만 넣는다.
 * - 제공자의 불투명한 값(생각 블록 등)은 원본 메시지에 든 그대로 싣는다.
 *   어느 값을 실제로 보낼지는 어댑터가 정한다. 다른 제공자의 값은 건너뛰고,
 *   Anthropic은 현재 턴의 값만, Gemini는 지난 턴의 값까지 모두 보낸다.
 */
export function toProviderHistory(messages: ChatMessage[]): ProviderMessage[] {
  const history: ProviderMessage[] = [];
  for (const m of messages) {
    if (m.role === "audit_notice" || m.localOnly) continue;
    if (m.role === "user") {
      if (m.content) history.push({ role: "user", content: m.content });
      continue;
    }

    const calls = m.toolCalls ?? [];
    const resolved = calls.length > 0 && calls.every((c) => c.result);
    if (resolved) {
      history.push(toAssistantMessage(m));
      history.push({
        role: "user",
        content: calls.map((c) => ({
          type: "tool_result" as const,
          callId: c.callId,
          content: c.result?.content ?? "",
          ...(c.result?.isError ? { isError: true } : {}),
        })),
      });
    } else {
      // 끝까지 온 응답은 원본에서 도구 호출만 빼고, 끊긴 응답은 화면의 글자를 쓴다.
      const partial = m.providerMessage
        ? withoutToolCalls(m.providerMessage)
        : m.content
          ? ({ role: "assistant", content: m.content } as const)
          : null;
      if (partial) history.push(partial);
    }
  }
  return history;
}
