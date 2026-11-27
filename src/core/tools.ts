import type { ToolDefinition } from "./types";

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

/** 요청에 함께 보내는 도구 목록 */
export const TOOLS: readonly ToolDefinition[] = [RESTART_SERVICE_TOOL];
