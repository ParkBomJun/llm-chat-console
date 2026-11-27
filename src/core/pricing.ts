import type { ModelPricing, TokenUsage } from "./types";

/** 1,000토큰 단위 사용량 × 1,000토큰당 단가. */
function term(tokens: number, perMTok: number): number {
  return (tokens / 1000) * (perMTok / 1000);
}

/**
 * 사용량과 100만 토큰당 단가로 비용을 계산한다.
 * 반올림하지 않은 값을 돌려준다. 표시 자릿수는 화면 쪽에서 정한다.
 *
 * 항목별로 나눠 더하는 순서는 이전 mock 계산식과 같은 부동소수점 결과를
 * 내도록 맞춘 것이다. 한 번에 곱해 나누는 식으로 바꾸면 소수 둘째 자리
 * 반올림 경계에서 표시값이 달라진다.
 */
export function computeCost(pricing: ModelPricing, usage: TokenUsage): number {
  return (
    term(usage.inputTokens, pricing.inputPerMTok) +
    term(usage.cacheReadTokens, pricing.cacheReadPerMTok) +
    term(usage.cacheWriteTokens, pricing.cacheWritePerMTok) +
    term(usage.outputTokens, pricing.outputPerMTok)
  );
}

/** 캐시 여부와 무관한 전체 입력 토큰 수 */
export function totalInputTokens(usage: TokenUsage): number {
  return usage.inputTokens + usage.cacheReadTokens + usage.cacheWriteTokens;
}
