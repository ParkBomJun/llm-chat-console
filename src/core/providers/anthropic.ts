import Anthropic from "@anthropic-ai/sdk";
import type {
  AssistantMessage,
  ChatRequest,
  ProviderAdapter,
  ProviderEvent,
  StopReason,
  TokenUsage,
} from "../types";
import { connectionLostError, toProviderError } from "./anthropic-errors";
import { buildMessageParams } from "./anthropic-request";

export interface AnthropicAdapterOptions {
  /** API 키. 어댑터 안에서만 쓰고 어디에도 저장하거나 기록하지 않는다. */
  apiKey: string;
  /** fetch 구현. 테스트에서 대역을 물릴 때만 바꾼다. */
  fetch?: typeof globalThis.fetch;
  /**
   * 실패한 요청을 SDK가 다시 보내는 횟수. 기본값 0.
   * 측정 패널이 요청 한 건을 한 행으로 보여 주므로 자동 재시도를 끈다.
   */
  maxRetries?: number;
  /** 현재 시각(ms). 테스트에서 시간을 고정할 때만 바꾼다. */
  now?: () => number;
}

type ApiUsage = Partial<
  Record<
    | "input_tokens"
    | "output_tokens"
    | "cache_read_input_tokens"
    | "cache_creation_input_tokens",
    number | null
  >
>;

/**
 * API 사용량을 계약 형식으로 옮긴다.
 * API의 input_tokens는 마지막 캐시 지점 뒤의 입력만 세므로 세 입력 항목이
 * 이미 서로 겹치지 않는다. message_delta의 값은 누적값이라 덮어쓴다.
 */
function mergeUsage(current: TokenUsage | null, next: ApiUsage): TokenUsage {
  const base = current ?? {
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
  };
  return {
    inputTokens: next.input_tokens ?? base.inputTokens,
    outputTokens: next.output_tokens ?? base.outputTokens,
    cacheReadTokens: next.cache_read_input_tokens ?? base.cacheReadTokens,
    cacheWriteTokens: next.cache_creation_input_tokens ?? base.cacheWriteTokens,
  };
}

function toStopReason(reason: string | null): StopReason {
  switch (reason) {
    case "end_turn":
    case "tool_use":
    case "max_tokens":
      return reason;
    default:
      // stop_sequence, pause_turn, refusal, model_context_window_exceeded 등
      return "other";
  }
}

/**
 * 응답을 대화 기록에 그대로 넣을 수 있는 assistant 메시지로 옮긴다.
 * 블록 순서를 지킨다. 글자와 도구 호출 말고는(생각 블록, 가려진 생각 블록 등)
 * 해석하지 않고 불투명한 값으로 싣는다. 도구 결과를 돌려보낼 때 이 블록들을
 * 빠짐없이, 고치지 않고 보내야 한다.
 */
function toAssistantMessage(content: Anthropic.ContentBlock[]): AssistantMessage {
  return {
    role: "assistant",
    content: content.map((block) => {
      if (block.type === "text") {
        return { type: "text" as const, text: block.text };
      }
      if (block.type === "tool_use") {
        return {
          type: "tool_call" as const,
          call: {
            id: block.id,
            name: block.name,
            input: (block.input ?? {}) as Record<string, unknown>,
          },
        };
      }
      return { type: "opaque" as const, provider: "anthropic", data: block };
    }),
  };
}

/** 도구 입력 JSON 조각을 모아 둔 것. 블록이 닫힐 때 한 번에 해석한다. */
interface PendingToolCall {
  id: string;
  name: string;
  json: string;
}

function parseToolInput(json: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = json === "" ? {} : JSON.parse(json);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // max_tokens로 잘린 입력. 깨진 호출은 내보내지 않는다.
    return null;
  }
}

async function* runAnthropicStream(
  client: Anthropic,
  apiKey: string,
  request: ChatRequest,
  now: () => number
): AsyncGenerator<ProviderEvent> {
  const startedAt = now();
  const elapsed = () => Math.round(now() - startedAt);
  const pendingTools = new Map<number, PendingToolCall>();
  let usage: TokenUsage | null = null;
  let stopReason: string | null = null;
  let sawFirstPiece = false;
  let completed = false;
  let message: AssistantMessage | undefined;

  try {
    const stream = client.messages.stream(buildMessageParams(request), {
      signal: request.signal,
    });

    for await (const event of stream) {
      switch (event.type) {
        case "message_start":
          usage = mergeUsage(usage, event.message.usage ?? {});
          break;

        case "content_block_start":
          if (event.content_block.type === "tool_use") {
            pendingTools.set(event.index, {
              id: event.content_block.id,
              name: event.content_block.name,
              json: "",
            });
          }
          break;

        case "content_block_delta":
          if (event.delta.type === "text_delta" && event.delta.text) {
            if (!sawFirstPiece) {
              sawFirstPiece = true;
              yield { type: "first_token", ttftMs: elapsed() };
            }
            yield { type: "text_delta", text: event.delta.text };
          } else if (event.delta.type === "input_json_delta") {
            const pending = pendingTools.get(event.index);
            if (pending) pending.json += event.delta.partial_json;
          }
          // thinking_delta, signature_delta 등은 화면에 내보내지 않는다.
          break;

        case "content_block_stop": {
          const pending = pendingTools.get(event.index);
          if (!pending) break;
          pendingTools.delete(event.index);
          const input = parseToolInput(pending.json);
          if (!input) break;
          if (!sawFirstPiece) {
            sawFirstPiece = true;
            yield { type: "first_token", ttftMs: elapsed() };
          }
          yield {
            type: "tool_call",
            call: { id: pending.id, name: pending.name, input },
          };
          break;
        }

        case "message_delta":
          usage = mergeUsage(usage, event.usage ?? {});
          stopReason = event.delta.stop_reason;
          break;

        case "message_stop":
          completed = true;
          break;
      }
    }
    if (completed) {
      message = toAssistantMessage((await stream.finalMessage()).content);
    }
  } catch (error) {
    if (usage) yield { type: "usage", usage };
    if (request.signal.aborted) {
      yield { type: "done", stopReason: "aborted" };
    } else {
      yield {
        type: "error",
        error: toProviderError(error, apiKey),
        elapsedMs: elapsed(),
      };
    }
    return;
  }

  if (usage) yield { type: "usage", usage };
  if (request.signal.aborted) {
    yield { type: "done", stopReason: "aborted" };
  } else if (!completed) {
    // message_stop 없이 연결이 닫혔다.
    yield { type: "error", error: connectionLostError(), elapsedMs: elapsed() };
  } else {
    yield { type: "done", stopReason: toStopReason(stopReason), message };
  }
}

/**
 * Anthropic Messages API 어댑터. 브라우저에서 직접 호출한다.
 *
 * dangerouslyAllowBrowser는 SDK가 브라우저 직접 호출에 필요한
 * `anthropic-dangerous-direct-browser-access: true` 헤더를 붙이게 한다.
 * 키가 브라우저에 노출되므로 사용자가 자기 키를 직접 넣는 용도로만 쓴다.
 */
export function createAnthropicAdapter(
  options: AnthropicAdapterOptions
): ProviderAdapter {
  const { apiKey, maxRetries = 0, now = () => Date.now() } = options;
  const client = new Anthropic({
    apiKey,
    maxRetries,
    dangerouslyAllowBrowser: true,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  });

  return {
    id: "anthropic",
    stream: (request) => runAnthropicStream(client, apiKey, request, now),
  };
}
