/**
 * 제공자 어댑터 계약.
 *
 * 이 파일은 React, DOM, Next.js에 의존하지 않는다. 화면 쪽 코드는 여기 정의된
 * 타입만 보고 어댑터를 다루며, 어댑터 내부 구현은 알지 못한다.
 * 변경 규칙은 docs/ARCHITECTURE.md를 따른다.
 */

/** 제공자 식별자. 지금은 "mock" 하나만 있다. */
export type ProviderId = string;

/** 100만 토큰당 단가. 통화 단위는 currency로 구분한다. */
export interface ModelPricing {
  /** 단가의 단위. mock은 실제 통화가 아닌 가상 연산 단위 "CU"를 쓴다. */
  currency: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
}

export interface ModelInfo {
  id: string;
  /** 화면에 보이는 이름 */
  name: string;
  provider: ProviderId;
  pricing: ModelPricing;
  tierLabel: string;
  description: string;
  contextWindowTokens: number;
}

/**
 * 한 요청의 토큰 사용량.
 * 네 항목은 서로 겹치지 않는다. inputTokens는 캐시와 무관하게 새로 처리된
 * 입력만 뜻하고, 전체 입력은 inputTokens + cacheReadTokens + cacheWriteTokens다.
 * 제공자가 다른 방식으로 집계하면 어댑터가 이 형식으로 맞춘다.
 */
export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
}

/** 도구 입력 형식. JSON Schema 객체를 그대로 담는다. */
export type JsonSchema = Readonly<Record<string, unknown>>;

export interface ToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  /** true면 실행 전에 사용자의 승인을 받아야 한다. */
  requiresApproval: boolean;
}

/** 모델이 요청한 도구 호출 한 건 */
export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

export interface ProviderMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatRequest {
  /** ModelInfo.id */
  model: string;
  /** 시간순 대화 기록. 마지막 항목이 이번에 답할 사용자 메시지다. */
  messages: readonly ProviderMessage[];
  tools: readonly ToolDefinition[];
  /** 중단 신호. abort되면 어댑터는 즉시 스트림을 끝낸다. */
  signal: AbortSignal;
}

export type StopReason = "end_turn" | "tool_use" | "aborted";

export interface ProviderError {
  code: string;
  /** 한 줄 요약 */
  message: string;
  detail?: string;
  /** 같은 요청을 다시 보내 볼 만한 오류인지 */
  retryable: boolean;
}

/**
 * 어댑터가 내보내는 이벤트.
 *
 * 순서 규칙
 * 1. first_token은 최대 한 번이며, text_delta와 tool_call보다 먼저 온다.
 * 2. text_delta와 tool_call은 first_token 뒤에 0번 이상 온다.
 * 3. usage는 최대 한 번이며, 오면 종료 이벤트 바로 앞에 온다.
 * 4. 스트림은 done 또는 error 중 정확히 하나로 끝나고, 그 뒤에는 아무것도 오지 않는다.
 * 5. 중단되면 done(stopReason: "aborted")으로 끝난다. 이때 usage는 생략할 수 있다.
 * 6. 첫 글자 전에 실패하면 first_token 없이 error가 올 수 있다.
 */
export type ProviderEvent =
  /** 첫 글자 도착. ttftMs는 요청 시작부터 첫 글자까지 걸린 시간이다. */
  | { type: "first_token"; ttftMs: number }
  /** 글자 조각. 받은 순서대로 이어 붙이면 응답 본문이 된다. */
  | { type: "text_delta"; text: string }
  /** 도구 호출 요청. 실행과 승인은 어댑터 밖에서 처리한다. */
  | { type: "tool_call"; call: ToolCall }
  /** 사용량 */
  | { type: "usage"; usage: TokenUsage }
  /** 종료 */
  | { type: "done"; stopReason: StopReason }
  /** 오류. elapsedMs는 요청 시작부터 오류까지 걸린 시간이다. */
  | { type: "error"; error: ProviderError; elapsedMs: number };

export interface ProviderAdapter {
  readonly id: ProviderId;
  /**
   * 요청 하나를 처리하며 이벤트를 순서대로 내보낸다.
   * 실패는 예외로 던지지 않고 error 이벤트로 알린다.
   */
  stream(request: ChatRequest): AsyncIterable<ProviderEvent>;
}
