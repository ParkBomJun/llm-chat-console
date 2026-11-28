"use client";

import { useCallback, useState } from "react";
import { getModelById, MOCK_MODELS, TOOLS } from "@/core";
import type { ProviderEvent } from "@/core";
import type {
  ChatMessage,
  InterruptReason,
  SimulationMode,
} from "@/types/console";
import type { KeyValueStore } from "@/storage";
import { repositoryUrl } from "./demoMode";
import { toProviderHistory } from "./providerHistory";
import {
  appendKeyRequiredNotice,
  providersBlockingApproval,
  sendsMockHistory,
} from "./sessionNotices";
import { formatNowTime, formatShortTime } from "./time";
import { pendingAssistantMessage } from "./turnMessages";
import { useAuditLog } from "./useAuditLog";
import { useConversations } from "./useConversations";
import { useKeyMemory } from "./useKeyMemory";
import type { KeyMemoryStores } from "./useKeyMemory";
import { useProviderAccess } from "./useProviderAccess";
import { useProviderKeyGuard } from "./useProviderKeyGuard";
import { useProviderStream } from "./useProviderStream";
import { useSessionReset } from "./useSessionReset";
import { useSessionStorage } from "./useSessionStorage";
import { useTelemetry } from "./useTelemetry";
import { useTelemetryCsv } from "./useTelemetryCsv";
import { useToolApproval } from "./useToolApproval";
import { useToolTurns } from "./useToolTurns";
import { useUidCounter } from "./useUidCounter";

/** 응답 하나가 쓸 수 있는 출력 토큰 상한 */
const MAX_OUTPUT_TOKENS = 64_000;

interface ChatSessionOptions {
  /** 어댑터 이벤트 구독자. 상태 반영이 끝난 뒤 이벤트마다 불린다. */
  onProviderEvent?: (event: ProviderEvent) => void;
  /**
   * 대화와 측정 기록을 둘 저장소. 주면 빈 상태로 시작해 저장된 내용을 불러오고,
   * 그 뒤로 바뀔 때마다 저장한다. 주지 않으면 메모리로만 동작한다.
   */
  store?: KeyValueStore;
  /** 키를 기억할 곳(보관함 데이터베이스, sessionStorage). 주지 않으면 키를 기억하지 않는다. */
  keyStores?: KeyMemoryStores;
}

/**
 * 대화, 측정, 감사 로그 상태를 묶고 어댑터 스트림과 잇는다.
 * 화면 컴포넌트는 여기서 받은 상태를 그리고 동작만 호출한다.
 */
export function useChatSession({
  onProviderEvent,
  store,
  keyStores,
}: ChatSessionOptions = {}) {
  const conv = useConversations(Boolean(store));
  const telemetry = useTelemetry(Boolean(store));
  const audit = useAuditLog();
  const stream = useProviderStream();
  const access = useProviderAccess();
  const { nextUid, peekUid, ensureAbove } = useUidCounter();
  const [simulationMode, setSimulationMode] = useState<SimulationMode>("auto");

  const isGenerating = stream.isStreaming;
  // 키가 사라져 쓸 수 없게 된 모델이 골라져 있으면 mock 모델로 돌아간다.
  const selectedModelId = access.isModelAvailable(conv.selectedModelId)
    ? conv.selectedModelId
    : MOCK_MODELS[0].id;

  const turns = useToolTurns({
    conv,
    telemetry,
    audit,
    stream,
    nextUid,
    onProviderEvent,
  });

  const { cancel: cancelStream } = stream;
  const { forget: forgetTurns } = turns;
  const resetRuntime = useCallback(() => {
    cancelStream();
    forgetTurns();
  }, [cancelStream, forgetTurns]);
  const storage = useSessionStorage({
    store,
    conv,
    telemetry,
    audit,
    access,
    ensureUidAbove: ensureAbove,
    resetRuntime,
  });
  const isRestoring = storage.status === "loading";

  const activeMessages = conv.activeConversation?.messages ?? [];
  // 가짜(mock) 응답이 든 대화를 실제 제공자에게 보내게 되는지
  const sendsFakeHistory = sendsMockHistory(selectedModelId, activeMessages);
  // 승인 대기 호출이 있지만 키가 없어 결정할 수 없는 제공자
  const approvalBlockedProviders = providersBlockingApproval(
    activeMessages,
    access.providersWithKey
  );

  /** 진행 중인 스트림을 끊고, 채우던 말풍선과 남은 도구 호출을 닫는다. */
  const cancelActiveStream = useCallback(
    (reason: InterruptReason = "user") => {
      if (!stream.isStreaming) return;
      stream.cancel();
      conv.interruptStreaming(reason);
      turns.cancelActive();
    },
    [conv, stream, turns]
  );

  const setProviderKey = useProviderKeyGuard(access, turns, cancelActiveStream);
  const keyMemory = useKeyMemory({ stores: keyStores, access, audit, nextUid, setProviderKey });

  const send = useCallback(
    (rawPrompt: string, mockScenario?: SimulationMode): boolean => {
      const promptText = rawPrompt.trim();
      if (!promptText || isGenerating || isRestoring) return false;

      const modelId = selectedModelId;
      const makeAdapter = access.adapterFactoryFor(modelId);
      if (!makeAdapter) return false;

      const nowFull = formatNowTime();
      const userMessage: ChatMessage = {
        id: nextUid("msg"),
        role: "user",
        content: promptText,
        timestamp: nowFull,
      };
      const assistantId = nextUid("msg");
      const turnId = `turn-${assistantId}`;
      const assistantMessage = pendingAssistantMessage(
        assistantId,
        modelId,
        nowFull,
        turnId,
        1,
        access.system
      );
      const isNewConversation = !conv.activeConversationId;
      const conversationId = conv.activeConversationId ?? nextUid("conv");

      conv.startExchange({
        conversationId,
        isNewConversation,
        promptText,
        updatedAt: formatShortTime(),
        selectedModelId: modelId,
        userMessage,
        assistantMessage,
      });

      turns.startTurn({
        turnId,
        conversationId,
        modelId,
        promptText,
        messageId: assistantMessage.id,
        // scenario와 seed는 mock 어댑터만 쓴다.
        adapter: makeAdapter({
          scenario: mockScenario ?? simulationMode,
          seed: peekUid(),
        }),
        // system과 tools는 이 턴이 끝날 때까지 지금 값 그대로 보낸다.
        request: {
          model: modelId,
          ...(access.system ? { system: access.system } : {}),
          messages: [
            ...toProviderHistory(conv.activeConversation?.messages ?? []),
            { role: "user", content: promptText },
          ],
          tools: TOOLS,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
      });
      return true;
    },
    [
      access,
      conv,
      isGenerating,
      isRestoring,
      nextUid,
      peekUid,
      selectedModelId,
      simulationMode,
      turns,
    ]
  );

  const stop = useCallback(() => cancelActiveStream("user"), [cancelActiveStream]);

  const changeModel = useCallback(
    (modelId: string) => {
      if (access.isModelAvailable(modelId)) conv.changeModel(modelId);
    },
    [access, conv]
  );

  const retry = useCallback(
    (messageId: string, retryPrompt: string): boolean => {
      const conversationId = conv.activeConversationId;
      if (!conversationId || isGenerating) return false;
      conv.markRetried({ conversationId, messageId });
      // mock에서는 같은 오류가 되풀이되지 않게 정상 응답 대본으로 다시 보낸다.
      const isMock = getModelById(selectedModelId).provider === "mock";
      return send(retryPrompt, isMock ? "code_reply" : undefined);
    },
    [conv, isGenerating, selectedModelId, send]
  );

  const decideTool = useToolApproval(turns, conv.conversations, isGenerating, {
    resolveAdapter: (modelId) =>
      access.adapterFactoryFor(modelId)?.({ seed: peekUid() }) ?? null,
    system: access.system,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    // 조용히 넘어가지 않도록 대화에 안내를 남긴다.
    onKeyRequired: (conversationId, modelId) =>
      appendKeyRequiredNotice(conv, nextUid, conversationId, modelId),
  });

  const selectConversation = useCallback(
    (id: string) => {
      cancelActiveStream();
      conv.select(id);
    },
    [cancelActiveStream, conv]
  );

  const createConversation = useCallback(() => {
    cancelActiveStream();
    conv.create(nextUid("conv"));
  }, [cancelActiveStream, conv, nextUid]);

  const deleteConversation = useCallback(
    (id: string) => {
      cancelActiveStream();
      turns.forget(id);
      conv.remove(id);
    },
    [cancelActiveStream, conv, turns]
  );

  const exportTelemetryCsv = useTelemetryCsv(
    telemetry.entries,
    conv.conversations,
    conv.activeConversationId
  );

  const { clearAll, restoreDefaults } = useSessionReset({
    conv,
    telemetry,
    audit,
    resetRuntime,
  });

  return {
    isDemo: access.isDemo,
    repositoryUrl: repositoryUrl(),
    conversations: conv.conversations,
    activeConversationId: conv.activeConversationId,
    activeConversation: conv.activeConversation,
    selectedModelId,
    sendsFakeHistory,
    approvalBlockedProviders,
    availableModels: access.availableModels,
    providersWithKey: access.providersWithKey,
    setProviderKey,
    system: access.system,
    setSystem: access.setSystem,
    telemetry: telemetry.entries,
    auditLogs: audit.logs,
    keyAuditLogs: audit.keyLogs,
    keyMemory,
    isGenerating,
    simulationMode,
    setSimulationMode,
    changeModel,
    send,
    stop,
    retry,
    decideTool,
    selectConversation,
    createConversation,
    deleteConversation,
    clearAll,
    restoreDefaults,
    exportTelemetryCsv,
    storage,
  };
}
