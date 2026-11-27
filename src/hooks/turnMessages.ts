import { DEFAULT_MAX_REQUESTS, getProviderInfo } from "@/core";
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

/**
 * 승인 대기 중인 호출을 결정하려 했지만 그 제공자의 키가 없을 때 붙이는 화면
 * 전용 안내. 새로 고치면 키가 지워지므로, 불러온 대화에서 흔히 생긴다.
 */
export function keyRequiredNotice(
  id: string,
  modelId: ModelId,
  timestamp: string,
  provider: string
): ChatMessage {
  const name = getProviderInfo(provider).name;
  return {
    id,
    role: "assistant",
    modelId,
    content:
      `*(이 승인 요청은 ${name} 모델이 보낸 것인데, 지금 ${name} API 키가 없어 ` +
      `결정을 처리하지 못했습니다. 새로 고치면 키가 지워집니다. 설정에서 ${name} ` +
      "키를 다시 넣은 뒤 승인하거나 거절해 주세요. 결정은 아직 기록되지 않았습니다.)*",
    timestamp,
    localOnly: true,
    keyRequired: { provider },
  };
}
