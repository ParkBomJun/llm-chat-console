import type {
  AssistantMessage,
  ChatRequest,
  ProviderAdapter,
  ProviderEvent,
} from "../types";
import { buildMockPlan, type MockScenario } from "./mock-script";

export { MOCK_ERROR_DELAY_MS } from "./mock-script";
export type { MockScenario } from "./mock-script";

export type MockSleep = (ms: number, signal: AbortSignal) => Promise<void>;

export interface MockAdapterOptions {
  scenario?: MockScenario;
  /**
   * 재현 가능한 변주를 위한 값. 대상 서비스 번호와 캐시 재사용 여부를 정한다.
   * 같은 요청과 같은 seed면 같은 이벤트가 나온다.
   */
  seed?: number;
  /** 대기 함수. 테스트에서 시간을 건너뛸 때만 바꾼다. */
  sleep?: MockSleep;
}

/** 글자 한 개를 내보내는 간격 */
export const MOCK_CHAR_INTERVAL_MS = 14;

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

async function* runMockStream(
  request: ChatRequest,
  scenario: MockScenario,
  seed: number,
  sleep: MockSleep
): AsyncGenerator<ProviderEvent> {
  const { signal } = request;
  const aborted: ProviderEvent = { type: "done", stopReason: "aborted" };
  const plan = buildMockPlan(request, scenario, seed);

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

  const message: AssistantMessage = {
    role: "assistant",
    content: [
      { type: "text", text: plan.text },
      ...(plan.toolCall
        ? [{ type: "tool_call" as const, call: plan.toolCall }]
        : []),
    ],
  };
  if (plan.toolCall) {
    yield { type: "tool_call", call: plan.toolCall };
  }
  yield { type: "usage", usage: plan.usage };
  yield {
    type: "done",
    stopReason: plan.toolCall ? "tool_use" : "end_turn",
    message,
  };
}

/**
 * 키 없이 동작하는 가짜 제공자.
 * 네트워크를 쓰지 않고 정해진 대본을 타이머로 흘려보낸다.
 * 도구 결과가 담긴 요청을 받으면 그 결과를 요약하는 답으로 이어 간다.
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
