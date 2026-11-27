import type { ModelPricing } from "@/core";
import type { TelemetryEntry } from "@/types/console";

/** 무료 등급이 제공되어 측정 비용이 유료 표준 단가 기준임을 안내해야 하는 모델 */
const FREE_TIER_MODEL_IDS: ReadonlySet<string> = new Set([
  "gemini-4-hydrogen",
  "gemini-3.5-flash-lite",
]);

export function hasFreeTierPricing(modelId: string): boolean {
  return FREE_TIER_MODEL_IDS.has(modelId);
}

/** 모델 선택 목록에 표시할 100만 토큰당(MTok) 단가 문자열 (통화 단위 포함) */
export function formatModelRateLabel(pricing: ModelPricing): string {
  if (pricing.currency === "USD") {
    return `$${pricing.inputPerMTok}/$${pricing.outputPerMTok} USD/MTok`;
  }
  return `${pricing.inputPerMTok}/${pricing.outputPerMTok} ${pricing.currency}/MTok`;
}

/** 캐시 읽기·쓰기를 제외한 순수 신규 입력 토큰 수 */
export function getUncachedInputTokens(entry: TelemetryEntry): number {
  return Math.max(
    0,
    entry.inputTokens - entry.cacheReadTokens - entry.cacheWriteTokens
  );
}

/**
 * 측정 행 및 합계의 비용 표기.
 * CU는 소수 둘째 자리, USD 등 실제 통화는 작은 값이 0으로 뭉개지지 않게
 * 최소 넷째 자리~최대 여섯째 자리까지 통화 단위와 함께 표시한다.
 */
export function formatTelemetryCost(amount: number, currency: string): string {
  if (currency === "CU") {
    return `${amount.toFixed(2)} CU`;
  }
  const fixed6 = amount.toFixed(6);
  const trimmed = fixed6
    .replace(/(\.\d{4}\d*?)0+$/, "$1")
    .replace(/(\.\d{4})00$/, "$1");
  if (currency === "USD") {
    return `$${trimmed} USD`;
  }
  return `${trimmed} ${currency}`;
}

export interface CurrencyTotalItem {
  currency: string;
  count: number;
  total: number;
}

/**
 * 통화(CU, USD 등)별로 요청 건수와 비용 합계를 따로 집계한다.
 * 행이 없더라도 기본 통화(CU, USD)가 분리되어 보이도록 항상 함께 반환한다.
 */
export function summarizeTotalsByCurrency(
  entries: readonly TelemetryEntry[]
): CurrencyTotalItem[] {
  const map = new Map<string, { count: number; total: number }>();
  map.set("CU", { count: 0, total: 0 });
  map.set("USD", { count: 0, total: 0 });

  for (const row of entries) {
    const prev = map.get(row.currency) ?? { count: 0, total: 0 };
    const scale = row.currency === "CU" ? 100 : 1_000_000;
    map.set(row.currency, {
      count: prev.count + 1,
      total: Math.round((prev.total + row.costCu) * scale) / scale,
    });
  }

  return Array.from(map.entries()).map(([currency, stats]) => ({
    currency,
    count: stats.count,
    total: stats.total,
  }));
}
