export type ModelId = "model-a" | "model-b" | "model-c" | "model-d";

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export type SimulationMode =
  | "auto"
  | "code_reply"
  | "tool_restart"
  | "fake_error";

export interface MockModel {
  id: ModelId;
  name: ModelId;
  tierLabel: string;
  description: string;
  contextLimitTokens: number;
  /** 합성 연산 단위(CU) 기준 1,000토큰당 가상 단가 (실제 통화·가격 아님) */
  inputRateCuPer1k: number;
  cachedInputRateCuPer1k: number;
  outputRateCuPer1k: number;
  typicalTtftMs: number;
  streamStepChars: number;
}

export type ToolDecision = "pending" | "approved" | "rejected";

export interface ToolApprovalCardData {
  id: string;
  toolName: "restart_service";
  serviceId: string;
  graceSeconds: number;
  reason: string;
  decision: ToolDecision;
  decidedAt?: string;
}

export interface FakeErrorData {
  code: string;
  title: string;
  detail: string;
  retryPrompt: string;
  retried?: boolean;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "audit_notice";
  modelId?: ModelId;
  content: string;
  timestamp: string;
  isWaitingFirstToken?: boolean;
  isStreaming?: boolean;
  toolApproval?: ToolApprovalCardData;
  fakeError?: FakeErrorData;
  auditResult?: {
    toolName: "restart_service";
    serviceId: string;
    decision: "approved" | "rejected";
  };
}

export interface Conversation {
  id: string;
  title: string;
  summaryTag: string;
  updatedAt: string;
  selectedModelId: ModelId;
  messages: ChatMessage[];
}

export interface TelemetryEntry {
  id: string;
  conversationId: string;
  sequence: number;
  timestamp: string;
  modelId: ModelId;
  inputTokens: number;
  outputTokens: number;
  cacheReused: boolean;
  /** 합성 연산 단위(CU)로 표기한 가상 비용 */
  costCu: number;
  ttftMs: number;
  outcome: "ok" | "error";
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  conversationId: string;
  conversationTitle: string;
  modelId: ModelId;
  toolName: "restart_service";
  serviceId: string;
  decision: "approved" | "rejected";
  note: string;
}
