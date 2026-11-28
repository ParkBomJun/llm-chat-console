"use client";

import { useCallback } from "react";
import type { Conversation, TelemetryEntry } from "@/types/console";
import { buildTelemetryCsv } from "./telemetryExport";

/**
 * 측정 행을 CSV 문자열로 만드는 함수. "conversation"이면 지금 대화의 행만,
 * "all"이면 전체다. 키와 메시지 본문은 들어가지 않는다.
 */
export function useTelemetryCsv(
  entries: TelemetryEntry[],
  conversations: Conversation[],
  activeConversationId: string | null
) {
  return useCallback(
    (scope: "conversation" | "all"): string =>
      buildTelemetryCsv(
        entries,
        conversations,
        scope === "conversation" ? (activeConversationId ?? "none") : null
      ),
    [activeConversationId, conversations, entries]
  );
}
