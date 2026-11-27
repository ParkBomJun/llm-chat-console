"use client";

import { useCallback } from "react";
import {
  createToolTurn,
  executeFakeTool,
  REJECTED_TOOL_RESULT,
  TOOLS,
} from "@/core";
import type { ProviderAdapter, ToolResultEvent } from "@/core";
import type { Conversation, ModelId } from "@/types/console";
import { toAssistantMessage, toProviderHistory } from "./providerHistory";
import type { useToolTurns } from "./useToolTurns";

interface ToolApprovalDeps {
  /** 승인 대기 중이던 호출을 이어 갈 어댑터. 쓸 수 없는 모델이면 null. */
  resolveAdapter: (modelId: ModelId) => ProviderAdapter | null;
  system: string;
  maxOutputTokens: number;
}

export function useToolApproval(
  turns: ReturnType<typeof useToolTurns>,
  conversations: Conversation[],
  isStreaming: boolean,
  deps: ToolApprovalDeps
) {
  /**
   * 승인 대기 중인 호출을 승인하거나 거절한다. callId를 주지 않으면 그 응답에서
   * 가장 먼저 대기 중인 호출에 적용한다. 기록했으면 true.
   */
  return useCallback(
    (
      conversationId: string,
      messageId: string,
      decision: "approved" | "rejected",
      callId?: string
    ): boolean => {
      if (isStreaming) return false;
      const conversation = conversations.find((c) => c.id === conversationId);
      const index = conversation?.messages.findIndex((m) => m.id === messageId) ?? -1;
      const message = conversation?.messages[index];
      const call = message?.toolCalls?.find(
        (c) => c.status === "pending" && (!callId || c.callId === callId)
      );
      if (!conversation || !message || !call) return false;

      const turnId = message.turnId ?? `orphan-${message.id}`;
      const modelId = message.modelId ?? conversation.selectedModelId;
      let rt = turns.getTurn(turnId);

      if (!rt) {
        // 루프 없이 남아 있던 승인 요청(초기 예시 대화 등). 대화 기록에서 이어 간다.
        // 새로 고친 뒤에 이어 가는 턴은 그 응답을 받을 때의 시스템 프롬프트를 쓴다.
        const system = message.requestSystem ?? deps.system;
        const adapter = deps.resolveAdapter(modelId);
        if (adapter) {
          rt = {
            turn: createToolTurn({
              adapter,
              request: {
                model: modelId,
                ...(system ? { system } : {}),
                messages: toProviderHistory(conversation.messages.slice(0, index)),
                tools: TOOLS,
                maxOutputTokens: deps.maxOutputTokens,
              },
              executeTool: executeFakeTool,
              resume: {
                assistant: toAssistantMessage(message),
                requestCount: message.requestIndex ?? 1,
              },
            }),
            conversationId,
            modelId,
            promptText: "",
            messageId,
            system,
          };
          turns.adoptTurn(turnId, rt);
        }
      }

      const event: ToolResultEvent | null = rt
        ? rt.turn.decide(call.callId, decision)
        : {
            // 이어 갈 어댑터가 없으면 결정만 기록한다.
            type: "tool_result",
            index: message.requestIndex ?? 1,
            call: { id: call.callId, name: call.toolName, input: call.input },
            resolution: decision,
            result:
              decision === "approved"
                ? executeFakeTool({
                    id: call.callId,
                    name: call.toolName,
                    input: call.input,
                  })
                : REJECTED_TOOL_RESULT,
          };
      if (!event) return false;

      turns.recordResult({ conversationId, modelId }, messageId, event);
      if (rt?.turn.status === "ready") turns.runTurn(turnId);
      return true;
    },
    [conversations, deps, isStreaming, turns]
  );
}
