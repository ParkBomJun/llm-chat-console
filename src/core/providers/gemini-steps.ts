import type { AssistantMessage, StopReason, TokenUsage } from "../types";
import type { GeminiStep } from "./gemini-request";

export type ApiUsage = Partial<
  Record<
    | "total_input_tokens"
    | "total_cached_tokens"
    | "total_output_tokens"
    | "total_thought_tokens"
    | "total_tool_use_tokens",
    number
  >
>;

/**
 * API 사용량을 계약 형식(겹치지 않는 네 항목)으로 옮긴다.
 *
 * - total_input_tokens는 캐시된 부분을 포함한 프롬프트 전체다. 캐시분
 *   (total_cached_tokens)을 빼서 새 입력으로 삼고, 캐시분은 캐시 읽기로 센다.
 * - 캐시는 자동(implicit)이라 쓰기 요금이 따로 없다. 캐시 쓰기는 항상 0이다.
 * - 생각 토큰(total_thought_tokens)은 total_output_tokens에 들어 있지 않고
 *   출력 단가로 과금된다. 둘을 더해 출력으로 센다.
 * - 도구 사용 토큰(total_tool_use_tokens)은 서버 쪽 도구가 모델에게 넣어 준
 *   프롬프트의 토큰이다("tool-use prompt(s)"). total_input_tokens와 따로
 *   보고되고 입력 단가로 과금되므로 새 입력에 더한다. 이 콘솔은 클라이언트
 *   함수 도구만 써서 보통 0이지만, 0이 아니면 비용에서 빠지지 않게 한다.
 */
export function toTokenUsage(usage: ApiUsage): TokenUsage {
  const total = usage.total_input_tokens ?? 0;
  const cached = Math.min(usage.total_cached_tokens ?? 0, total);
  return {
    inputTokens: total - cached + (usage.total_tool_use_tokens ?? 0),
    outputTokens:
      (usage.total_output_tokens ?? 0) + (usage.total_thought_tokens ?? 0),
    cacheReadTokens: cached,
    cacheWriteTokens: 0,
  };
}

/** 스트림으로 받는 스텝 하나를 다시 조립한 것 */
export interface StepState {
  step: GeminiStep;
  /** function_call의 인자 JSON 조각 */
  argumentsJson: string;
}

export type TextItem = { type: string; text?: string };

/** 글자 조각을 content(또는 summary) 배열의 마지막 글자 항목에 이어 붙인다. */
export function appendText(step: GeminiStep, field: "content" | "summary", text: string) {
  const items = Array.isArray(step[field]) ? [...(step[field] as TextItem[])] : [];
  const last = items[items.length - 1];
  if (last?.type === "text") {
    items[items.length - 1] = { ...last, text: (last.text ?? "") + text };
  } else {
    items.push({ type: "text", text });
  }
  step[field] = items;
}

export function textOf(step: GeminiStep): string {
  const items = Array.isArray(step.content) ? (step.content as TextItem[]) : [];
  return items.map((item) => (item.type === "text" ? (item.text ?? "") : "")).join("");
}

export function parseArguments(state: StepState): Record<string, unknown> | null {
  if (state.argumentsJson === "") {
    const initial = state.step.arguments;
    return typeof initial === "object" && initial !== null
      ? (initial as Record<string, unknown>)
      : {};
  }
  try {
    const parsed: unknown = JSON.parse(state.argumentsJson);
    return typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    // 출력 한도로 잘린 인자. 깨진 호출은 내보내지 않는다.
    return null;
  }
}

/**
 * 받은 스텝들을 대화 기록에 넣을 assistant 메시지로 옮긴다.
 * 글자(model_output)와 함수 호출(function_call)은 계약의 조각으로, 그 밖의
 * 스텝(thought 등)은 해석하지 않고 불투명한 값으로 싣는다. 순서를 지킨다.
 */
export function toAssistantMessage(steps: StepState[]): AssistantMessage {
  const content: Exclude<AssistantMessage["content"], string>[number][] = [];
  for (const state of steps) {
    const { step } = state;
    if (step.type === "model_output") {
      const text = textOf(step);
      if (text) content.push({ type: "text", text });
    } else if (step.type === "function_call") {
      const input = parseArguments(state);
      if (input) {
        content.push({
          type: "tool_call",
          call: { id: String(step.id), name: String(step.name), input },
        });
      }
    } else {
      content.push({ type: "opaque", provider: "gemini", data: step });
    }
  }
  return { role: "assistant", content };
}

export function toStopReason(status: string | undefined, hasToolCalls: boolean): StopReason {
  switch (status) {
    case "requires_action":
      return hasToolCalls ? "tool_use" : "other";
    case "completed":
      return hasToolCalls ? "tool_use" : "end_turn";
    case "incomplete":
    case "requires_continuation":
      // max_output_tokens 또는 요청 한 번의 생성 한도에 닿았다.
      return "max_tokens";
    default:
      return "other";
  }
}
