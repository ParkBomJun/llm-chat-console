import type { MockModel } from "@/types/console";

/**
 * 가짜 모델 4종 정의.
 * 실제 모델명이나 실제 통화 단가를 사용하지 않고 가상 연산 단위(CU)만 사용한다.
 */
export const MOCK_MODELS: readonly MockModel[] = [
  {
    id: "model-a",
    name: "model-a",
    tierLabel: "경량·즉각 응답",
    description: "짧은 질의응답과 빠른 구문 변환에 맞춘 저지연 가상 모델",
    contextLimitTokens: 32000,
    inputRateCuPer1k: 1.2,
    cachedInputRateCuPer1k: 0.3,
    outputRateCuPer1k: 3.6,
    typicalTtftMs: 190,
    streamStepChars: 4,
  },
  {
    id: "model-b",
    name: "model-b",
    tierLabel: "표준·균형 추론",
    description: "일상적인 설계 검토와 코드 설명을 안정적으로 처리하는 범용 가상 모델",
    contextLimitTokens: 64000,
    inputRateCuPer1k: 2.8,
    cachedInputRateCuPer1k: 0.7,
    outputRateCuPer1k: 8.4,
    typicalTtftMs: 340,
    streamStepChars: 3,
  },
  {
    id: "model-c",
    name: "model-c",
    tierLabel: "도구·정밀 분석",
    description: "운영 도구 호출 검증과 다단계 디버깅에 특화된 제어형 가상 모델",
    contextLimitTokens: 128000,
    inputRateCuPer1k: 5.5,
    cachedInputRateCuPer1k: 1.4,
    outputRateCuPer1k: 14.0,
    typicalTtftMs: 520,
    streamStepChars: 3,
  },
  {
    id: "model-d",
    name: "model-d",
    tierLabel: "심층·장문 검증",
    description: "대규모 명세 비교와 경계 조건 감사에 사용하는 고정밀 가상 모델",
    contextLimitTokens: 256000,
    inputRateCuPer1k: 9.0,
    cachedInputRateCuPer1k: 2.2,
    outputRateCuPer1k: 22.5,
    typicalTtftMs: 780,
    streamStepChars: 2,
  },
] as const;

export function getModelById(modelId: MockModel["id"]): MockModel {
  const found = MOCK_MODELS.find((m) => m.id === modelId);
  return found ?? MOCK_MODELS[0];
}

export function computeMockCostCu(
  model: MockModel,
  inputTokens: number,
  outputTokens: number,
  cacheReused: boolean
): number {
  const inRate = cacheReused
    ? model.cachedInputRateCuPer1k
    : model.inputRateCuPer1k;
  const raw =
    (inputTokens / 1000) * inRate + (outputTokens / 1000) * model.outputRateCuPer1k;
  return Math.round(raw * 100) / 100;
}
