import type Anthropic from "@anthropic-ai/sdk";
import type { ChatRequest, ProviderMessage, ToolDefinition } from "../types";

function toContent(
  message: ProviderMessage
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
        if (part.provider === "anthropic") {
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
 */
export function buildMessageParams(
  request: ChatRequest
): Anthropic.MessageStreamParams {
  return {
    model: request.model,
    max_tokens: request.maxOutputTokens,
    messages: request.messages.map((m) => ({
      role: m.role,
      content: toContent(m),
    })),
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
