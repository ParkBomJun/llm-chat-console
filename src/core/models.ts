import type { ModelInfo } from "./types";

/**
 * 가짜 모델 4종. 단가는 실제 통화가 아닌 가상 연산 단위(CU)다.
 */
export const MOCK_MODELS: readonly ModelInfo[] = [
  {
    id: "model-a",
    name: "model-a",
    provider: "mock",
    tierLabel: "경량·즉각 응답",
    description: "짧은 질의응답과 빠른 구문 변환에 맞춘 저지연 가상 모델",
    contextWindowTokens: 32000,
    hasFreeTier: false,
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
    hasFreeTier: false,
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
    hasFreeTier: false,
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
    hasFreeTier: false,
    pricing: {
      currency: "CU",
      inputPerMTok: 9000,
      outputPerMTok: 22500,
      cacheReadPerMTok: 2200,
      cacheWritePerMTok: 9000,
    },
  },
];

/**
 * Anthropic 모델. 단가는 USD, 100만 토큰당 값이다.
 *
 * 확인한 날짜: 2026-11-27
 * - 모델 ID와 컨텍스트: https://platform.claude.com/docs/en/about-claude/models/overview
 * - 단가: https://platform.claude.com/docs/en/about-claude/pricing
 *
 * cacheWritePerMTok은 5분 캐시 쓰기 단가다(어댑터가 5분 캐시만 쓴다).
 * 반영하지 않은 것: 1시간 캐시 쓰기, 배치, 빠른 모드, 지역 지정 할증.
 * Claude Haiku 5.5는 프롬프트가 100,000토큰을 넘는 요청에 더 높은 단가가 붙는다.
 */
export const ANTHROPIC_MODELS: readonly ModelInfo[] = [
  {
    id: "claude-opus-5-5",
    name: "Claude Opus 5.5",
    provider: "anthropic",
    tierLabel: "고난도 추론·에이전트",
    description: "복잡한 추론과 긴 작업에 쓰는 Anthropic의 Opus 계열 모델",
    contextWindowTokens: 1_000_000,
    hasFreeTier: false,
    pricing: {
      currency: "USD",
      inputPerMTok: 4,
      outputPerMTok: 20,
      cacheReadPerMTok: 0.2,
      cacheWritePerMTok: 5,
    },
  },
  {
    id: "claude-sonnet-5-5",
    name: "Claude Sonnet 5.5",
    provider: "anthropic",
    tierLabel: "속도·성능 균형",
    description: "일상적인 코딩과 업무에 쓰는 Anthropic의 Sonnet 계열 모델",
    contextWindowTokens: 1_000_000,
    hasFreeTier: false,
    pricing: {
      currency: "USD",
      inputPerMTok: 2,
      outputPerMTok: 10,
      cacheReadPerMTok: 0.1,
      cacheWritePerMTok: 2.5,
    },
  },
  {
    id: "claude-haiku-5-5",
    name: "Claude Haiku 5.5",
    provider: "anthropic",
    tierLabel: "빠른 응답·저비용",
    description: "가볍고 빠른 응답에 쓰는 Anthropic의 Haiku 계열 모델",
    contextWindowTokens: 1_000_000,
    hasFreeTier: false,
    pricing: {
      currency: "USD",
      inputPerMTok: 0.1,
      outputPerMTok: 0.5,
      cacheReadPerMTok: 0.01,
      cacheWritePerMTok: 0.125,
      longPrompt: {
        thresholdInputTokens: 100_000,
        inputPerMTok: 0.5,
        outputPerMTok: 2.5,
        cacheReadPerMTok: 0.05,
        cacheWritePerMTok: 0.625,
      },
    },
  },
];

/**
 * Gemini 모델. 단가는 USD, 100만 토큰당 값이며 유료 등급의 표준(Standard) 요금이다.
 *
 * 확인한 날짜: 2026-11-27
 * - 모델 ID와 컨텍스트: https://ai.google.dev/gemini-api/docs/models
 * - 단가: https://ai.google.dev/gemini-api/docs/pricing
 *
 * - outputPerMTok은 생각 토큰을 포함한 출력 단가다. 어댑터가 생각 토큰을 출력에 더해 준다.
 * - cacheReadPerMTok은 "Context caching price"다. 이 모델들은 자동 캐시만 되고
 *   캐시 쓰기 요금이 없다. 어댑터가 캐시 쓰기를 항상 0으로 주므로
 *   cacheWritePerMTok은 쓰이지 않으며, 입력 단가와 같게 적어 둔다.
 * - 세 모델 모두 프롬프트 길이에 따른 구간 단가가 없다.
 * - 무료 등급: Gemini 4 Hydrogen과 Gemini 3.5 Flash-Lite에는 있고 Gemini 4 Neon
 *   에는 없다(hasFreeTier). 무료 등급이 있어도 비용은 유료 단가로 계산한다.
 * - 반영하지 않은 것: Flex·배치 요금, 검색 연동 요금, 명시적 캐시의 보관 요금.
 * - 일부러 넣지 않은 모델: Gemini 4 Carbon·Argon(2026-12-01에 단가가 바뀜),
 *   Gemini 3.8·3.6 Flash(2027-01-01에 단가가 바뀜). 날짜에 따라 바뀌는 단가는
 *   지금 계약으로 표현할 수 없다.
 */
export const GEMINI_MODELS: readonly ModelInfo[] = [
  {
    id: "gemini-4-neon",
    name: "Gemini 4 Neon",
    provider: "gemini",
    tierLabel: "고난도 추론",
    description: "복잡한 추론과 에이전트 작업에 쓰는 Gemini 4 계열 모델",
    contextWindowTokens: 1_048_576,
    hasFreeTier: false,
    pricing: {
      currency: "USD",
      inputPerMTok: 3,
      outputPerMTok: 15,
      cacheReadPerMTok: 0.15,
      cacheWritePerMTok: 3,
    },
  },
  {
    id: "gemini-4-hydrogen",
    name: "Gemini 4 Hydrogen",
    provider: "gemini",
    tierLabel: "속도·성능 균형",
    description: "일상적인 작업에 쓰는 빠른 Gemini 4 계열 모델",
    contextWindowTokens: 1_048_576,
    hasFreeTier: true,
    pricing: {
      currency: "USD",
      inputPerMTok: 1.5,
      outputPerMTok: 7.5,
      cacheReadPerMTok: 0.075,
      cacheWritePerMTok: 1.5,
    },
  },
  {
    id: "gemini-3.5-flash-lite",
    name: "Gemini 3.5 Flash-Lite",
    provider: "gemini",
    tierLabel: "빠른 응답·저비용",
    description: "대량 처리에 쓰는 가장 저렴한 Gemini 3.5 계열 모델",
    contextWindowTokens: 1_048_576,
    hasFreeTier: true,
    pricing: {
      currency: "USD",
      inputPerMTok: 0.3,
      outputPerMTok: 2.5,
      cacheReadPerMTok: 0.03,
      cacheWritePerMTok: 0.3,
    },
  },
];

/** 등록된 모든 모델. 키가 없어 지금 쓸 수 없는 모델도 들어 있다. */
export const ALL_MODELS: readonly ModelInfo[] = [
  ...MOCK_MODELS,
  ...ANTHROPIC_MODELS,
  ...GEMINI_MODELS,
];

export interface ProviderInfo {
  id: string;
  /** 화면에 보이는 이름 */
  name: string;
  /** 키가 있어야 쓸 수 있는지 */
  needsKey: boolean;
}

/** 등록된 제공자. 모델 목록에 나오는 순서와 같다. */
export const PROVIDERS: readonly ProviderInfo[] = [
  { id: "mock", name: "가상 제공자 (mock)", needsKey: false },
  { id: "anthropic", name: "Anthropic", needsKey: true },
  { id: "gemini", name: "Google Gemini", needsKey: true },
];

/** 모르는 id면 id를 이름으로 쓰고 키가 필요하다고 본다. */
export function getProviderInfo(providerId: string): ProviderInfo {
  return (
    PROVIDERS.find((p) => p.id === providerId) ?? {
      id: providerId,
      name: providerId,
      needsKey: true,
    }
  );
}

/**
 * 키 없이 쓸 수 있는 모델 목록(mock).
 * 화면의 모델 선택 목록이 아직 이 이름을 쓴다. 새 코드는 getAvailableModels를 쓴다.
 */
export const MODELS: readonly ModelInfo[] = MOCK_MODELS;

/** 키가 있어야 쓸 수 있는 제공자인지 */
export function providerNeedsKey(provider: string): boolean {
  return getProviderInfo(provider).needsKey;
}

/** 키가 준비된 제공자의 모델만 골라 준다. mock 모델은 항상 포함된다. */
export function getAvailableModels(
  providersWithKey: readonly string[]
): readonly ModelInfo[] {
  return ALL_MODELS.filter(
    (m) => !providerNeedsKey(m.provider) || providersWithKey.includes(m.provider)
  );
}

/** 모르는 id면 목록의 첫 모델을 돌려준다. */
export function getModelById(modelId: string): ModelInfo {
  return ALL_MODELS.find((m) => m.id === modelId) ?? ALL_MODELS[0];
}
