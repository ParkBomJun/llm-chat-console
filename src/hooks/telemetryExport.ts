import { ALL_MODELS, telemetryToCsv } from "@/core";
import type { TelemetryCsvRow } from "@/core";
import type { Conversation, TelemetryEntry } from "@/types/console";

/**
 * 측정 행을 내보내기용 행으로 옮긴다.
 * 화면 상태의 inputTokens는 캐시를 포함한 전체 입력이라, 캐시분을 빼 새 입력으로
 * 바꾼다. 지워진 대화의 행은 제목이 비어 있다.
 */
export function toCsvRows(
  entries: readonly TelemetryEntry[],
  conversations: readonly Conversation[]
): TelemetryCsvRow[] {
  const titles = new Map(conversations.map((c) => [c.id, c.title]));
  return entries.map((entry) => ({
    time: entry.recordedAt ?? entry.timestamp,
    conversationTitle: titles.get(entry.conversationId) ?? "",
    provider: ALL_MODELS.find((m) => m.id === entry.modelId)?.provider ?? "",
    model: entry.modelId,
    inputTokens: Math.max(
      0,
      entry.inputTokens - entry.cacheReadTokens - entry.cacheWriteTokens
    ),
    outputTokens: entry.outputTokens,
    cacheReadTokens: entry.cacheReadTokens,
    cacheWriteTokens: entry.cacheWriteTokens,
    currency: entry.currency,
    cost: entry.costCu,
    ttftMs: entry.ttftMs,
    outcome: entry.outcome,
  }));
}

/**
 * 측정 행을 CSV로 만든다. conversationId를 주면 그 대화의 행만 담는다.
 */
export function buildTelemetryCsv(
  entries: readonly TelemetryEntry[],
  conversations: readonly Conversation[],
  conversationId?: string | null
): string {
  const selected = conversationId
    ? entries.filter((e) => e.conversationId === conversationId)
    : entries;
  return telemetryToCsv(toCsvRows(selected, conversations));
}
