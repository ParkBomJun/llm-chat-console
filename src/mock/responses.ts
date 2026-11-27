import type {
  FakeErrorData,
  ModelId,
  SimulationMode,
  ToolApprovalCardData,
} from "@/types/console";

export interface GeneratedMockReply {
  kind: "normal" | "tool_restart" | "fake_error";
  text: string;
  toolApproval?: Omit<ToolApprovalCardData, "id">;
  fakeError?: FakeErrorData;
}

const RESTART_KEYWORDS = ["재시작", "재기동", "restart", "restart_service", "도구"];
const ERROR_KEYWORDS = ["오류", "에러", "실패", "타임아웃", "error"];

export function buildMockReply(
  prompt: string,
  modelId: ModelId,
  mode: SimulationMode,
  nextIndex: number
): GeneratedMockReply {
  const normalized = prompt.toLowerCase();

  const resolvedKind: GeneratedMockReply["kind"] =
    mode === "tool_restart"
      ? "tool_restart"
      : mode === "fake_error"
        ? "fake_error"
        : mode === "code_reply"
          ? "normal"
          : RESTART_KEYWORDS.some((kw) => normalized.includes(kw))
            ? "tool_restart"
            : ERROR_KEYWORDS.some((kw) => normalized.includes(kw))
              ? "fake_error"
              : "normal";

  if (resolvedKind === "fake_error") {
    return {
      kind: "fake_error",
      text: "",
      fakeError: {
        code: "ERR_MOCK_STREAM_INTERRUPTED",
        title: "가상 스트림 슬롯 응답 지연 한도 초과",
        detail: `선택한 ${modelId} 가상 라우터에서 시뮬레이션 오류 조건이 발동하여 스트림이 중단되었습니다. 다시 시도를 누르면 정상 스트림으로 복구됩니다.`,
        retryPrompt: prompt,
      },
    };
  }

  if (resolvedKind === "tool_restart") {
    const serviceSuffix = String((nextIndex % 4) + 1).padStart(2, "0");
    const targetService = `worker-relay-${serviceSuffix}`;
    return {
      kind: "tool_restart",
      text: `[${modelId}] 입력하신 요청을 분석한 결과 가상 워커(\`${targetService}\`)의 상태 초기화가 필요합니다. 안전 유예 시간을 포함한 \`restart_service\` 실행 요청을 생성했습니다. 승인 여부를 선택해 주세요.`,
      toolApproval: {
        toolName: "restart_service",
        serviceId: targetService,
        graceSeconds: 10,
        reason: `사용자 요청("${prompt.slice(0, 28)}${prompt.length > 28 ? "…" : ""}")에 따른 안전 재기동`,
        decision: "pending",
      },
    };
  }

  const trimmed = prompt.trim();
  const topicPreview =
    trimmed.length > 36 ? `${trimmed.slice(0, 36)}…` : trimmed;

  return {
    kind: "normal",
    text: `[${modelId}] "${topicPreview}" 요청에 대한 가상 분석 결과입니다.

핵심 처리 단계를 검증 가능한 순수 구성 코드로 정리했습니다.

\`\`\`typescript
type RoutePolicy = {
  readonly model: "${modelId}";
  readonly allowCacheReuse: boolean;
  readonly maxOutputTokens: number;
};

export const activePolicy: RoutePolicy = {
  model: "${modelId}",
  allowCacheReuse: true,
  maxOutputTokens: ${modelId === "model-a" ? 1024 : modelId === "model-b" ? 2048 : 4096},
};
\`\`\`

우측 요청별 측정 패널에서 방금 기록된 토큰 수, 캐시 재사용 여부, 가상 비용(CU), 첫 글자 도달 시간(TTFT)을 바로 확인하실 수 있습니다.`,
  };
}
