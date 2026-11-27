import type { MockScenario } from "@/core";

/** 화면 상태에서 쓰는 모델 식별자. 값은 core의 ModelInfo.id다. */
export type ModelId = string;

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

/** 응답 유형 선택값. mock 어댑터의 시나리오로 그대로 넘긴다. */
export type SimulationMode = MockScenario;

export type ToolDecision = "pending" | "approved" | "rejected";

export interface ToolApprovalCardData {
  id: string;
  toolName: string;
  /** 모델이 요청한 도구 입력 */
  input: Record<string, unknown>;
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
    toolName: string;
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
  toolName: string;
  /** 도구가 겨냥한 대상 (예: 서비스 식별자) */
  target: string;
  decision: "approved" | "rejected";
  note: string;
}
