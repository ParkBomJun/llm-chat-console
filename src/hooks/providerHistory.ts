import type { AssistantMessage, ProviderMessage } from "@/core";
import type { ChatMessage } from "@/types/console";

/**
 * 도구 호출로 끝난 응답을 그대로 되돌려 보낼 assistant 메시지로 옮긴다.
 * 화면 상태에는 제공자의 불투명한 값(생각 블록 등)이 없으므로 글자와 도구
 * 호출만 담긴다.
 */
export function toAssistantMessage(message: ChatMessage): AssistantMessage {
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

/**
 * 화면의 대화 기록을 모델에게 보낼 기록으로 바꾼다.
 *
 * - 감사 안내와 화면 전용 안내는 뺀다.
 * - 도구 호출은 결과가 모두 있을 때만 호출과 결과를 짝지어 넣는다. 결과가
 *   빠진 호출을 보내면 API가 거부하므로, 그런 응답은 글자만 넣는다.
 * - 지난 턴의 생각 블록은 넣지 않는다(생략은 허용된다). 생각 블록은 도구
 *   루프가 도는 동안에만 그 턴 안에서 되돌려 보낸다.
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
    } else if (m.content) {
      history.push({ role: "assistant", content: m.content });
    }
  }
  return history;
}
