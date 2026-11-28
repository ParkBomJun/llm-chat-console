import type {
  AssistantMessage,
  MockScenario,
  ProviderErrorCode,
} from "@/core";

/** 화면 상태에서 쓰는 모델 식별자. 값은 core의 ModelInfo.id다. */
export type ModelId = string;

export type ThemePreference = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

/** 응답 유형 선택값. mock 어댑터의 시나리오로 그대로 넘긴다. */
export type SimulationMode = MockScenario;

export type ToolDecision = "pending" | "approved" | "rejected";

/**
 * 응답 하나가 요청한 도구 호출 한 건의 상태.
 * - pending: 사용자 승인을 기다린다.
 * - auto: 승인이 필요 없어 바로 실행했다.
 * - approved / rejected: 사용자가 결정했다.
 * - skipped: 요청 한도나 중단 때문에 실행하지 않았다. 사유는 skipReason에 있다.
 */
export interface ToolCallState {
  callId: string;
  toolName: string;
  input: Record<string, unknown>;
  requiresApproval: boolean;
  status: "pending" | "auto" | "approved" | "rejected" | "skipped";
  /** 모델에게 돌려보낸 결과. 아직 처리 전이거나 건너뛰었으면 없다. */
  result?: { content: string; isError: boolean };
  /**
   * 실행하지 않은 사유. status가 "skipped"일 때 항상 있고, 그 밖에는 없다.
   * - limit: 메시지 하나당 요청 한도에 닿아 루프가 멈췄다.
   * - aborted: 사용자가 중단했거나 대화를 바꿔 진행 중이던 턴이 버려졌다.
   * - expired: 저장된 대화를 불러왔을 때 이어 갈 수 없는 상태였다(응답을
   *   받던 중에 새로 고쳤거나, 자동 실행 결과가 기록되기 전에 닫혔다).
   */
  skipReason?: ToolSkipReason;
  decidedAt?: string;
}

export type ToolSkipReason = "limit" | "aborted" | "expired";

/** 승인 카드 하나. 메시지에서 지금 승인을 기다리는(또는 마지막으로 결정한) 호출이다. */
export interface ToolApprovalCardData {
  id: string;
  /** ToolCallState.callId와 짝을 이룬다. */
  callId?: string;
  toolName: string;
  /** 모델이 요청한 도구 입력 */
  input: Record<string, unknown>;
  decision: ToolDecision;
  decidedAt?: string;
}

export interface FakeErrorData {
  /** 표시용 식별자. providerCode가 있으면 그 값, 없으면 errorCode와 같다. */
  code: string;
  /** 계약의 오류 분류. 분기에는 이 값을 쓴다. */
  errorCode: ProviderErrorCode;
  /** 제공자가 준 원래 식별자 */
  providerCode?: string;
  /** 같은 요청을 다시 보내 볼 만한 오류인지 */
  retryable: boolean;
  title: string;
  detail: string;
  retryPrompt: string;
  retried?: boolean;
}

export type InterruptReason = "user" | "key_change" | "reload";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "audit_notice";
  modelId?: ModelId;
  content: string;
  timestamp: string;
  isWaitingFirstToken?: boolean;
  isStreaming?: boolean;
  toolApproval?: ToolApprovalCardData;
  /** 이 응답이 요청한 모든 도구 호출. 승인이 필요 없는 호출도 들어 있다. */
  toolCalls?: ToolCallState[];
  /**
   * 어댑터가 준 이 응답의 원본 메시지. 조각 순서와 제공자의 불투명한 값(생각
   * 블록 등)이 그대로 들어 있다. 화면은 읽지 않고, 모델에게 보낼 대화 기록을
   * 만들 때만 쓴다. 응답이 끝까지 오지 않았으면 없다.
   */
  providerMessage?: AssistantMessage;
  /** 같은 사용자 메시지에서 나온 응답들을 묶는 값 */
  turnId?: string;
  /** 그 사용자 메시지에서 몇 번째 요청의 응답인지(1부터) */
  requestIndex?: number;
  /**
   * 이 응답을 받은 요청의 시스템 프롬프트(없었으면 빈 문자열). 승인 대기
   * 중이던 턴을 새로 고친 뒤에 이어 갈 때, 그 사이 시스템 프롬프트가 바뀌었어도
   * 처음 값으로 보내기 위해 둔다. 훅이 만든 응답에만 있다.
   */
  requestSystem?: string;
  /**
   * 끝나기 전에 끊긴 응답에만 있다. 본문(content)에는 안내 문구를 붙이지 않으며,
   * 받은 데까지의 글자만 들어 있다(첫 글자 전에 끊겼으면 빈 문자열).
   * - user: 중단 버튼을 눌렀거나 대화를 바꾸거나 지웠다.
   * - key_change: 받는 중에 그 제공자의 키를 지우거나 바꿨다.
   * - reload: 받는 중에 새로 고치거나 탭을 닫았다.
   */
  interruptedBy?: InterruptReason;
  /** 도구 요청 반복이 한도에 닿아 멈췄음을 알리는 안내 메시지에만 있다. */
  loopStop?: { reason: "limit"; requestCount: number; maxRequests: number };
  /**
   * 승인이나 거절을 눌렀지만 그 제공자의 키가 없어 처리하지 못했음을 알리는
   * 안내 메시지에만 있다. provider는 키가 필요한 제공자의 id다.
   */
  keyRequired?: { provider: string };
  /** true면 화면에만 보이고 모델에게 보내는 대화 기록에는 넣지 않는다. */
  localOnly?: boolean;
  fakeError?: FakeErrorData;
  auditResult?: {
    toolName: string;
    /** 자동 실행은 approved로 적는다. 구분은 resolution으로 한다. */
    decision: "approved" | "rejected";
    resolution: "auto" | "approved" | "rejected";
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
  /** 화면 표시용 시각(HH:MM:SS) */
  timestamp: string;
  /** 기록한 시각(ISO 8601, UTC). 초기 예시 데이터에는 없다. */
  recordedAt?: string;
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
  /** 첫 글자 도달 시간. 첫 글자 전에 중단된 요청은 0이다. */
  ttftMs: number;
  /**
   * - ok: 응답이 끝까지 왔다.
   * - error: 오류로 끝났다.
   * - aborted: 끝나기 전에 끊겼다(중단 버튼, 키 변경, 대화 전환, 새로 고침).
   *   제공자에 이미 도착한 요청이면 청구될 수 있다.
   */
  outcome: TelemetryOutcome;
  /**
   * 사용량을 다 받지 못한 행에만 있다. 없으면 제공자가 준 값 그대로다.
   * - unknown: 사용량을 전혀 받지 못했다. 토큰과 비용 필드는 0이지만 "0"이
   *   아니라 "알 수 없음"이다. 합계에 넣지 말고 건수로 따로 센다.
   * - partial: 끊기기 전에 받은 데까지의 값이다(보통 입력 쪽만). 실제 사용량은
   *   이보다 많을 수 있다.
   */
  usageStatus?: TelemetryUsageStatus;
}

export type TelemetryOutcome = "ok" | "error" | "aborted";
export type TelemetryUsageStatus = "unknown" | "partial";

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  conversationId: string;
  conversationTitle: string;
  modelId: ModelId;
  toolName: string;
  /** 도구가 겨냥한 대상 (예: 서비스 식별자) */
  target: string;
  /** 자동 실행은 approved로 적는다. 구분은 resolution으로 한다. */
  decision: "approved" | "rejected";
  /** auto: 승인 없이 실행, approved / rejected: 사용자 결정 */
  resolution: "auto" | "approved" | "rejected";
  note: string;
}

/**
 * API 키를 기억하는 방식. 전체에 하나다.
 * - none: 기억하지 않는다. 키는 메모리에만 있고 새로 고치면 사라진다.
 * - session: 탭을 닫을 때까지 sessionStorage에 둔다.
 * - vault: 암호로 잠가 IndexedDB의 보관함에 둔다.
 */
export type KeyMemoryMode = "none" | "session" | "vault";

/** 키 기억 방식과 보관함에 한 일. 키와 암호는 어디에도 남기지 않는다. */
export type KeyAuditAction =
  | "mode_change"
  | "vault_create"
  | "unlock"
  | "unlock_failed"
  | "lock"
  | "passphrase_change"
  | "erase";

/** 키 보관 감사 기록. 도구 감사 로그(AuditLogEntry)와 따로 쌓인다. 최신이 앞에 온다. */
export interface KeyAuditEntry {
  id: string;
  timestamp: string;
  action: KeyAuditAction;
  /** mode_change에서 바뀌기 전과 뒤의 방식 */
  fromMode?: KeyMemoryMode;
  toMode?: KeyMemoryMode;
}
