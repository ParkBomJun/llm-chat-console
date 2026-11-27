import { ALL_MODELS, getModelById, providerNeedsKey } from "@/core";
import type { ChatMessage, ModelId } from "@/types/console";
import { formatNowTime } from "./time";
import { keyRequiredNotice } from "./turnMessages";
import type { useConversations } from "./useConversations";

/** 등록된 모델이면 그 제공자, 모르는 모델이면 null */
export function providerOf(modelId: ModelId | undefined): string | null {
  return ALL_MODELS.find((m) => m.id === modelId)?.provider ?? null;
}

/**
 * 가짜(mock) 응답이 든 대화를 실제 제공자에게 보내게 되는지.
 * 고른 모델이 실제 제공자이고 대화에 mock 응답이 있으면 true다.
 */
export function sendsMockHistory(
  selectedModelId: ModelId,
  messages: readonly ChatMessage[]
): boolean {
  return (
    getModelById(selectedModelId).provider !== "mock" &&
    messages.some(
      (m) =>
        m.role === "assistant" &&
        !m.localOnly &&
        getModelById(m.modelId ?? "").provider === "mock"
    )
  );
}

/**
 * 승인 대기 중인 호출이 있는데 키가 없어 결정할 수 없는 제공자들.
 * 새로 고친 뒤 키를 다시 넣기 전의 상태에서 채워진다.
 */
export function providersBlockingApproval(
  messages: readonly ChatMessage[],
  providersWithKey: readonly string[]
): string[] {
  const blocked = new Set<string>();
  for (const m of messages) {
    if (!m.toolCalls?.some((c) => c.status === "pending")) continue;
    const provider = providerOf(m.modelId);
    if (provider && providerNeedsKey(provider) && !providersWithKey.includes(provider)) {
      blocked.add(provider);
    }
  }
  return [...blocked];
}

/**
 * 키가 없어 승인 결정을 처리하지 못했다는 안내를 대화 끝에 붙인다.
 * 같은 제공자의 안내가 이미 맨 끝에 있으면 다시 붙이지 않는다.
 */
export function appendKeyRequiredNotice(
  conv: ReturnType<typeof useConversations>,
  nextUid: (prefix: string) => string,
  conversationId: string,
  modelId: ModelId
): void {
  const provider = providerOf(modelId) ?? "unknown";
  const messages =
    conv.conversations.find((c) => c.id === conversationId)?.messages ?? [];
  if (messages[messages.length - 1]?.keyRequired?.provider === provider) return;
  conv.append(
    conversationId,
    [keyRequiredNotice(nextUid("msg"), modelId, formatNowTime(), provider)],
    { summaryTag: "키 다시 입력 필요" }
  );
}
