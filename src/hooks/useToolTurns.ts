"use client";

import { useCallback, useEffect, useRef } from "react";
import { createToolTurn, executeFakeTool, findTool, TOOLS } from "@/core";
import type { ProviderEvent, ToolResultEvent } from "@/core";
import { formatNowTime, formatShortTime } from "./time";
import {
  NO_USAGE,
  type TurnContext,
  type TurnRuntime,
  type TurnStart,
} from "./toolTurnTypes";
import { describeAutoToolRun, describeToolDecision } from "./toolDecision";
import { loopLimitNotice, pendingAssistantMessage } from "./turnMessages";
import type { useAuditLog } from "./useAuditLog";
import type { useConversations } from "./useConversations";
import type { useProviderStream } from "./useProviderStream";
import type { useTelemetry } from "./useTelemetry";

interface ToolTurnDeps {
  conv: ReturnType<typeof useConversations>;
  telemetry: ReturnType<typeof useTelemetry>;
  audit: ReturnType<typeof useAuditLog>;
  stream: ReturnType<typeof useProviderStream>;
  nextUid: (prefix: string) => string;
  onProviderEvent?: (event: ProviderEvent) => void;
}

/**
 * 도구 루프를 화면 상태와 잇는다.
 * 요청마다 응답 말풍선과 측정 행을 하나씩 만들고, 도구 호출이 처리될 때마다
 * 감사 로그와 안내 메시지를 남긴다. 승인을 기다리는 동안에는 스트림이 돌지
 * 않으며, 결정이 모두 나면 다음 요청을 보낸다.
 */
export function useToolTurns(deps: ToolTurnDeps) {
  const { conv, telemetry, audit, stream, nextUid, onProviderEvent } = deps;
  const turnsRef = useRef(new Map<string, TurnRuntime>());
  const activeTurnIdRef = useRef<string | null>(null);
  const conversationsRef = useRef(conv.conversations);

  useEffect(() => {
    conversationsRef.current = conv.conversations;
  }, [conv.conversations]);

  const recordResult = useCallback(
    (rt: TurnContext, messageId: string, event: ToolResultEvent) => {
      const decidedAt = formatNowTime();
      const call = { toolName: event.call.name, input: event.call.input };
      const outcome =
        event.resolution === "auto"
          ? describeAutoToolRun(call, event.result.isError)
          : describeToolDecision(call, event.resolution);
      const decision = event.resolution === "rejected" ? "rejected" : "approved";
      const title =
        conversationsRef.current.find((c) => c.id === rt.conversationId)
          ?.title ?? "";

      conv.recordToolResult(
        { conversationId: rt.conversationId, messageId },
        {
          callId: event.call.id,
          status: event.resolution,
          result: event.result,
          decidedAt,
        }
      );
      conv.append(
        rt.conversationId,
        [
          {
            id: nextUid("audit-msg"),
            role: "audit_notice",
            modelId: rt.modelId,
            content: outcome.noticeText,
            timestamp: decidedAt,
            auditResult: {
              toolName: event.call.name,
              decision,
              resolution: event.resolution,
            },
          },
        ],
        { summaryTag: outcome.summaryTag, updatedAt: formatShortTime() }
      );
      audit.add({
        id: nextUid("audit"),
        timestamp: decidedAt,
        conversationId: rt.conversationId,
        conversationTitle: title,
        modelId: rt.modelId,
        toolName: event.call.name,
        target: outcome.target,
        decision,
        resolution: event.resolution,
        note: outcome.auditNote,
      });
    },
    [audit, conv, nextUid]
  );

  const runTurn = useCallback(
    (turnId: string) => {
      const rt = turnsRef.current.get(turnId);
      if (!rt) return;
      activeTurnIdRef.current = turnId;
      let ttftMs = 0;
      let usage = NO_USAGE;
      const recordTelemetry = (outcome: "ok" | "error") =>
        telemetry.record({
          id: nextUid("tel"),
          conversationId: rt.conversationId,
          timestamp: formatNowTime(),
          modelId: rt.modelId,
          usage,
          ttftMs,
          outcome,
        });

      stream.start(
        (signal) => rt.turn.run(signal),
        (event) => {
          const { conversationId } = rt;
          const target = { conversationId, messageId: rt.messageId };
          switch (event.type) {
            case "request_start":
              ttftMs = 0;
              usage = NO_USAGE;
              if (event.index === 1) break;
              // 두 번째 요청부터는 응답마다 새 말풍선을 만든다.
              rt.messageId = nextUid("msg");
              conv.append(
                conversationId,
                [
                  pendingAssistantMessage(
                    rt.messageId,
                    rt.modelId,
                    formatNowTime(),
                    turnId,
                    event.index,
                    rt.system
                  ),
                ],
                { summaryTag: "응답 생성 중" }
              );
              break;

            case "provider": {
              const e = event.event;
              if (e.type === "first_token") {
                ttftMs = e.ttftMs;
                conv.applyEvent(target, e);
              } else if (e.type === "text_delta") {
                conv.applyEvent(target, e);
              } else if (e.type === "tool_call") {
                const requiresApproval =
                  findTool(TOOLS, e.call.name)?.requiresApproval ?? false;
                conv.recordToolCall(
                  target,
                  {
                    callId: e.call.id,
                    toolName: e.call.name,
                    input: e.call.input,
                    requiresApproval,
                    status: requiresApproval ? "pending" : "auto",
                  },
                  nextUid("tool")
                );
              } else if (e.type === "usage") {
                usage = e.usage;
              } else if (e.type === "done") {
                if (e.stopReason === "aborted") break;
                conv.applyEvent(target, e);
                recordTelemetry("ok");
              } else {
                ttftMs = e.elapsedMs;
                conv.applyEvent(target, e, { retryPrompt: rt.promptText });
                recordTelemetry("error");
              }
              onProviderEvent?.(e);
              break;
            }

            case "tool_result":
              recordResult(rt, rt.messageId, event);
              break;

            case "awaiting_approval":
              activeTurnIdRef.current = null;
              conv.append(conversationId, [], { summaryTag: "도구 승인 대기" });
              break;

            case "end":
              if (event.reason === "limit") {
                const now = formatNowTime();
                conv.skipToolCalls(target, now, "limit");
                conv.append(
                  conversationId,
                  [
                    loopLimitNotice(
                      nextUid("msg"),
                      rt.modelId,
                      now,
                      event.requestCount
                    ),
                  ],
                  { summaryTag: "도구 요청 한도 도달" }
                );
              }
              turnsRef.current.delete(turnId);
              if (activeTurnIdRef.current === turnId) {
                activeTurnIdRef.current = null;
              }
              break;
          }
        }
      );
    },
    [conv, nextUid, onProviderEvent, recordResult, stream, telemetry]
  );

  /** 새 사용자 메시지에 대한 루프를 시작한다. */
  const startTurn = useCallback(
    (start: TurnStart) => {
      turnsRef.current.set(start.turnId, {
        turn: createToolTurn({
          adapter: start.adapter,
          request: start.request,
          executeTool: executeFakeTool,
        }),
        conversationId: start.conversationId,
        modelId: start.modelId,
        promptText: start.promptText,
        messageId: start.messageId,
        system: start.request.system ?? "",
      });
      runTurn(start.turnId);
    },
    [runTurn]
  );

  /** 돌고 있던 루프를 버리고, 그 턴에 남은 미처리 호출을 닫는다. */
  const cancelActive = useCallback(() => {
    const turnId = activeTurnIdRef.current;
    if (!turnId) return;
    turnsRef.current.delete(turnId);
    activeTurnIdRef.current = null;
    conv.skipTurnToolCalls(turnId, formatNowTime());
  }, [conv]);

  const forget = useCallback((conversationId?: string) => {
    for (const [turnId, rt] of turnsRef.current) {
      if (!conversationId || rt.conversationId === conversationId) {
        turnsRef.current.delete(turnId);
      }
    }
  }, []);

  /** 승인 처리(useToolApproval)가 턴을 찾아 이어 돌릴 때 쓴다. */
  const getTurn = useCallback(
    (turnId: string) => turnsRef.current.get(turnId),
    []
  );
  const adoptTurn = useCallback((turnId: string, rt: TurnRuntime) => {
    turnsRef.current.set(turnId, rt);
  }, []);

  return {
    startTurn,
    runTurn,
    recordResult,
    getTurn,
    adoptTurn,
    cancelActive,
    forget,
  };
}
