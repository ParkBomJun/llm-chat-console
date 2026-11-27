"use client";

import { useCallback, useState } from "react";
import { MOCK_MODELS, TOOLS } from "@/core";
import type { ProviderEvent, ProviderMessage, TokenUsage } from "@/core";
import type { ChatMessage, SimulationMode } from "@/types/console";
import type { StreamTarget } from "./conversationUpdates";
import { formatNowTime, formatShortTime } from "./time";
import { useAuditLog } from "./useAuditLog";
import { useConversations } from "./useConversations";
import { useProviderAccess } from "./useProviderAccess";
import { useProviderStream } from "./useProviderStream";
import { useTelemetry } from "./useTelemetry";
import { useToolDecision } from "./useToolDecision";
import { useUidCounter } from "./useUidCounter";

const NO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

/** 응답 하나가 쓸 수 있는 출력 토큰 상한 */
const MAX_OUTPUT_TOKENS = 64_000;

function toProviderMessages(messages: ChatMessage[]): ProviderMessage[] {
  return messages.flatMap((m) =>
    m.role !== "audit_notice" && m.content
      ? [{ role: m.role, content: m.content }]
      : []
  );
}

interface ChatSessionOptions {
  /** 어댑터 이벤트 구독자. 상태 반영이 끝난 뒤 이벤트마다 불린다. */
  onProviderEvent?: (event: ProviderEvent) => void;
}

/**
 * 대화, 측정, 감사 로그 상태를 묶고 어댑터 스트림과 잇는다.
 * 화면 컴포넌트는 여기서 받은 상태를 그리고 동작만 호출한다.
 */
export function useChatSession({ onProviderEvent }: ChatSessionOptions = {}) {
  const conv = useConversations();
  const telemetry = useTelemetry();
  const audit = useAuditLog();
  const stream = useProviderStream();
  const access = useProviderAccess();
  const { nextUid, peekUid } = useUidCounter();
  const [simulationMode, setSimulationMode] = useState<SimulationMode>("auto");

  const isGenerating = stream.isStreaming;
  // 키가 사라져 쓸 수 없게 된 모델이 골라져 있으면 mock 모델로 돌아간다.
  const selectedModelId = access.isModelAvailable(conv.selectedModelId)
    ? conv.selectedModelId
    : MOCK_MODELS[0].id;

  /** 진행 중인 스트림을 끊고, 채우던 말풍선을 중단 상태로 마무리한다. */
  const cancelActiveStream = useCallback(() => {
    if (!stream.isStreaming) return;
    stream.cancel();
    conv.interruptStreaming();
  }, [conv, stream]);

  const send = useCallback(
    (rawPrompt: string, overrideMode?: SimulationMode): boolean => {
      const promptText = rawPrompt.trim();
      if (!promptText || isGenerating) return false;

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
      const assistantMessage: ChatMessage = {
        id: nextUid("msg"),
        role: "assistant",
        modelId,
        content: "",
        timestamp: nowFull,
        isWaitingFirstToken: true,
        isStreaming: false,
      };
      const isNewConversation = !conv.activeConversationId;
      const conversationId = conv.activeConversationId ?? nextUid("conv");
      const target: StreamTarget = {
        conversationId,
        messageId: assistantMessage.id,
      };

      conv.startExchange({
        conversationId,
        isNewConversation,
        promptText,
        updatedAt: formatShortTime(),
        selectedModelId: modelId,
        userMessage,
        assistantMessage,
      });

      // scenario와 seed는 mock 어댑터만 쓴다.
      const adapter = makeAdapter({
        scenario: overrideMode ?? simulationMode,
        seed: peekUid(),
      });
      const history = toProviderMessages(conv.activeConversation?.messages ?? []);
      let ttftMs = 0;
      let usage = NO_USAGE;
      const recordTelemetry = (outcome: "ok" | "error") =>
        telemetry.record({
          id: nextUid("tel"),
          conversationId,
          timestamp: formatNowTime(),
          modelId,
          usage,
          ttftMs,
          outcome,
        });

      stream.start(
        adapter,
        {
          model: modelId,
          ...(access.system ? { system: access.system } : {}),
          messages: [...history, { role: "user", content: promptText }],
          tools: TOOLS,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
        },
        (event) => {
          switch (event.type) {
            case "first_token":
              ttftMs = event.ttftMs;
              conv.applyEvent(target, event);
              break;
            case "text_delta":
              conv.applyEvent(target, event);
              break;
            case "tool_call":
              conv.applyEvent(target, event, {
                toolApprovalId: nextUid("tool"),
              });
              break;
            case "usage":
              usage = event.usage;
              break;
            case "done":
              if (event.stopReason === "aborted") break;
              conv.applyEvent(target, event);
              recordTelemetry("ok");
              break;
            case "error":
              ttftMs = event.elapsedMs;
              conv.applyEvent(target, event, { retryPrompt: promptText });
              recordTelemetry("error");
              break;
          }
          onProviderEvent?.(event);
        }
      );
      return true;
    },
    [
      access,
      conv,
      isGenerating,
      nextUid,
      onProviderEvent,
      peekUid,
      selectedModelId,
      simulationMode,
      stream,
      telemetry,
    ]
  );

  const stop = cancelActiveStream;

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
      return send(retryPrompt, "code_reply");
    },
    [conv, isGenerating, send]
  );

  const decideTool = useToolDecision(conv, audit, nextUid);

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
      conv.remove(id);
    },
    [cancelActiveStream, conv]
  );

  const clearAll = useCallback(() => {
    stream.cancel();
    conv.clearAll();
    telemetry.clear();
    audit.clear();
  }, [audit, conv, stream, telemetry]);

  const restoreDefaults = useCallback(() => {
    stream.cancel();
    conv.restoreDefaults();
    telemetry.restoreDefaults();
    audit.clear();
  }, [audit, conv, stream, telemetry]);

  return {
    conversations: conv.conversations,
    activeConversationId: conv.activeConversationId,
    activeConversation: conv.activeConversation,
    selectedModelId,
    availableModels: access.availableModels,
    providersWithKey: access.providersWithKey,
    setProviderKey: access.setProviderKey,
    system: access.system,
    setSystem: access.setSystem,
    telemetry: telemetry.entries,
    auditLogs: audit.logs,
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
  };
}
