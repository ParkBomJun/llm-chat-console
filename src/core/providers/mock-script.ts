import { messageText } from "../messages";
import {
  GET_WORKER_STATUS_TOOL,
  LIST_RECENT_ALERTS_TOOL,
  RESTART_SERVICE_TOOL,
} from "../tools";
import type {
  ChatRequest,
  ProviderError,
  ProviderMessage,
  TokenUsage,
  ToolCall,
  ToolResultPart,
} from "../types";

/** mock이 흉내 낼 응답 유형. "auto"는 사용자 메시지의 키워드로 고른다. */
export type MockScenario = "auto" | "code_reply" | "tool_restart" | "fake_error";

/** 가짜 오류가 나기까지 걸리는 시간 */
export const MOCK_ERROR_DELAY_MS = 760;
const MIN_TTFT_MS = 260;
const DEFAULT_TTFT_MS = 340;

const TYPICAL_TTFT_MS: Readonly<Record<string, number>> = {
  "model-a": 190,
  "model-b": 340,
  "model-c": 520,
  "model-d": 780,
};

const RESTART_KEYWORDS = ["재시작", "재기동", "restart", "restart_service", "도구"];
const ERROR_KEYWORDS = ["오류", "에러", "실패", "타임아웃", "error"];
const ALERT_KEYWORDS = ["경보", "알림", "alert"];
const STATUS_KEYWORDS = ["조회", "점검", "status"];

type Kind = "text" | "restart" | "alerts" | "status" | "error";

export interface MockPlan {
  delayMs: number;
  text: string;
  toolCall?: ToolCall;
  error?: ProviderError;
  usage: TokenUsage;
}

function resolveKind(
  prompt: string,
  scenario: MockScenario,
  offered: (name: string) => boolean
): Kind {
  const normalized = prompt.toLowerCase();
  const has = (keywords: string[]) =>
    keywords.some((kw) => normalized.includes(kw));
  const wanted: Kind =
    scenario === "tool_restart"
      ? "restart"
      : scenario === "fake_error"
        ? "error"
        : scenario === "code_reply"
          ? "text"
          : has(RESTART_KEYWORDS)
            ? "restart"
            : has(ERROR_KEYWORDS)
              ? "error"
              : has(ALERT_KEYWORDS)
                ? "alerts"
                : has(STATUS_KEYWORDS)
                  ? "status"
                  : "text";
  // 요청에 없는 도구는 호출하지 않는다.
  if (wanted === "restart" && !offered(RESTART_SERVICE_TOOL.name)) return "text";
  if (wanted === "alerts" && !offered(LIST_RECENT_ALERTS_TOOL.name)) return "text";
  if (wanted === "status" && !offered(GET_WORKER_STATUS_TOOL.name)) return "text";
  return wanted;
}

/** 캐시 재사용이면 입력 전체를 캐시 읽기로, 아니면 새 입력으로 센다. */
function buildUsage(
  inputTokens: number,
  outputTokens: number,
  cacheReused: boolean
): TokenUsage {
  return {
    inputTokens: cacheReused ? 0 : inputTokens,
    outputTokens,
    cacheReadTokens: cacheReused ? inputTokens : 0,
    cacheWriteTokens: 0,
  };
}

function outputTokensFor(text: string): number {
  return Math.max(96, Math.round(Array.from(text).length * 1.35));
}

function buildCodeReplyText(prompt: string, model: string): string {
  const trimmed = prompt.trim();
  const topicPreview =
    trimmed.length > 36 ? `${trimmed.slice(0, 36)}…` : trimmed;
  const maxOutputTokens =
    model === "model-a" ? 1024 : model === "model-b" ? 2048 : 4096;

  return `[${model}] "${topicPreview}" 요청에 대한 가상 분석 결과입니다.

핵심 처리 단계를 검증 가능한 순수 구성 코드로 정리했습니다.

\`\`\`typescript
type RoutePolicy = {
  readonly model: "${model}";
  readonly allowCacheReuse: boolean;
  readonly maxOutputTokens: number;
};

export const activePolicy: RoutePolicy = {
  model: "${model}",
  allowCacheReuse: true,
  maxOutputTokens: ${maxOutputTokens},
};
\`\`\`

우측 요청별 측정 패널에서 방금 기록된 토큰 수, 캐시 재사용 여부, 가상 비용(CU), 첫 글자 도달 시간(TTFT)을 바로 확인하실 수 있습니다.`;
}

/** 마지막 메시지가 도구 결과면 그 결과들을, 아니면 null을 돌려준다. */
function trailingToolResults(
  messages: readonly ProviderMessage[]
): ToolResultPart[] | null {
  const last = messages[messages.length - 1];
  if (!last || last.role !== "user" || typeof last.content === "string") {
    return null;
  }
  const results = last.content.filter((p) => p.type === "tool_result");
  return results.length > 0 ? results : null;
}

/** 도구 결과를 받은 뒤 이어서 하는 답 */
function buildFollowUpText(
  messages: readonly ProviderMessage[],
  results: ToolResultPart[],
  model: string
): string {
  const previous = messages[messages.length - 2];
  const calls =
    previous?.role === "assistant" && typeof previous.content !== "string"
      ? previous.content.flatMap((p) => (p.type === "tool_call" ? [p.call] : []))
      : [];
  const callOf = (result: ToolResultPart) =>
    calls.find((c) => c.id === result.callId);

  const lines = results.map((result) => {
    const call = callOf(result);
    const name = call?.name ?? "도구";
    const serviceId = String(call?.input.serviceId ?? "대상 서비스");
    if (result.isError) {
      return `\`${name}\` 호출은 실행되지 않았습니다(거절 또는 실패). \`${serviceId}\`에는 아무 조치도 하지 않았습니다.`;
    }
    switch (name) {
      case RESTART_SERVICE_TOOL.name:
        return `\`${name}\` 실행 결과를 확인했습니다. 가상 워커(\`${serviceId}\`) 재기동이 정상 완료되었습니다.`;
      case GET_WORKER_STATUS_TOOL.name:
        return `\`${serviceId}\` 상태 조회 결과입니다. 대기 배치 64/64, 하트비트 지연 12,480ms로 포화 상태입니다.`;
      case LIST_RECENT_ALERTS_TOOL.name:
        return `\`${serviceId}\`의 최근 경보는 2건입니다. 하트비트 지연 임계치 초과(경고)와 배치 슬롯 포화(정보)입니다.`;
      default:
        return `\`${name}\` 실행 결과를 확인했습니다.`;
    }
  });
  return `[${model}] ${lines.join(" ")} 추가로 필요한 조치가 있으면 알려 주세요.`;
}

/** 요청 하나에 대해 mock이 흘려보낼 대본을 정한다. */
export function buildMockPlan(
  request: ChatRequest,
  scenario: MockScenario,
  seed: number
): MockPlan {
  const { model, messages } = request;
  const delayMs = Math.max(MIN_TTFT_MS, TYPICAL_TTFT_MS[model] ?? DEFAULT_TTFT_MS);
  const cacheReused = seed % 2 === 1;

  const results = trailingToolResults(messages);
  if (results) {
    const text = buildFollowUpText(messages, results, model);
    const resultChars = results.reduce((sum, r) => sum + r.content.length, 0);
    const inputTokens = Math.max(310, Math.round(resultChars / 3) + 640);
    return {
      delayMs,
      text,
      usage: buildUsage(inputTokens, outputTokensFor(text), cacheReused),
    };
  }

  const lastUser = [...messages].reverse().find((m) => m.role === "user");
  const prompt = lastUser ? messageText(lastUser) : "";
  const kind = resolveKind(prompt, scenario, (name) =>
    request.tools.some((t) => t.name === name)
  );

  if (kind === "error") {
    const inputTokens = Math.max(240, prompt.length * 14 + 380);
    return {
      delayMs: MOCK_ERROR_DELAY_MS,
      text: "",
      error: {
        code: "overloaded",
        providerCode: "ERR_MOCK_STREAM_INTERRUPTED",
        message: "가상 스트림 슬롯 응답 지연 한도 초과",
        detail: `선택한 ${model} 가상 라우터에서 시뮬레이션 오류 조건이 발동하여 스트림이 중단되었습니다. 다시 시도를 누르면 정상 스트림으로 복구됩니다.`,
        retryable: true,
      },
      usage: buildUsage(inputTokens, 0, seed % 2 === 0),
    };
  }

  const serviceId = `worker-relay-${String((seed % 4) + 1).padStart(2, "0")}`;
  let text: string;
  let toolCall: ToolCall | undefined;
  if (kind === "restart") {
    text = `[${model}] 입력하신 요청을 분석한 결과 가상 워커(\`${serviceId}\`)의 상태 초기화가 필요합니다. 안전 유예 시간을 포함한 \`${RESTART_SERVICE_TOOL.name}\` 실행 요청을 생성했습니다. 승인 여부를 선택해 주세요.`;
    toolCall = {
      id: `mock-call-${seed}`,
      name: RESTART_SERVICE_TOOL.name,
      input: {
        serviceId,
        graceSeconds: 10,
        reason: `사용자 요청("${prompt.slice(0, 28)}${prompt.length > 28 ? "…" : ""}")에 따른 안전 재기동`,
      },
    };
  } else if (kind === "status") {
    text = `[${model}] 요청을 확인했습니다. 가상 워커(\`${serviceId}\`)의 현재 상태를 \`${GET_WORKER_STATUS_TOOL.name}\`로 조회합니다.`;
    toolCall = {
      id: `mock-call-${seed}`,
      name: GET_WORKER_STATUS_TOOL.name,
      input: { serviceId },
    };
  } else if (kind === "alerts") {
    text = `[${model}] 요청을 확인했습니다. 가상 워커(\`${serviceId}\`)의 최근 경보를 \`${LIST_RECENT_ALERTS_TOOL.name}\`로 조회합니다.`;
    toolCall = {
      id: `mock-call-${seed}`,
      name: LIST_RECENT_ALERTS_TOOL.name,
      input: { serviceId, limit: 5 },
    };
  } else {
    text = buildCodeReplyText(prompt, model);
  }

  const inputTokens = Math.max(310, prompt.length * 16 + 420);
  return {
    delayMs,
    text,
    toolCall,
    usage: buildUsage(inputTokens, outputTokensFor(text), cacheReused),
  };
}
