import { messageText } from "../messages";
import { RESTART_SERVICE_TOOL } from "../tools";
import type {
  ChatRequest,
  ProviderAdapter,
  ProviderError,
  ProviderEvent,
  TokenUsage,
  ToolCall,
} from "../types";

/** mock이 흉내 낼 응답 유형. "auto"는 사용자 메시지의 키워드로 고른다. */
export type MockScenario = "auto" | "code_reply" | "tool_restart" | "fake_error";

export type MockSleep = (ms: number, signal: AbortSignal) => Promise<void>;

export interface MockAdapterOptions {
  scenario?: MockScenario;
  /**
   * 재현 가능한 변주를 위한 값. 재기동 대상 번호와 캐시 재사용 여부를 정한다.
   * 같은 요청과 같은 seed면 같은 이벤트가 나온다.
   */
  seed?: number;
  /** 대기 함수. 테스트에서 시간을 건너뛸 때만 바꾼다. */
  sleep?: MockSleep;
}

/** 글자 한 개를 내보내는 간격 */
export const MOCK_CHAR_INTERVAL_MS = 14;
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

type ResolvedKind = "text" | "tool" | "error";

interface MockPlan {
  kind: ResolvedKind;
  delayMs: number;
  text: string;
  toolCall?: ToolCall;
  error?: ProviderError;
  usage: TokenUsage;
}

function defaultSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener("abort", finish, { once: true });
  });
}

function resolveKind(
  prompt: string,
  scenario: MockScenario,
  toolOffered: boolean
): ResolvedKind {
  const normalized = prompt.toLowerCase();
  const wanted: ResolvedKind =
    scenario === "tool_restart"
      ? "tool"
      : scenario === "fake_error"
        ? "error"
        : scenario === "code_reply"
          ? "text"
          : RESTART_KEYWORDS.some((kw) => normalized.includes(kw))
            ? "tool"
            : ERROR_KEYWORDS.some((kw) => normalized.includes(kw))
              ? "error"
              : "text";
  // 요청에 없는 도구는 호출하지 않는다.
  return wanted === "tool" && !toolOffered ? "text" : wanted;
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

function buildPlan(
  request: ChatRequest,
  scenario: MockScenario,
  seed: number
): MockPlan {
  const { model } = request;
  const lastUser = [...request.messages]
    .reverse()
    .find((m) => m.role === "user");
  const prompt = lastUser ? messageText(lastUser) : "";
  const toolOffered = request.tools.some(
    (t) => t.name === RESTART_SERVICE_TOOL.name
  );
  const kind = resolveKind(prompt, scenario, toolOffered);

  if (kind === "error") {
    const inputTokens = Math.max(240, prompt.length * 14 + 380);
    return {
      kind,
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

  let text: string;
  let toolCall: ToolCall | undefined;
  if (kind === "tool") {
    const serviceSuffix = String((seed % 4) + 1).padStart(2, "0");
    const serviceId = `worker-relay-${serviceSuffix}`;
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
  } else {
    text = buildCodeReplyText(prompt, model);
  }

  const inputTokens = Math.max(310, prompt.length * 16 + 420);
  const outputTokens = Math.max(96, Math.round(Array.from(text).length * 1.35));
  // 정상 응답은 seed가 홀수일 때, 오류는 짝수일 때 캐시를 재사용한다.
  const cacheReused = seed % 2 === 1;

  return {
    kind,
    delayMs: Math.max(MIN_TTFT_MS, TYPICAL_TTFT_MS[model] ?? DEFAULT_TTFT_MS),
    text,
    toolCall,
    usage: buildUsage(inputTokens, outputTokens, cacheReused),
  };
}

async function* runMockStream(
  request: ChatRequest,
  scenario: MockScenario,
  seed: number,
  sleep: MockSleep
): AsyncGenerator<ProviderEvent> {
  const { signal } = request;
  const aborted: ProviderEvent = { type: "done", stopReason: "aborted" };
  const plan = buildPlan(request, scenario, seed);

  // 1단계: 첫 글자 전 대기
  await sleep(plan.delayMs, signal);
  if (signal.aborted) {
    yield aborted;
    return;
  }

  if (plan.error) {
    yield { type: "usage", usage: plan.usage };
    yield { type: "error", error: plan.error, elapsedMs: plan.delayMs };
    return;
  }

  // 2단계: 첫 글자는 대기가 끝나자마자, 나머지는 일정 간격으로 한 글자씩
  const chars = Array.from(plan.text);
  for (let i = 0; i < chars.length; i += 1) {
    if (i === 0) {
      yield { type: "first_token", ttftMs: plan.delayMs };
    } else {
      await sleep(MOCK_CHAR_INTERVAL_MS, signal);
      if (signal.aborted) {
        yield aborted;
        return;
      }
    }
    yield { type: "text_delta", text: chars[i] };
  }

  if (plan.toolCall) {
    yield { type: "tool_call", call: plan.toolCall };
  }
  yield { type: "usage", usage: plan.usage };
  yield { type: "done", stopReason: plan.toolCall ? "tool_use" : "end_turn" };
}

/**
 * 키 없이 동작하는 가짜 제공자.
 * 네트워크를 쓰지 않고 정해진 대본을 타이머로 흘려보낸다.
 */
export function createMockAdapter(
  options: MockAdapterOptions = {}
): ProviderAdapter {
  const { scenario = "auto", seed = 0, sleep = defaultSleep } = options;
  return {
    id: "mock",
    stream: (request) => runMockStream(request, scenario, seed, sleep),
  };
}
