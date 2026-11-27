import { findTool, REJECTED_TOOL_RESULT } from "./tools";
import type { ToolExecutionResult, ToolExecutor } from "./tools";
import type {
  AssistantMessage,
  ChatRequest,
  ProviderAdapter,
  ProviderEvent,
  ProviderMessage,
  StopReason,
  ToolCall,
  ToolResultPart,
} from "./types";

/** 사용자 메시지 하나에서 보낼 수 있는 요청 수의 기본 상한 */
export const DEFAULT_MAX_REQUESTS = 5;

/** 도구 호출이 처리된 방식. auto는 승인이 필요 없어 바로 실행한 경우다. */
export type ToolResolution = "auto" | "approved" | "rejected";

/**
 * - completed: 모델이 도구 호출 없이 답을 마쳤다.
 * - limit: 요청 상한에 닿았다. 마지막 응답의 도구 호출은 실행하지 않는다.
 * - aborted: 중단 신호로 끝났다.
 * - error: 제공자 오류로 끝났다.
 */
export type ToolTurnEndReason = "completed" | "limit" | "aborted" | "error";

export interface ToolResultEvent {
  type: "tool_result";
  /** 이 호출을 요청한 응답의 순번(1부터) */
  index: number;
  call: ToolCall;
  resolution: ToolResolution;
  result: ToolExecutionResult;
}

export type ToolTurnEvent =
  /** index번째 요청을 보낸다. */
  | { type: "request_start"; index: number }
  /** index번째 요청에서 어댑터가 내보낸 이벤트 */
  | { type: "provider"; index: number; event: ProviderEvent }
  | ToolResultEvent
  /** 승인이 필요한 호출이 남아 멈췄다. 모두 decide한 뒤 run을 다시 부른다. */
  | { type: "awaiting_approval"; index: number; calls: readonly ToolCall[] }
  | { type: "end"; reason: ToolTurnEndReason; requestCount: number };

export type ToolTurnStatus = "ready" | "running" | "awaiting_approval" | "ended";

export interface ToolTurnOptions {
  adapter: ProviderAdapter;
  /** 첫 요청. system과 tools는 턴이 끝날 때까지 이 값 그대로 보낸다. */
  request: Omit<ChatRequest, "signal">;
  executeTool: ToolExecutor;
  maxRequests?: number;
  /**
   * 이미 받은 응답에서 이어 갈 때 쓴다. assistant는 도구 호출로 끝난 응답이고,
   * request.messages는 그 응답 앞까지의 기록이다. 승인이 필요한 호출은 결정을
   * 기다리는 상태로 시작하고, 나머지는 바로 실행해 둔다.
   */
  resume?: { assistant: AssistantMessage; requestCount: number };
}

/**
 * 사용자 메시지 하나에 대한 도구 루프.
 *
 * run()은 요청을 보내고, 종료 사유가 tool_use면 도구 결과를 대화 기록 끝에
 * 붙여 다시 요청하기를 반복한다. 승인이 필요 없는 도구는 바로 실행하고,
 * 승인이 필요한 호출이 있으면 awaiting_approval을 내고 멈춘다. 그 호출들을
 * decide()로 모두 처리한 다음 run()을 다시 부르면 이어 간다.
 *
 * 대화 기록은 뒤에 덧붙이기만 한다. 이미 보낸 메시지, system, tools를 고치지
 * 않으며, assistant 메시지는 어댑터가 준 것을 그대로 되돌려 보낸다.
 */
export interface ToolTurn {
  run(signal: AbortSignal): AsyncGenerator<ToolTurnEvent>;
  /** 승인 대기 중인 호출 하나를 처리한다. 해당 호출이 없으면 null. */
  decide(callId: string, decision: "approved" | "rejected"): ToolResultEvent | null;
  readonly status: ToolTurnStatus;
  /** 아직 결정되지 않은 호출 */
  readonly pendingCalls: readonly ToolCall[];
  /** 지금까지 보낸 요청 수 */
  readonly requestCount: number;
}

interface AwaitingResults {
  index: number;
  assistant: AssistantMessage;
  calls: readonly ToolCall[];
  results: Map<string, ToolResultPart>;
}

function toResultPart(call: ToolCall, result: ToolExecutionResult): ToolResultPart {
  return {
    type: "tool_result",
    callId: call.id,
    content: result.content,
    ...(result.isError ? { isError: true } : {}),
  };
}

export function createToolTurn(options: ToolTurnOptions): ToolTurn {
  const { adapter, request, maxRequests = DEFAULT_MAX_REQUESTS } = options;
  let messages: readonly ProviderMessage[] = request.messages;
  let requestCount = 0;
  let status: ToolTurnStatus = "ready";
  let awaiting: AwaitingResults | null = null;

  const execute = (call: ToolCall): ToolExecutionResult => {
    try {
      return options.executeTool(call);
    } catch {
      return { isError: true, content: `Tool ${call.name} failed to run.` };
    }
  };

  const pendingCalls = () =>
    awaiting ? awaiting.calls.filter((c) => !awaiting?.results.has(c.id)) : [];

  if (options.resume) {
    const { assistant } = options.resume;
    const calls =
      typeof assistant.content === "string"
        ? []
        : assistant.content.flatMap((p) => (p.type === "tool_call" ? [p.call] : []));
    const results = new Map<string, ToolResultPart>();
    for (const call of calls) {
      const tool = findTool(request.tools, call.name);
      if (tool?.requiresApproval) continue;
      const result: ToolExecutionResult = tool
        ? execute(call)
        : { isError: true, content: `Unknown tool: ${call.name}` };
      results.set(call.id, toResultPart(call, result));
    }
    requestCount = options.resume.requestCount;
    awaiting = { index: requestCount, assistant, calls, results };
    if (pendingCalls().length > 0) status = "awaiting_approval";
  }

  async function* run(signal: AbortSignal): AsyncGenerator<ToolTurnEvent> {
    if (status !== "ready") return;
    status = "running";
    const end = (reason: ToolTurnEndReason): ToolTurnEvent => {
      status = "ended";
      return { type: "end", reason, requestCount };
    };

    while (true) {
      if (awaiting) {
        // 모든 결과를 한 user 메시지에, 호출된 순서대로 담는다.
        const results = awaiting.calls.flatMap((c) => {
          const part = awaiting?.results.get(c.id);
          return part ? [part] : [];
        });
        messages = [
          ...messages,
          awaiting.assistant,
          { role: "user", content: results },
        ];
        awaiting = null;
      }
      if (signal.aborted) {
        yield end("aborted");
        return;
      }

      requestCount += 1;
      const index = requestCount;
      yield { type: "request_start", index };

      const calls: ToolCall[] = [];
      let stopReason: StopReason | null = null;
      let assistant: AssistantMessage | undefined;
      let failed = false;
      for await (const event of adapter.stream({ ...request, messages, signal })) {
        yield { type: "provider", index, event };
        if (event.type === "tool_call") calls.push(event.call);
        else if (event.type === "error") failed = true;
        else if (event.type === "done") {
          stopReason = event.stopReason;
          assistant = event.message;
        }
      }

      if (failed || stopReason === null) {
        yield end("error");
        return;
      }
      if (stopReason === "aborted" || signal.aborted) {
        yield end("aborted");
        return;
      }
      if (stopReason !== "tool_use" || calls.length === 0 || !assistant) {
        yield end("completed");
        return;
      }
      if (requestCount >= maxRequests) {
        yield end("limit");
        return;
      }

      const results = new Map<string, ToolResultPart>();
      const needApproval: ToolCall[] = [];
      for (const call of calls) {
        const tool = findTool(request.tools, call.name);
        if (tool?.requiresApproval) {
          needApproval.push(call);
          continue;
        }
        const result: ToolExecutionResult = tool
          ? execute(call)
          : { isError: true, content: `Unknown tool: ${call.name}` };
        results.set(call.id, toResultPart(call, result));
        yield { type: "tool_result", index, call, resolution: "auto", result };
      }
      awaiting = { index, assistant, calls, results };

      if (needApproval.length > 0) {
        status = "awaiting_approval";
        yield { type: "awaiting_approval", index, calls: needApproval };
        return;
      }
    }
  }

  function decide(
    callId: string,
    decision: "approved" | "rejected"
  ): ToolResultEvent | null {
    if (status !== "awaiting_approval" || !awaiting) return null;
    const call = pendingCalls().find((c) => c.id === callId);
    if (!call) return null;

    const result = decision === "approved" ? execute(call) : REJECTED_TOOL_RESULT;
    awaiting.results.set(call.id, toResultPart(call, result));
    if (pendingCalls().length === 0) status = "ready";
    return {
      type: "tool_result",
      index: awaiting.index,
      call,
      resolution: decision,
      result,
    };
  }

  return {
    run,
    decide,
    get status() {
      return status;
    },
    get pendingCalls() {
      return pendingCalls();
    },
    get requestCount() {
      return requestCount;
    },
  };
}
