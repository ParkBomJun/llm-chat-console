"use client";

import { useCallback, useState } from "react";
import type { ProviderEvent } from "@/core";
import { INITIAL_CONVERSATIONS } from "@/mock";
import type {
  ChatMessage,
  Conversation,
  InterruptReason,
  ModelId,
  ToolCallState,
  ToolSkipReason,
} from "@/types/console";
import {
  applyProviderEvent,
  beginExchange,
  markErrorRetried,
  markInterrupted,
  type ExchangeStart,
  type StreamEventContext,
  type StreamTarget,
} from "./conversationUpdates";
import { formatShortTime } from "./time";
import {
  addToolCall,
  appendMessages,
  applyToolResult,
  skipToolCallsOfTurn,
  skipUnresolvedToolCalls,
  type ToolResultUpdate,
} from "./toolCallUpdates";

function cloneInitialConversations(): Conversation[] {
  return structuredClone(INITIAL_CONVERSATIONS);
}

export interface ConversationsState {
  conversations: Conversation[];
  activeConversationId: string | null;
  selectedModelId: ModelId;
}

/**
 * 대화 목록, 현재 대화, 선택된 모델.
 * startEmpty면 초기 예시 대화 없이 빈 상태로 시작한다(저장된 내용을 불러오는 동안).
 */
export function useConversations(startEmpty = false) {
  const [conversations, setConversations] = useState<Conversation[]>(() =>
    startEmpty ? [] : cloneInitialConversations()
  );
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(startEmpty ? null : "conv-01");
  const [selectedModelId, setSelectedModelId] = useState<ModelId>("model-c");

  const activeConversation =
    conversations.find((c) => c.id === activeConversationId) ?? null;

  const select = useCallback(
    (id: string) => {
      setActiveConversationId(id);
      const target = conversations.find((c) => c.id === id);
      if (target) setSelectedModelId(target.selectedModelId);
    },
    [conversations]
  );

  const changeModel = useCallback(
    (nextModel: ModelId) => {
      setSelectedModelId(nextModel);
      if (!activeConversationId) return;
      setConversations((prev) =>
        prev.map((c) =>
          c.id === activeConversationId
            ? { ...c, selectedModelId: nextModel }
            : c
        )
      );
    },
    [activeConversationId]
  );

  const create = useCallback(
    (newId: string) => {
      const newConv: Conversation = {
        id: newId,
        title: "새 가상 세션",
        summaryTag: "빈 대화",
        updatedAt: formatShortTime(),
        selectedModelId,
        messages: [],
      };
      setConversations((prev) => [newConv, ...prev]);
      setActiveConversationId(newId);
    },
    [selectedModelId]
  );

  const remove = useCallback(
    (id: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId !== id) return;
      const next = conversations.find((c) => c.id !== id);
      setActiveConversationId(next?.id ?? null);
      if (next) setSelectedModelId(next.selectedModelId);
    },
    [activeConversationId, conversations]
  );

  const clearAll = useCallback(() => {
    setConversations([]);
    setActiveConversationId(null);
  }, []);

  const restoreDefaults = useCallback(() => {
    const initialConvs = cloneInitialConversations();
    setConversations(initialConvs);
    setActiveConversationId(initialConvs[0]?.id ?? null);
    setSelectedModelId(initialConvs[0]?.selectedModelId ?? "model-c");
  }, []);

  /** 저장된 상태로 통째로 바꾼다. */
  const hydrate = useCallback((state: ConversationsState) => {
    setConversations(state.conversations);
    setActiveConversationId(state.activeConversationId);
    setSelectedModelId(state.selectedModelId);
  }, []);

  const startExchange = useCallback((start: ExchangeStart) => {
    setConversations((prev) => beginExchange(prev, start));
    if (start.isNewConversation) setActiveConversationId(start.conversationId);
  }, []);

  const applyEvent = useCallback(
    (
      target: StreamTarget,
      event: ProviderEvent,
      context?: StreamEventContext
    ) => {
      setConversations((prev) =>
        applyProviderEvent(prev, target, event, context)
      );
    },
    []
  );

  const interruptStreaming = useCallback((reason: InterruptReason) => {
    setConversations((prev) => markInterrupted(prev, reason));
  }, []);

  const markRetried = useCallback((target: StreamTarget) => {
    setConversations((prev) => markErrorRetried(prev, target));
  }, []);

  const append = useCallback(
    (
      conversationId: string,
      messages: ChatMessage[],
      patch?: Partial<Pick<Conversation, "summaryTag" | "updatedAt">>
    ) => {
      setConversations((prev) =>
        appendMessages(prev, conversationId, messages, patch)
      );
    },
    []
  );

  const recordToolCall = useCallback(
    (target: StreamTarget, call: ToolCallState, approvalCardId: string) => {
      setConversations((prev) =>
        addToolCall(prev, target, call, approvalCardId)
      );
    },
    []
  );

  const recordToolResult = useCallback(
    (target: StreamTarget, update: ToolResultUpdate) => {
      setConversations((prev) => applyToolResult(prev, target, update));
    },
    []
  );

  const skipToolCalls = useCallback(
    (target: StreamTarget, decidedAt: string, reason: ToolSkipReason) => {
      setConversations((prev) =>
        skipUnresolvedToolCalls(prev, target, decidedAt, reason)
      );
    },
    []
  );

  const skipTurnToolCalls = useCallback((turnId: string, decidedAt: string) => {
    setConversations((prev) => skipToolCallsOfTurn(prev, turnId, decidedAt));
  }, []);

  return {
    conversations,
    activeConversationId,
    activeConversation,
    selectedModelId,
    select,
    changeModel,
    create,
    remove,
    clearAll,
    restoreDefaults,
    hydrate,
    startExchange,
    applyEvent,
    interruptStreaming,
    markRetried,
    append,
    recordToolCall,
    recordToolResult,
    skipToolCalls,
    skipTurnToolCalls,
  };
}
