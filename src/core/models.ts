import type { ModelInfo } from "./types";

/**
 * 모델 목록.
 * 지금은 가짜 모델 4종뿐이며, 단가는 실제 통화가 아닌 가상 연산 단위(CU)다.
 */
export const MODELS: readonly ModelInfo[] = [
  {
    id: "model-a",
    name: "model-a",
    provider: "mock",
    tierLabel: "경량·즉각 응답",
    description: "짧은 질의응답과 빠른 구문 변환에 맞춘 저지연 가상 모델",
    contextWindowTokens: 32000,
    pricing: {
      currency: "CU",
      inputPerMTok: 1200,
      outputPerMTok: 3600,
      cacheReadPerMTok: 300,
      cacheWritePerMTok: 1200,
    },
  },
  {
    id: "model-b",
    name: "model-b",
    provider: "mock",
    tierLabel: "표준·균형 추론",
    description:
      "일상적인 설계 검토와 코드 설명을 안정적으로 처리하는 범용 가상 모델",
    contextWindowTokens: 64000,
    pricing: {
      currency: "CU",
      inputPerMTok: 2800,
      outputPerMTok: 8400,
      cacheReadPerMTok: 700,
      cacheWritePerMTok: 2800,
    },
  },
  {
    id: "model-c",
    name: "model-c",
    provider: "mock",
    tierLabel: "도구·정밀 분석",
    description:
      "운영 도구 호출 검증과 다단계 디버깅에 특화된 제어형 가상 모델",
    contextWindowTokens: 128000,
    pricing: {
      currency: "CU",
      inputPerMTok: 5500,
      outputPerMTok: 14000,
      cacheReadPerMTok: 1400,
      cacheWritePerMTok: 5500,
    },
  },
  {
    id: "model-d",
    name: "model-d",
    provider: "mock",
    tierLabel: "심층·장문 검증",
    description:
      "대규모 명세 비교와 경계 조건 감사에 사용하는 고정밀 가상 모델",
    contextWindowTokens: 256000,
    pricing: {
      currency: "CU",
      inputPerMTok: 9000,
      outputPerMTok: 22500,
      cacheReadPerMTok: 2200,
      cacheWritePerMTok: 9000,
    },
  },
];

/** 모르는 id면 목록의 첫 모델을 돌려준다. */
export function getModelById(modelId: string): ModelInfo {
  return MODELS.find((m) => m.id === modelId) ?? MODELS[0];
}
