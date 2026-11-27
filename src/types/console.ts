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
  /** 전체 입력 토큰 (새 입력 + 캐시 읽기 + 캐시 쓰기) */
  inputTokens: number;
  outputTokens: number;
  /** 캐시에서 읽은 입력 토큰 */
  cacheReadTokens: number;
  /** 캐시에 새로 쓴 입력 토큰 */
  cacheWriteTokens: number;
  /** 캐시에서 읽은 토큰이 있으면 true */
  cacheReused: boolean;
  /**
   * 비용. 단위는 currency를 따른다. 이름은 mock 시절 그대로지만 CU만 담지 않는다.
   * CU는 소수 둘째 자리, 그 밖의 통화는 소수 여섯째 자리까지 담는다.
   */
  costCu: number;
  /** costCu의 단위 (예: "CU", "USD") */
  currency: string;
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
