/**
 * 제공자 어댑터 계약.
 *
 * 이 파일은 React, DOM, Next.js에 의존하지 않는다. 화면 쪽 코드는 여기 정의된
 * 타입만 보고 어댑터를 다루며, 어댑터 내부 구현은 알지 못한다.
 * 변경 규칙은 docs/ARCHITECTURE.md를 따른다.
 */

/** 제공자 식별자. 지금은 "mock", "anthropic", "gemini"가 있다. */
export type ProviderId = string;

/** 100만 토큰당 단가 */
export interface TokenRates {
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  cacheWritePerMTok: number;
}

/** 모델 단가. 통화 단위는 currency로 구분한다. */
export interface ModelPricing extends TokenRates {
  /** 단가의 단위. mock은 실제 통화가 아닌 가상 연산 단위 "CU"를 쓴다. */
  currency: string;
  /**
   * 프롬프트가 긴 요청에 따로 적용되는 단가. 없으면 길이와 무관하게 같은 단가다.
   * 전체 입력(새 입력 + 캐시 읽기 + 캐시 쓰기)이 thresholdInputTokens를 넘는
   * 요청은 네 항목 모두 이 단가로 계산한다.
   */
  longPrompt?: TokenRates & { thresholdInputTokens: number };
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
  /**
   * 제공자가 이 모델에 무료 등급을 두는지.
   * true여도 pricing은 유료 단가이고 비용은 늘 그 단가로 계산한다. 넣은 키가
   * 어느 등급인지는 응답으로 알 수 없으므로, 무료 등급 키로 쓰면 표시되는
   * 비용이 실제 청구(0)보다 클 수 있다.
   */
  hasFreeTier: boolean;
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

export interface TextPart {
  type: "text";
  text: string;
}

/** 모델이 요청한 도구 호출. assistant 메시지에만 들어간다. */
export interface ToolCallPart {
  type: "tool_call";
  call: ToolCall;
}

/** 도구 실행 결과. user 메시지에만 들어가며, callId는 ToolCall.id와 짝을 이룬다. */
export interface ToolResultPart {
  type: "tool_result";
  callId: string;
  content: string;
  /** 실행이 실패했거나 사용자가 거절했으면 true */
  isError?: boolean;
}

/**
 * 제공자가 다음 요청에서 그대로 돌려받아야 하는 값. assistant 메시지에만 들어간다.
 * (예: 도구 결과를 돌려보낼 때 함께 보내야 하는 모델의 생각 블록)
 * 계약은 data의 내용을 해석하지 않는다. 만든 어댑터만 읽고, 받은 그대로
 * 원래 자리에 되돌려 보낸다. provider가 다른 어댑터는 이 조각을 건너뛴다.
 */
export interface OpaquePart {
  type: "opaque";
  provider: ProviderId;
  data: unknown;
}

export interface UserMessage {
  role: "user";
  content: string | readonly (TextPart | ToolResultPart)[];
}

export interface AssistantMessage {
  role: "assistant";
  content: string | readonly (TextPart | ToolCallPart | OpaquePart)[];
}

/**
 * 대화 기록의 한 메시지.
 * content가 문자열이면 글자만 있는 메시지다. 도구 호출이나 결과가 섞이면
 * 조각 배열로 쓴다. 도구 호출이 있는 assistant 메시지 다음에는 그 호출들의
 * 결과를 모두 담은 user 메시지가 와야 한다.
 */
export type ProviderMessage = UserMessage | AssistantMessage;

export interface ChatRequest {
  /** ModelInfo.id */
  model: string;
  /** 시스템 프롬프트. 제공자가 지원하면 캐시 대상으로 지정한다. */
  system?: string;
  /** 시간순 대화 기록. 마지막 항목이 이번에 답할 사용자 메시지다. */
  messages: readonly ProviderMessage[];
  tools: readonly ToolDefinition[];
  /** 이번 응답에서 생성할 수 있는 출력 토큰 상한 */
  maxOutputTokens: number;
  /** 중단 신호. abort되면 어댑터는 즉시 스트림을 끝낸다. */
  signal: AbortSignal;
}

/**
 * - end_turn: 모델이 스스로 답을 마쳤다.
 * - tool_use: 도구 호출을 요청하고 멈췄다.
 * - max_tokens: maxOutputTokens에 닿아 잘렸다.
 * - aborted: 중단 신호로 끝났다.
 * - other: 그 밖의 이유(거절, 정지 문자열 등). 제공자별 세부 사유는 구분하지 않는다.
 */
export type StopReason =
  | "end_turn"
  | "tool_use"
  | "max_tokens"
  | "aborted"
  | "other";

/**
 * - auth: 키가 없거나 틀렸거나 권한이 없다.
 * - rate_limit: 요청 한도에 걸렸다.
 * - overloaded: 제공자가 과부하 상태다.
 * - network: 연결하지 못했거나 응답 도중 끊겼다.
 * - invalid_request: 요청 형식이나 내용이 잘못됐다.
 * - unknown: 위에 해당하지 않는다.
 */
export type ProviderErrorCode =
  | "auth"
  | "rate_limit"
  | "overloaded"
  | "network"
  | "invalid_request"
  | "unknown";

export interface ProviderError {
  code: ProviderErrorCode;
  /** 제공자가 준 원래 오류 식별자. 표시와 진단용이며 분기에는 code를 쓴다. */
  providerCode?: string;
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
 * 1. first_token은 최대 한 번이며, 첫 응답 조각(text_delta 또는 tool_call)
 *    바로 앞에 온다. 글자 없이 도구 호출만 오는 응답에서도 한 번 나온다.
 *    응답 조각이 하나도 없으면 나오지 않는다.
 * 2. text_delta와 tool_call은 first_token 뒤에 0번 이상 온다.
 * 3. usage는 최대 한 번이며, 오면 종료 이벤트 바로 앞에 온다.
 * 4. 스트림은 done 또는 error 중 정확히 하나로 끝나고, 그 뒤에는 아무것도 오지 않는다.
 * 5. 중단되면 done(stopReason: "aborted")으로 끝난다. 이때 usage는 생략할 수 있다.
 * 6. 첫 글자 전에 실패하면 first_token 없이 error가 올 수 있다.
 */
export type ProviderEvent =
  /** 첫 응답 조각 도착. ttftMs는 요청 시작부터 그때까지 걸린 시간이다. */
  | { type: "first_token"; ttftMs: number }
  /** 글자 조각. 받은 순서대로 이어 붙이면 응답 본문이 된다. */
  | { type: "text_delta"; text: string }
  /** 도구 호출 요청. 실행과 승인은 어댑터 밖에서 처리한다. */
  | { type: "tool_call"; call: ToolCall }
  /** 사용량 */
  | { type: "usage"; usage: TokenUsage }
  /**
   * 종료. message는 이번 응답을 대화 기록에 넣을 때 쓸 assistant 메시지다.
   * 조각 순서와 불투명한 값까지 제공자가 준 그대로 담는다. tool_use로 끝났으면
   * 반드시 싣고, 도구 결과를 돌려보낼 때 이 메시지를 고치지 않고 함께 보낸다.
   */
  | { type: "done"; stopReason: StopReason; message?: AssistantMessage }
  /** 오류. elapsedMs는 요청 시작부터 오류까지 걸린 시간이다. */
  | { type: "error"; error: ProviderError; elapsedMs: number };

export interface ProviderAdapter {
  readonly id: ProviderId;
  /**
   * 요청 하나를 처리하며 이벤트를 순서대로 내보낸다.
   * 실패는 예외로 던지지 않고 error 이벤트로 알린다.
   * 키 같은 비밀값은 어떤 이벤트에도 넣지 않는다.
   */
  stream(request: ChatRequest): AsyncIterable<ProviderEvent>;
}
