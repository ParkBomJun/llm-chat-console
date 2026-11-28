import type {
  ChatRequest,
  ProviderAdapter,
  TokenUsage,
  ToolTurn,
} from "@/core";
import type { ModelId } from "@/types/console";

export const NO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/** 지금 보내고 있는(또는 마지막으로 보낸) 요청 한 건의 측정값 */
export interface RequestMeter {
  /** 요청을 보냈고 아직 측정 행을 남기지 않았으면 true */
  open: boolean;
  ttftMs: number;
  /** 어댑터가 준 사용량. 아직 받지 못했으면 null */
  usage: TokenUsage | null;
  /** 중단으로 남긴 측정 행의 id. 뒤늦게 온 사용량을 그 행에 채울 때 쓴다. */
  abortedRowId: string | null;
}

export const idleMeter = (): RequestMeter => ({
  open: false,
  ttftMs: 0,
  usage: null,
  abortedRowId: null,
});

/** 도구 결과를 어느 대화에, 어떤 모델 이름으로 기록할지 */
export interface TurnContext {
  conversationId: string;
  modelId: ModelId;
}

/** 사용자 메시지 하나에 대한 도구 루프와, 그 응답을 채우는 말풍선 */
export interface TurnRuntime extends TurnContext {
  turn: ToolTurn;
  /** 오류가 났을 때 다시 보낼 프롬프트 */
  promptText: string;
  /** 지금 채우고 있는(또는 마지막으로 채운) 응답 말풍선 */
  messageId: string;
  /** 이 턴의 요청에 보내는 시스템 프롬프트(없으면 빈 문자열) */
  system: string;
  meter: RequestMeter;
}

export interface TurnStart {
  turnId: string;
  conversationId: string;
  modelId: ModelId;
  promptText: string;
  messageId: string;
  adapter: ProviderAdapter;
  request: Omit<ChatRequest, "signal">;
}
