import { DEFAULT_MAX_REQUESTS } from "@/core";
import type { ChatMessage, ModelId } from "@/types/console";
import { describeLoopLimit } from "./toolDecision";

/** 아직 첫 글자를 기다리는 빈 응답 말풍선 */
export function pendingAssistantMessage(
  id: string,
  modelId: ModelId,
  timestamp: string,
  turnId: string,
  requestIndex: number,
  requestSystem: string
): ChatMessage {
  return {
    id,
    role: "assistant",
    modelId,
    content: "",
    timestamp,
    isWaitingFirstToken: true,
    isStreaming: false,
    turnId,
    requestIndex,
    requestSystem,
  };
}

/** 도구 요청 반복이 한도에 닿았음을 알리는 화면 전용 안내 */
export function loopLimitNotice(
  id: string,
  modelId: ModelId,
  timestamp: string,
  requestCount: number
): ChatMessage {
  return {
    id,
    role: "assistant",
    modelId,
    content: describeLoopLimit(DEFAULT_MAX_REQUESTS),
    timestamp,
    localOnly: true,
    loopStop: {
      reason: "limit",
      requestCount,
      maxRequests: DEFAULT_MAX_REQUESTS,
    },
  };
}
