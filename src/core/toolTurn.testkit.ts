import { TOOLS } from "./tools";
import type {
  ChatRequest,
  ProviderAdapter,
  ProviderEvent,
  ToolCall,
} from "./types";
import type { ToolTurn, ToolTurnEvent } from "./toolTurn";

const USAGE = {
  inputTokens: 100,
  outputTokens: 10,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/** 글자 조금과 도구 호출들로 끝나는 응답 */
export function toolResponse(calls: ToolCall[], text = "확인합니다."): ProviderEvent[] {
  return [
    { type: "first_token", ttftMs: 5 },
    { type: "text_delta", text },
    ...calls.map((call) => ({ type: "tool_call" as const, call })),
    { type: "usage", usage: USAGE },
    {
      type: "done",
      stopReason: "tool_use",
      message: {
        role: "assistant",
        content: [
          { type: "opaque", provider: "scripted", data: { keep: "as-is" } },
          { type: "text", text },
          ...calls.map((call) => ({ type: "tool_call" as const, call })),
        ],
      },
    },
  ];
}

/** 글자만 있고 스스로 끝나는 응답 */
export function textResponse(text = "끝났습니다."): ProviderEvent[] {
  return [
    { type: "first_token", ttftMs: 5 },
    { type: "text_delta", text },
    { type: "usage", usage: USAGE },
    {
      type: "done",
      stopReason: "end_turn",
      message: { role: "assistant", content: [{ type: "text", text }] },
    },
  ];
}

type Script = (request: ChatRequest, index: number) => ProviderEvent[];

/** 요청 순번에 따라 정해 둔 이벤트를 내보내고, 받은 요청을 기록하는 어댑터 */
export function scriptedAdapter(script: Script) {
  const requests: ChatRequest[] = [];
  const adapter: ProviderAdapter = {
    id: "scripted",
    async *stream(request) {
      requests.push(request);
      for (const event of script(request, requests.length)) {
        if (request.signal.aborted) {
          yield { type: "done", stopReason: "aborted" };
          return;
        }
        yield event;
      }
    },
  };
  return { adapter, requests };
}

export const BASE_REQUEST: Omit<ChatRequest, "signal"> = {
  model: "model-c",
  system: "You are a console.",
  messages: [{ role: "user", content: "워커 상태를 봐 주세요." }],
  tools: TOOLS,
  maxOutputTokens: 1024,
};

export const statusCall = (id = "call-1"): ToolCall => ({
  id,
  name: "get_worker_status",
  input: { serviceId: "worker-relay-01" },
});

export const restartCall = (id = "call-r"): ToolCall => ({
  id,
  name: "restart_service",
  input: { serviceId: "worker-relay-01", graceSeconds: 10, reason: "lag" },
});

export async function drain(
  turn: ToolTurn,
  signal: AbortSignal = new AbortController().signal,
  onEvent?: (event: ToolTurnEvent) => void
): Promise<ToolTurnEvent[]> {
  const events: ToolTurnEvent[] = [];
  for await (const event of turn.run(signal)) {
    events.push(event);
    onEvent?.(event);
  }
  return events;
}

/** provider 이벤트는 빼고 루프 수준 이벤트만 간단히 적는다. */
export function outline(events: ToolTurnEvent[]): string[] {
  return events.flatMap((e) => {
    switch (e.type) {
      case "request_start":
        return [`request ${e.index}`];
      case "tool_result":
        return [`${e.resolution} ${e.call.name}${e.result.isError ? " (error)" : ""}`];
      case "awaiting_approval":
        return [`awaiting ${e.calls.map((c) => c.name).join(",")}`];
      case "end":
        return [`end ${e.reason}`];
      default:
        return [];
    }
  });
}
