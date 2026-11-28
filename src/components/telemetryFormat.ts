import { getModelById, type ModelPricing } from "@/core";
import {
  summarizeTelemetry,
  type CurrencyTotal,
  type TelemetryTotals,
} from "@/hooks/telemetrySummary";
import type { TelemetryEntry } from "@/types/console";

/** 모델 정의의 hasFreeTier를 읽어 무료 등급 모델 여부를 돌려준다 */
export function hasFreeTierPricing(modelId: string): boolean {
  return getModelById(modelId).hasFreeTier;
}

/** 모델 목록이나 상세에 표시할 100만 토큰당(MTok) 단가 문자열 */
export function formatModelRateLabel(pricing: ModelPricing): string {
  if (pricing.currency === "USD") {
    return `$${pricing.inputPerMTok}/$${pricing.outputPerMTok} USD/MTok`;
  }
  return `${pricing.inputPerMTok}/${pricing.outputPerMTok} ${pricing.currency}/MTok`;
}

/** 선택된 모델 옆·아래에 표시할 짧은 단가 문자열 (입력 / 출력 · MTok) */
export function formatCompactModelRate(pricing: ModelPricing): string {
  if (pricing.currency === "USD") {
    return `$${pricing.inputPerMTok} / $${pricing.outputPerMTok} USD · MTok`;
  }
  return `${pricing.inputPerMTok} / ${pricing.outputPerMTok} ${pricing.currency} · MTok`;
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

/** CSV 내보내기 파일 이름 (telemetry-YYYYMMDD-HHMM.csv) */
export function formatCsvExportFilename(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const y = now.getFullYear();
  const m = pad(now.getMonth() + 1);
  const d = pad(now.getDate());
  const hh = pad(now.getHours());
  const mm = pad(now.getMinutes());
  return `telemetry-${y}${m}${d}-${hh}${mm}.csv`;
}

export interface PanelTelemetrySummary {
  totals: TelemetryTotals;
  currencies: CurrencyTotal[];
  avgTtftMs: number | null;
}

/**
 * 측정 패널 푸터용 집계.
 * summarizeTelemetry로 알 수 없는 행을 합계에서 빼고, 빈 기본 통화(CU, USD)도 함께 채우며,
 * 첫 글자 수신 전 중단된 행(aborted && ttftMs === 0)은 평균 TTFT에서 제외한다.
 */
export function summarizePanelTelemetry(
  entries: readonly TelemetryEntry[]
): PanelTelemetrySummary {
  const totals = summarizeTelemetry(entries);
  const byCode = new Map<string, CurrencyTotal>();
  for (const base of ["CU", "USD"]) {
    byCode.set(base, {
      currency: base,
      requestCount: 0,
      cost: 0,
      unknownUsageCount: 0,
    });
  }
  for (const item of totals.byCurrency) {
    byCode.set(item.currency, item);
  }

  const ttftRows = entries.filter(
    (e) => !(e.outcome === "aborted" && e.ttftMs === 0)
  );
  const avgTtftMs =
    ttftRows.length > 0
      ? Math.round(
          ttftRows.reduce((sum, item) => sum + item.ttftMs, 0) / ttftRows.length
        )
      : null;

  return {
    totals,
    currencies: Array.from(byCode.values()),
    avgTtftMs,
  };
}
