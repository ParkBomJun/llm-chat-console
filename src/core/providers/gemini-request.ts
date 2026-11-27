import type { ChatRequest, ProviderMessage } from "../types";

/** Interactions API의 스텝. 이 어댑터가 읽는 필드만 이름 붙였다. */
export type GeminiStep = { type: string } & Record<string, unknown>;

const textContent = (text: string) => [{ type: "text", text }];

/**
 * 대화 기록을 Interactions API의 스텝 배열로 바꾼다(상태 없는 방식).
 *
 * - user 글자 → user_input, 도구 결과 → function_result
 * - assistant 글자 → model_output, 도구 호출 → function_call
 * - 이 어댑터가 받아 둔 불투명한 값(thought 스텝 등)은 원래 자리에 그대로 넣는다.
 *   문서는 상태 없는 방식에서 모델이 만든 thought 스텝을 지난 턴 것까지 모두,
 *   받은 그대로 다시 보내라고 한다. 다른 제공자의 불투명한 값은 건너뛴다.
 */
export function toSteps(messages: readonly ProviderMessage[]): GeminiStep[] {
  const steps: GeminiStep[] = [];
  const callNames = new Map<string, string>();

  for (const message of messages) {
    if (typeof message.content === "string") {
      if (!message.content) continue;
      steps.push(
        message.role === "user"
          ? { type: "user_input", content: textContent(message.content) }
          : { type: "model_output", content: textContent(message.content) }
      );
      continue;
    }

    for (const part of message.content) {
      switch (part.type) {
        case "text":
          if (!part.text) break;
          steps.push({
            type: message.role === "user" ? "user_input" : "model_output",
            content: textContent(part.text),
          });
          break;
        case "tool_call":
          callNames.set(part.call.id, part.call.name);
          steps.push({
            type: "function_call",
            id: part.call.id,
            name: part.call.name,
            arguments: part.call.input,
          });
          break;
        case "tool_result": {
          const name = callNames.get(part.callId);
          steps.push({
            type: "function_result",
            call_id: part.callId,
            ...(name ? { name } : {}),
            result: textContent(part.content),
            ...(part.isError ? { is_error: true } : {}),
          });
          break;
        }
        case "opaque":
          if (part.provider === "gemini") steps.push(part.data as GeminiStep);
          break;
      }
    }
  }
  return steps;
}

/**
 * 계약의 요청을 Interactions API 요청 본문으로 바꾼다.
 * store: false로 서버에 대화를 저장하지 않고, 기록 전체를 매번 보낸다.
 * 캐시는 지정할 것이 없다. Gemini가 앞부분이 같은 요청을 알아서 캐시한다.
 */
export function buildInteractionParams(request: ChatRequest) {
  return {
    model: request.model,
    store: false,
    stream: true,
    ...(request.system ? { system_instruction: request.system } : {}),
    generation_config: { max_output_tokens: request.maxOutputTokens },
    ...(request.tools.length > 0
      ? {
          tools: request.tools.map((tool) => ({
            type: "function",
            name: tool.name,
            description: tool.description,
            parameters: tool.inputSchema,
          })),
        }
      : {}),
    input: toSteps(request.messages),
  };
}
