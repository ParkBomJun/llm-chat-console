import type { ToolCall, ToolDefinition } from "./types";

/**
 * 가짜 도구 3종. 실제로는 아무것도 실행하지 않고 고정된 결과만 돌려준다.
 * 조회 2종은 승인 없이 바로 실행하고, restart_service는 승인을 받아야 한다.
 */
export const GET_WORKER_STATUS_TOOL: ToolDefinition = {
  name: "get_worker_status",
  description:
    "워커 그룹 하나의 현재 상태(대기 배치 수, 하트비트 지연, 최근 재기동 시각)를 조회한다.",
  inputSchema: {
    type: "object",
    properties: {
      serviceId: { type: "string", description: "대상 서비스 식별자" },
    },
    required: ["serviceId"],
  },
  requiresApproval: false,
};

export const LIST_RECENT_ALERTS_TOOL: ToolDefinition = {
  name: "list_recent_alerts",
  description: "서비스 하나에서 최근 발생한 경보를 최신순으로 조회한다.",
  inputSchema: {
    type: "object",
    properties: {
      serviceId: { type: "string", description: "대상 서비스 식별자" },
      limit: { type: "integer", description: "가져올 최대 건수" },
    },
    required: ["serviceId"],
  },
  requiresApproval: false,
};

export const RESTART_SERVICE_TOOL: ToolDefinition = {
  name: "restart_service",
  description: "지정한 서비스를 유예 시간 동안 드레인한 뒤 재기동한다.",
  inputSchema: {
    type: "object",
    properties: {
      serviceId: { type: "string", description: "대상 서비스 식별자" },
      graceSeconds: { type: "integer", description: "드레인 유예 시간(초)" },
      reason: { type: "string", description: "요청 사유" },
    },
    required: ["serviceId", "graceSeconds", "reason"],
  },
  requiresApproval: true,
};

/** 요청에 함께 보내는 도구 목록. 순서를 바꾸면 프롬프트 캐시가 깨진다. */
export const TOOLS: readonly ToolDefinition[] = [
  GET_WORKER_STATUS_TOOL,
  LIST_RECENT_ALERTS_TOOL,
  RESTART_SERVICE_TOOL,
];

export function findTool(
  tools: readonly ToolDefinition[],
  name: string
): ToolDefinition | undefined {
  return tools.find((t) => t.name === name);
}

/** 도구 실행 결과. content는 모델에게 돌려보낼 문자열이다. */
export interface ToolExecutionResult {
  content: string;
  isError: boolean;
}

export type ToolExecutor = (call: ToolCall) => ToolExecutionResult;

function serviceIdOf(call: ToolCall): string {
  const value = call.input.serviceId;
  return typeof value === "string" && value ? value : "unknown-service";
}

/**
 * 가짜 실행기. 입력의 serviceId만 결과에 옮겨 적고 나머지는 고정값이다.
 * 네트워크나 시스템에 아무 일도 하지 않는다.
 */
export const executeFakeTool: ToolExecutor = (call) => {
  const serviceId = serviceIdOf(call);
  switch (call.name) {
    case GET_WORKER_STATUS_TOOL.name:
      return {
        isError: false,
        content: JSON.stringify({
          serviceId,
          state: "degraded",
          inflightBatches: 64,
          batchCapacity: 64,
          heartbeatLagMs: 12480,
          lastRestartAt: "2026-01-01T00:00:00Z",
        }),
      };
    case LIST_RECENT_ALERTS_TOOL.name:
      return {
        isError: false,
        content: JSON.stringify({
          serviceId,
          alerts: [
            { at: "2026-01-01T00:12:00Z", level: "warning", message: "heartbeat lag above 5000ms" },
            { at: "2026-01-01T00:09:00Z", level: "info", message: "batch slots saturated" },
          ],
        }),
      };
    case RESTART_SERVICE_TOOL.name:
      return {
        isError: false,
        content: JSON.stringify({
          serviceId,
          status: "restarted",
          drainedSeconds: Number(call.input.graceSeconds) || 0,
          simulated: true,
        }),
      };
    default:
      return { isError: true, content: `Unknown tool: ${call.name}` };
  }
};

/** 사용자가 거절한 호출에 돌려보내는 결과 */
export const REJECTED_TOOL_RESULT: ToolExecutionResult = {
  isError: true,
  content: "The user declined this tool call. It was not executed.",
};
