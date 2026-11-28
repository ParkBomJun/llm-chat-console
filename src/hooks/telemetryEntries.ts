import { computeCost, getModelById, totalInputTokens } from "@/core";
import type { TokenUsage } from "@/core";
import type {
  Conversation,
  ModelId,
  TelemetryEntry,
  TelemetryOutcome,
  TelemetryUsageStatus,
} from "@/types/console";

export interface TelemetryRecord {
  id: string;
  conversationId: string;
  timestamp: string;
  modelId: ModelId;
  /** 어댑터가 준 사용량. 받지 못했으면 null */
  usage: TokenUsage | null;
  ttftMs: number;
  outcome: TelemetryOutcome;
  /**
   * 오류로 끝난 요청에서, 오류 전에 응답 조각을 하나라도 받았는지. 받았다면
   * 제공자가 요청을 처리하던 중이었다는 뜻이다.
   */
  responseStarted?: boolean;
}

/**
 * 받은 사용량을 어디까지 믿을 수 있는지.
 * - 중단된 요청: 받은 것이 없으면 unknown, 있으면 받은 데까지인 partial
 * - 끝까지 온 응답인데 사용량이 없으면 unknown
 * - 오류: 응답이 오다가 끊긴 요청은 중단과 같다(받은 것이 있으면 partial,
 *   없으면 unknown). 응답이 시작되기 전에 거절된 요청(인증 실패, 한도 초과
 *   등)은 처리되지 않은 것으로 보고 0으로 둔다.
 */
function usageStatusOf(item: TelemetryRecord): TelemetryUsageStatus | undefined {
  const { outcome, usage } = item;
  if (outcome === "ok") return usage ? undefined : "unknown";
  if (usage) return "partial";
  if (outcome === "aborted" || item.responseStarted) return "unknown";
  return undefined;
}

/** 사용량에서 토큰과 비용 필드를 만든다. 사용량이 없으면 모두 0이다. */
function usageFields(modelId: ModelId, usage: TokenUsage | null) {
  const { pricing } = getModelById(modelId);
  // CU는 기존 표시와 같게 둘째 자리, 실제 통화는 작은 금액이 0이 되지 않게 여섯째 자리
  const scale = pricing.currency === "CU" ? 100 : 1_000_000;
  const cost = usage ? computeCost(pricing, usage) : 0;
  return {
    inputTokens: usage ? totalInputTokens(usage) : 0,
    outputTokens: usage?.outputTokens ?? 0,
    cacheReadTokens: usage?.cacheReadTokens ?? 0,
    cacheWriteTokens: usage?.cacheWriteTokens ?? 0,
    cacheReused: (usage?.cacheReadTokens ?? 0) > 0,
    costCu: Math.round(cost * scale) / scale,
    currency: pricing.currency,
  };
}

export function makeTelemetryEntry(
  item: TelemetryRecord,
  sequence: number,
  recordedAt: string
): TelemetryEntry {
  const usageStatus = usageStatusOf(item);
  return {
    id: item.id,
    conversationId: item.conversationId,
    sequence,
    timestamp: item.timestamp,
    recordedAt,
    modelId: item.modelId,
    ...usageFields(item.modelId, item.usage),
    ttftMs: item.ttftMs,
    outcome: item.outcome,
    ...(usageStatus ? { usageStatus } : {}),
  };
}

/**
 * 사용량을 알 수 없던 행에, 끊긴 뒤에 어댑터가 넘겨준 사용량을 채운다.
 * 받은 데까지의 값이므로 partial로 바꾼다. 해당하는 행이 없으면 같은 배열을
 * 돌려준다.
 */
export function fillLateUsage(
  entries: TelemetryEntry[],
  id: string,
  usage: TokenUsage
): TelemetryEntry[] {
  const index = entries.findIndex(
    (e) => e.id === id && e.usageStatus === "unknown"
  );
  if (index < 0) return entries;
  const next = [...entries];
  next[index] = {
    ...entries[index],
    ...usageFields(entries[index].modelId, usage),
    usageStatus: "partial",
  };
  return next;
}

/**
 * 저장된 대화에서 새로 고치던 시점에 받던 중이던 응답마다 중단 행을 만든다.
 * 그 요청은 끝을 보지 못했으므로 사용량과 첫 글자 시간을 알 수 없다.
 * 정리하기 전의(받던 중 표시가 남아 있는) 대화를 넘겨야 한다. 정리된 대화는
 * 다시 저장되므로 같은 응답으로 행이 두 번 생기지 않는다.
 */
export function abortedEntriesForReload(
  saved: readonly Conversation[],
  existing: readonly TelemetryEntry[],
  timestamp: string,
  recordedAt: string
): TelemetryEntry[] {
  const known = new Set(existing.map((e) => e.id));
  const added: TelemetryEntry[] = [];
  for (const conversation of saved) {
    for (const m of conversation.messages) {
      const wasInFlight = m.isWaitingFirstToken || m.isStreaming;
      const id = `tel-reload-${m.id}`;
      if (m.role !== "assistant" || !wasInFlight || known.has(id)) continue;
      added.push(
        makeTelemetryEntry(
          {
            id,
            conversationId: conversation.id,
            timestamp,
            modelId: m.modelId ?? conversation.selectedModelId,
            usage: null,
            ttftMs: 0,
            outcome: "aborted",
          },
          existing.length + added.length + 1,
          recordedAt
        )
      );
    }
  }
  return added;
}
