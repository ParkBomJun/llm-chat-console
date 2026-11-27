import type { Conversation } from "@/types/console";

/**
 * 초기 가짜 대화 3개.
 * 1) 도구 승인 대기(restart_service) + 진단 코드 블록 포함 대화
 * 2) 다중 모델 비교 + 리팩터링 코드 블록 포함 대화
 * 3) 장문 검증 중 가짜 오류 상태(재시도 가능)가 포함된 대화
 */
export const INITIAL_CONVERSATIONS: Conversation[] = [
  {
    id: "conv-01",
    title: "큐 디스패처 적체 점검 및 재기동",
    summaryTag: "도구 승인 대기",
    updatedAt: "13:42",
    selectedModelId: "model-c",
    messages: [
      {
        id: "msg-101",
        role: "user",
        content:
          "워커 소비 지연이 12초를 넘겼습니다. 가상 상태 지표를 요약하고 필요하면 안전한 재시작 절차를 준비해 주세요.",
        timestamp: "13:40:11",
      },
      {
        id: "msg-102",
        role: "assistant",
        modelId: "model-b",
        content: `가상 상태 스냅샷 점검 결과 \`queue-dispatcher-02\` 슬롯이 포화 상태입니다.

\`\`\`yaml
worker_group: "queue-dispatcher-02"
inflight_batches: "64 / 64"
heartbeat_lag_ms: 12480
\`\`\`

하트비트 지연이 임계치(5,000ms)를 넘겨 배치 정리 후 재기동이 권장됩니다.`,
        timestamp: "13:40:19",
      },
      {
        id: "msg-103",
        role: "user",
        content:
          "model-c로 전환해서 유예 시간 15초 조건으로 재기동 도구 실행을 요청해 주세요.",
        timestamp: "13:41:48",
      },
      {
        id: "msg-104",
        role: "assistant",
        modelId: "model-c",
        content: `요청하신 조건에 맞춰 무중단 드레인 후 \`restart_service\` 실행 계획을 구성했습니다. 아래 승인 카드에서 대상 식별자와 유예 시간을 확인한 뒤 **승인** 또는 **거절**을 선택해 주세요.`,
        timestamp: "13:41:55",
        toolCalls: [
          {
            callId: "tool-req-01",
            toolName: "restart_service",
            input: {
              serviceId: "queue-dispatcher-02",
              graceSeconds: 15,
              reason: "하트비트 지연(12,480ms) 및 배치 슬롯 포화 해소",
            },
            requiresApproval: true,
            status: "pending",
          },
        ],
        toolApproval: {
          id: "tool-req-01",
          callId: "tool-req-01",
          toolName: "restart_service",
          input: {
            serviceId: "queue-dispatcher-02",
            graceSeconds: 15,
            reason: "하트비트 지연(12,480ms) 및 배치 슬롯 포화 해소",
          },
          decision: "pending",
        },
      },
    ],
  },
  {
    id: "conv-02",
    title: "토큰 집계기 순수 함수 리팩터링",
    summaryTag: "코드 비교 완료",
    updatedAt: "12:18",
    selectedModelId: "model-a",
    messages: [
      {
        id: "msg-201",
        role: "user",
        content:
          "요청 배열에서 캐시 적중 건수와 총 가상 비용을 한 번의 순회로 계산하는 TypeScript 순수 함수를 작성해 주세요.",
        timestamp: "12:15:04",
      },
      {
        id: "msg-202",
        role: "assistant",
        modelId: "model-b",
        content: `외부 상태를 변경하지 않고 \`reduce\` 한 번으로 합산하는 구현입니다.

\`\`\`typescript
export interface SampleMetric {
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cacheReused: boolean;
  readonly costCu: number;
}

export interface MetricSummary {
  readonly totalTokens: number;
  readonly cacheHitCount: number;
  readonly totalCostCu: number;
}

export function summarizeMetrics(rows: readonly SampleMetric[]): MetricSummary {
  return rows.reduce<MetricSummary>(
    (acc, row) => ({
      totalTokens: acc.totalTokens + row.inputTokens + row.outputTokens,
      cacheHitCount: acc.cacheHitCount + (row.cacheReused ? 1 : 0),
      totalCostCu: Math.round((acc.totalCostCu + row.costCu) * 100) / 100,
    }),
    { totalTokens: 0, cacheHitCount: 0, totalCostCu: 0 }
  );
}
\`\`\`

부동소수점 누적 오차를 줄이기 위해 매 단계에서 소수 둘째 자리 반올림을 유지했습니다.`,
        timestamp: "12:15:14",
      },
      {
        id: "msg-203",
        role: "user",
        content: "빈 배열이 들어올 때의 반환값도 안전한지 짧게 확인해 줘.",
        timestamp: "12:18:02",
      },
      {
        id: "msg-204",
        role: "assistant",
        modelId: "model-a",
        content:
          "초기 누적값 `{ totalTokens: 0, cacheHitCount: 0, totalCostCu: 0 }`이 명시되어 있어 빈 배열 `[]` 입력 시에도 예외 없이 모든 합계가 `0`으로 즉시 반환됩니다.",
        timestamp: "12:18:05",
      },
    ],
  },
  {
    id: "conv-03",
    title: "장문 이벤트 스키마 정합성 감사",
    summaryTag: "오류 복구 필요",
    updatedAt: "11:05",
    selectedModelId: "model-d",
    messages: [
      {
        id: "msg-301",
        role: "user",
        content:
          "버전 3 이벤트 스키마에서 선택 필드가 필수 필드로 승격될 때 하위 호환성 깨짐 지점을 표로 정리해 주세요.",
        timestamp: "11:03:20",
      },
      {
        id: "msg-302",
        role: "assistant",
        modelId: "model-d",
        content: `하위 소비자가 구버전 페이로드를 역직렬화할 때 실패하는 핵심 지점 두 가지는 다음과 같습니다.

1. \`trace_epoch_ms\`: 기존 선택 필드에서 필수로 전환 시 기본값 주입기가 없으면 파서 단계에서 거부됩니다.
2. \`payload_checksum\`: 빈 문자열 허용 여부가 명시되지 않아 검증기마다 판정이 달라질 수 있습니다.`,
        timestamp: "11:03:39",
      },
      {
        id: "msg-303",
        role: "user",
        content: "이어서 마이그레이션 검증용 테스트 케이스 8개를 생성해 주세요.",
        timestamp: "11:05:01",
      },
      {
        id: "msg-304",
        role: "assistant",
        modelId: "model-d",
        content: "",
        timestamp: "11:05:09",
        fakeError: {
          code: "ERR_MOCK_STREAM_INTERRUPTED",
          errorCode: "overloaded",
          providerCode: "ERR_MOCK_STREAM_INTERRUPTED",
          retryable: true,
          title: "가상 스트림 슬롯 응답 지연 한도 초과",
          detail:
            "선택한 model-d 가상 워커에서 첫 토큰 대기 시간이 시뮬레이션 임계치(1,500ms)를 넘어 요청이 안전 중단되었습니다. 모델을 바꾸거나 아래 버튼으로 즉시 재시도할 수 있습니다.",
          retryPrompt: "이어서 마이그레이션 검증용 테스트 케이스 8개를 생성해 주세요.",
        },
      },
    ],
  },
];
