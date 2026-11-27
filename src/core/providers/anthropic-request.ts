import type Anthropic from "@anthropic-ai/sdk";
import type { ChatRequest, ProviderMessage, ToolDefinition } from "../types";

/**
 * 지금 진행 중인 턴이 시작되는 위치. 도구 결과가 아닌 마지막 user 메시지다.
 * 이 뒤의 assistant 메시지들이 "도구 호출부터 그 결과에 대한 답까지"인 현재 턴이다.
 */
function currentTurnStart(messages: readonly ProviderMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role !== "user") continue;
    if (typeof m.content === "string") return i;
    if (!m.content.some((p) => p.type === "tool_result")) return i;
  }
  return 0;
}

function toContent(
  message: ProviderMessage,
  keepOpaque: boolean
): string | Anthropic.ContentBlockParam[] {
  if (typeof message.content === "string") return message.content;

  const blocks: Anthropic.ContentBlockParam[] = [];
  for (const part of message.content) {
    switch (part.type) {
      case "text":
        // 빈 글자 블록은 API가 거부한다.
        if (part.text) blocks.push({ type: "text", text: part.text });
        break;
      case "tool_call":
        blocks.push({
          type: "tool_use",
          id: part.call.id,
          name: part.call.name,
          input: part.call.input,
        });
        break;
      case "opaque":
        // 이 어댑터가 받아 둔 블록(생각 블록 등)을 원래 자리에 그대로 돌려보낸다.
        // 다른 제공자의 값과 지난 턴의 값은 건너뛴다.
        if (keepOpaque && part.provider === "anthropic") {
          blocks.push(part.data as Anthropic.ContentBlockParam);
        }
        break;
      case "tool_result":
        blocks.push({
          type: "tool_result",
          tool_use_id: part.callId,
          content: part.content,
          ...(part.isError ? { is_error: true } : {}),
        });
        break;
    }
  }
  return blocks;
}

function toTool(tool: ToolDefinition): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    input_schema: { ...tool.inputSchema, type: "object" },
  };
}

/**
 * 계약의 요청을 Messages API 요청 본문으로 바꾼다.
 *
 * system이 있으면 캐시 지점(cache_control)을 붙인다. 캐시는 앞부분 일치로
 * 동작하고 렌더 순서가 tools → system → messages라서, 이 지점 하나로 도구
 * 정의와 시스템 프롬프트가 함께 캐시된다. 모델별 최소 길이(512토큰 등)보다
 * 짧으면 오류 없이 캐시되지 않는다.
 *
 * 생각 블록은 현재 턴의 것만 보낸다. 도구 결과를 돌려보낼 때는 그 턴의 블록이
 * 반드시 있어야 하지만, 지난 턴의 블록은 생략해도 된다. 지난 턴의 블록까지
 * 보내면 그 사이에 system이나 앞선 메시지가 바뀌었을 때(다른 제공자 모델로
 * 바꿔 보낸 경우 포함) 앞부분 검사에 걸려 400이 날 수 있다.
 */
export function buildMessageParams(
  request: ChatRequest
): Anthropic.MessageStreamParams {
  const turnStart = currentTurnStart(request.messages);
  const messages = request.messages
    .map((m, index) => ({
      role: m.role,
      content: toContent(m, index > turnStart),
    }))
    // 불투명한 값만 있던 메시지는 비게 된다. 빈 메시지는 API가 거부한다.
    .filter((m) => m.content.length > 0);

  return {
    model: request.model,
    max_tokens: request.maxOutputTokens,
    messages,
    ...(request.system
      ? {
          system: [
            {
              type: "text" as const,
              text: request.system,
              cache_control: { type: "ephemeral" as const },
            },
          ],
        }
      : {}),
    ...(request.tools.length > 0 ? { tools: request.tools.map(toTool) } : {}),
  };
}
