"use client";

import { useCallback, useState } from "react";
import { createMockAdapter, TOOLS } from "@/core";
import type { ProviderEvent, ProviderMessage, TokenUsage } from "@/core";
import type { ChatMessage, SimulationMode } from "@/types/console";
import type { StreamTarget } from "./conversationUpdates";
import { formatNowTime, formatShortTime } from "./time";
import { describeToolDecision } from "./toolDecision";
import { useAuditLog } from "./useAuditLog";
import { useConversations } from "./useConversations";
import { useProviderStream } from "./useProviderStream";
import { useTelemetry } from "./useTelemetry";
import { useUidCounter } from "./useUidCounter";

const NO_USAGE: TokenUsage = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
};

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
  const { nextUid, peekUid } = useUidCounter();
  const [simulationMode, setSimulationMode] = useState<SimulationMode>("auto");

  const isGenerating = stream.isStreaming;

  const send = useCallback(
    (rawPrompt: string, overrideMode?: SimulationMode): boolean => {
      const promptText = rawPrompt.trim();
      if (!promptText || isGenerating) return false;

      const modelId = conv.selectedModelId;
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

      const adapter = createMockAdapter({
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
          messages: [...history, { role: "user", content: promptText }],
          tools: TOOLS,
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
      conv,
      isGenerating,
      nextUid,
      onProviderEvent,
      peekUid,
      simulationMode,
      stream,
      telemetry,
    ]
  );

  const stop = useCallback(() => {
    stream.cancel();
    conv.interruptStreaming();
  }, [conv, stream]);

  const retry = useCallback(
    (messageId: string, retryPrompt: string): boolean => {
      const conversationId = conv.activeConversationId;
      if (!conversationId || isGenerating) return false;
      conv.markRetried({ conversationId, messageId });
      return send(retryPrompt, "code_reply");
    },
    [conv, isGenerating, send]
  );

  const decideTool = useCallback(
    (
      conversationId: string,
      messageId: string,
      decision: "approved" | "rejected"
    ): boolean => {
      const targetConv = conv.conversations.find((c) => c.id === conversationId);
      const targetMsg = targetConv?.messages.find((m) => m.id === messageId);
      const approval = targetMsg?.toolApproval;
      if (!targetConv || !targetMsg || !approval) return false;
      if (approval.decision !== "pending") return false;

      const decidedAt = formatNowTime();
      const modelId = targetMsg.modelId ?? targetConv.selectedModelId;
      const outcome = describeToolDecision(approval, decision);

      conv.resolveTool({
        conversationId,
        messageId,
        decision,
        decidedAt,
        summaryTag: outcome.summaryTag,
        updatedAt: formatShortTime(),
        notice: {
          id: nextUid("audit-msg"),
          role: "audit_notice",
          modelId,
          content: outcome.noticeText,
          timestamp: decidedAt,
          auditResult: { toolName: approval.toolName, decision },
        },
      });
      audit.add({
        id: nextUid("audit"),
        timestamp: decidedAt,
        conversationId,
        conversationTitle: targetConv.title,
        modelId,
        toolName: approval.toolName,
        target: outcome.target,
        decision,
        note: outcome.auditNote,
      });
      return true;
    },
    [audit, conv, nextUid]
  );

  const selectConversation = useCallback(
    (id: string) => {
      stream.cancel();
      conv.select(id);
    },
    [conv, stream]
  );

  const createConversation = useCallback(() => {
    stream.cancel();
    conv.create(nextUid("conv"));
  }, [conv, nextUid, stream]);

  const deleteConversation = useCallback(
    (id: string) => {
      stream.cancel();
      conv.remove(id);
    },
    [conv, stream]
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
    selectedModelId: conv.selectedModelId,
    telemetry: telemetry.entries,
    auditLogs: audit.logs,
    isGenerating,
    simulationMode,
    setSimulationMode,
    changeModel: conv.changeModel,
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
