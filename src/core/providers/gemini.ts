import { GoogleGenAI } from "@google/genai";
import type {
  ChatRequest,
  ProviderAdapter,
  ProviderEvent,
  TokenUsage,
} from "../types";
import {
  connectionLostError,
  fromApiError,
  toProviderError,
} from "./gemini-errors";
import { buildInteractionParams, type GeminiStep } from "./gemini-request";
import {
  appendText,
  parseArguments,
  textOf,
  toAssistantMessage,
  toStopReason,
  toTokenUsage,
  type ApiUsage,
  type StepState,
  type TextItem,
} from "./gemini-steps";

export interface GeminiAdapterOptions {
  /** API 키. 어댑터 안에서만 쓰고 어디에도 저장하거나 기록하지 않는다. */
  apiKey: string;
  /** fetch 구현. 테스트에서 대역을 물릴 때만 바꾼다. */
  fetch?: typeof globalThis.fetch;
  /** 현재 시각(ms). 테스트에서 시간을 고정할 때만 바꾼다. */
  now?: () => number;
}

/** 스트림 이벤트. 이 어댑터가 읽는 필드만 적었다. */
interface SseEvent {
  event_type?: string;
  index?: number;
  step?: GeminiStep;
  delta?: Record<string, unknown> & { type?: string };
  interaction?: { status?: string; usage?: ApiUsage };
  error?: { code?: unknown; message?: unknown };
}

type CreateStream = (
  params: object,
  options: object
) => Promise<AsyncIterable<SseEvent>>;

async function* runGeminiStream(
  create: CreateStream,
  apiKey: string,
  request: ChatRequest,
  now: () => number
): AsyncGenerator<ProviderEvent> {
  const startedAt = now();
  const elapsed = () => Math.round(now() - startedAt);
  const steps = new Map<number, StepState>();
  const { signal } = request;
  let usage: TokenUsage | null = null;
  let status: string | undefined;
  let sawFirstPiece = false;
  let toolCallCount = 0;
  let completed = false;

  if (signal.aborted) {
    yield { type: "done", stopReason: "aborted" };
    return;
  }

  try {
    // 자동 재시도와 자동 이어받기를 끈다. 측정 패널이 요청 한 건을 한 행으로
    // 보여 주기 때문이다.
    const stream = await create(
      { ...buildInteractionParams(request), automatic_continuation: false },
      { signal, retries: { strategy: "none" } }
    );

    for await (const event of stream) {
      if (signal.aborted) break;
      const state = event.index !== undefined ? steps.get(event.index) : undefined;

      switch (event.event_type) {
        case "step.start": {
          if (event.index === undefined || !event.step) break;
          const step = { ...event.step };
          steps.set(event.index, { step, argumentsJson: "" });
          // 첫 글자가 step.start에 실려 올 수 있다.
          const initialText = step.type === "model_output" ? textOf(step) : "";
          if (initialText) {
            if (!sawFirstPiece) {
              sawFirstPiece = true;
              yield { type: "first_token", ttftMs: elapsed() };
            }
            yield { type: "text_delta", text: initialText };
          }
          break;
        }

        case "step.delta": {
          const delta = event.delta;
          if (!state || !delta) break;
          if (delta.type === "text" && typeof delta.text === "string") {
            if (!delta.text) break;
            appendText(state.step, "content", delta.text);
            if (!sawFirstPiece) {
              sawFirstPiece = true;
              yield { type: "first_token", ttftMs: elapsed() };
            }
            yield { type: "text_delta", text: delta.text };
          } else if (delta.type === "arguments_delta") {
            state.argumentsJson += String(delta.arguments ?? "");
          } else if (delta.type === "thought_signature") {
            state.step.signature = delta.signature;
          } else if (delta.type === "thought_summary") {
            const content = delta.content as TextItem | undefined;
            if (content?.type === "text" && content.text) {
              appendText(state.step, "summary", content.text);
            }
          }
          break;
        }

        case "step.stop": {
          if (!state || state.step.type !== "function_call") break;
          const input = parseArguments(state);
          if (!input) break;
          state.step.arguments = input;
          toolCallCount += 1;
          if (!sawFirstPiece) {
            sawFirstPiece = true;
            yield { type: "first_token", ttftMs: elapsed() };
          }
          yield {
            type: "tool_call",
            call: { id: String(state.step.id), name: String(state.step.name), input },
          };
          break;
        }

        case "interaction.completed":
          completed = true;
          status = event.interaction?.status;
          if (event.interaction?.usage) {
            usage = toTokenUsage(event.interaction.usage);
          }
          break;

        case "error":
          // 스트림 도중 오류는 예외가 아니라 이벤트로 온다.
          if (usage) yield { type: "usage", usage };
          yield {
            type: "error",
            error: fromApiError(event.error, undefined, apiKey),
            elapsedMs: elapsed(),
          };
          return;
      }
    }
  } catch (error) {
    if (usage) yield { type: "usage", usage };
    if (signal.aborted) {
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
  if (signal.aborted) {
    yield { type: "done", stopReason: "aborted" };
  } else if (!completed) {
    // interaction.completed 없이 연결이 닫혔다.
    yield { type: "error", error: connectionLostError(), elapsedMs: elapsed() };
  } else if (status === "failed" || status === "cancelled") {
    yield {
      type: "error",
      error: fromApiError({ code: status }, undefined, apiKey),
      elapsedMs: elapsed(),
    };
  } else {
    const ordered = [...steps.entries()].sort(([a], [b]) => a - b).map(([, s]) => s);
    yield {
      type: "done",
      stopReason: toStopReason(status, toolCallCount > 0),
      message: toAssistantMessage(ordered),
    };
  }
}

/**
 * Gemini Interactions API 어댑터. 브라우저에서 직접 호출한다.
 *
 * 공식 SDK(@google/genai)로 POST /interactions를 스트리밍 호출하며, 키는
 * `x-goog-api-key` 헤더로 실린다. store: false로 서버에 대화를 남기지 않고
 * 기록 전체를 매번 보낸다. 키가 브라우저에 노출되므로 사용자가 자기 키를 직접
 * 넣는 용도로만 쓴다.
 */
export function createGeminiAdapter(options: GeminiAdapterOptions): ProviderAdapter {
  const { apiKey, now = () => Date.now() } = options;
  const client = new GoogleGenAI({
    apiKey,
    ...(options.fetch ? { httpOptions: { fetch: options.fetch } } : {}),
  });
  // SDK의 요청 타입 대신 이 어댑터가 만드는 본문 그대로 넘긴다.
  const create = ((params: object, requestOptions: object) =>
    client.interactions.create(
      params as never,
      requestOptions as never
    )) as unknown as CreateStream;

  return {
    id: "gemini",
    stream: (request) => runGeminiStream(create, apiKey, request, now),
  };
}
