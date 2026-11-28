import type { TelemetryEntry } from "@/types/console";

export interface CurrencyTotal {
  currency: string;
  /** 이 통화의 요청 수(사용량을 알 수 없는 요청 포함) */
  requestCount: number;
  /** 사용량을 받은 요청의 비용 합. 알 수 없는 요청은 들어 있지 않다. */
  cost: number;
  /** 사용량을 알 수 없어 cost에 넣지 못한 요청 수 */
  unknownUsageCount: number;
}

export interface TelemetryTotals {
  requestCount: number;
  /** 사용량을 전혀 받지 못한 요청 수. 아래 합계에 들어 있지 않다. */
  unknownUsageCount: number;
  /** 받은 데까지만 합계에 들어간 요청 수. 실제 사용량은 더 많을 수 있다. */
  partialUsageCount: number;
  /** 새 입력(캐시 읽기와 쓰기를 뺀 값) */
  newInputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  /** 통화별 합계. 행에 나온 순서대로다. */
  byCurrency: CurrencyTotal[];
}

/** 토큰과 비용을 알 수 없는 행인지. 이런 행의 숫자 필드는 0이지만 뜻이 없다. */
export const isUsageUnknown = (entry: TelemetryEntry) =>
  entry.usageStatus === "unknown";

/**
 * 측정 행의 합계. 사용량을 알 수 없는 요청은 0으로 더하지 않고 건수로 따로 센다.
 * 일부만 받은 요청은 받은 값을 더하고 건수를 따로 알려 준다.
 */
export function summarizeTelemetry(
  entries: readonly TelemetryEntry[]
): TelemetryTotals {
  const totals: TelemetryTotals = {
    requestCount: entries.length,
    unknownUsageCount: 0,
    partialUsageCount: 0,
    newInputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    byCurrency: [],
  };
  const currencies = new Map<string, CurrencyTotal>();

  for (const entry of entries) {
    let currency = currencies.get(entry.currency);
    if (!currency) {
      currency = {
        currency: entry.currency,
        requestCount: 0,
        cost: 0,
        unknownUsageCount: 0,
      };
      currencies.set(entry.currency, currency);
      totals.byCurrency.push(currency);
    }
    currency.requestCount += 1;
    if (isUsageUnknown(entry)) {
      totals.unknownUsageCount += 1;
      currency.unknownUsageCount += 1;
      continue;
    }
    if (entry.usageStatus === "partial") totals.partialUsageCount += 1;
    totals.newInputTokens += Math.max(
      0,
      entry.inputTokens - entry.cacheReadTokens - entry.cacheWriteTokens
    );
    totals.outputTokens += entry.outputTokens;
    totals.cacheReadTokens += entry.cacheReadTokens;
    totals.cacheWriteTokens += entry.cacheWriteTokens;
    // 더하는 동안 생기는 부동소수 오차를 행의 자릿수(여섯째 자리)에서 정리한다.
    currency.cost = Math.round((currency.cost + entry.costCu) * 1e6) / 1e6;
  }
  return totals;
}
