import { ALL_MODELS, telemetryToCsv } from "@/core";
import type { TelemetryCsvRow } from "@/core";
import type { Conversation, TelemetryEntry } from "@/types/console";

/**
 * 측정 행을 내보내기용 행으로 옮긴다.
 * 화면 상태의 inputTokens는 캐시를 포함한 전체 입력이라, 캐시분을 빼 새 입력으로
 * 바꾼다. 지워진 대화의 행은 제목이 비어 있다. 사용량을 알 수 없는 행은 토큰과
 * 비용을 비우고, 첫 글자 전에 끊긴 요청은 첫 글자 시간을 비운다.
 */
export function toCsvRows(
  entries: readonly TelemetryEntry[],
  conversations: readonly Conversation[],
): TelemetryCsvRow[] {
  const titles = new Map(conversations.map((c) => [c.id, c.title]));
  return entries.map((entry) => {
    const known = entry.usageStatus !== "unknown";
    return {
      time: entry.recordedAt ?? entry.timestamp,
      conversationTitle: titles.get(entry.conversationId) ?? "",
      provider: ALL_MODELS.find((m) => m.id === entry.modelId)?.provider ?? "",
      model: entry.modelId,
      inputTokens: known
        ? Math.max(
            0,
            entry.inputTokens - entry.cacheReadTokens - entry.cacheWriteTokens,
          )
        : null,
      outputTokens: known ? entry.outputTokens : null,
      cacheReadTokens: known ? entry.cacheReadTokens : null,
      cacheWriteTokens: known ? entry.cacheWriteTokens : null,
      currency: entry.currency,
      cost: known ? entry.costCu : null,
      ttftMs:
        entry.outcome === "aborted" && entry.ttftMs === 0 ? null : entry.ttftMs,
      outcome: entry.outcome,
      usage: entry.usageStatus ?? "complete",
    };
  });
}

/**
 * 측정 행을 CSV로 만든다. conversationId를 주면 그 대화의 행만 담는다.
 */
export function buildTelemetryCsv(
  entries: readonly TelemetryEntry[],
  conversations: readonly Conversation[],
  conversationId?: string | null,
): string {
  const selected = conversationId
    ? entries.filter((e) => e.conversationId === conversationId)
    : entries;
  return telemetryToCsv(toCsvRows(selected, conversations));
}
