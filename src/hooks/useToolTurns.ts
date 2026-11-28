"use client";

import { useCallback, useEffect, useRef } from "react";
import { createToolTurn, executeFakeTool, findTool, TOOLS } from "@/core";
import type { ProviderEvent, ToolTurnEvent } from "@/core";
import { formatNowTime } from "./time";
import {
  idleMeter,
  type TurnRuntime,
  type TurnStart,
} from "./toolTurnTypes";
import { loopLimitNotice, pendingAssistantMessage } from "./turnMessages";
import type { useAuditLog } from "./useAuditLog";
import type { useConversations } from "./useConversations";
import type { useProviderStream } from "./useProviderStream";
import type { useTelemetry } from "./useTelemetry";
import { useToolResultRecorder } from "./useToolResultRecorder";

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
 * 감사 로그와 안내 메시지를 남긴다. 끝나기 전에 끊긴 요청도 측정 행을 남긴다. 승인을 기다리는 동안에는 스트림이 돌지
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

  const recordResult = useToolResultRecorder({
    conv,
    audit,
    nextUid,
    conversationsRef,
  });

  /**
   * 보낸 요청이 끝나기 전에 끊겼을 때 측정 행을 남긴다. 제공자에 도착한 요청은
   * 청구될 수 있으므로 건수에서 빠지지 않게 한다. 이미 행을 남긴 요청이나
   * 보낸 요청이 없는 턴에는 아무것도 하지 않는다.
   */
  const recordAborted = useCallback(
    (rt: TurnRuntime) => {
      if (!rt.meter.open) return;
      rt.meter.open = false;
      rt.meter.abortedRowId = nextUid("tel");
      telemetry.record({
        id: rt.meter.abortedRowId,
        conversationId: rt.conversationId,
        timestamp: formatNowTime(),
        modelId: rt.modelId,
        usage: rt.meter.usage,
        ttftMs: rt.meter.ttftMs,
        outcome: "aborted",
      });
    },
    [nextUid, telemetry]
  );

  const runTurn = useCallback(
    (turnId: string) => {
      const rt = turnsRef.current.get(turnId);
      if (!rt) return;
      activeTurnIdRef.current = turnId;
      const recordTelemetry = (outcome: "ok" | "error") => {
        const { usage, ttftMs, gotFirstToken } = rt.meter;
        rt.meter.open = false;
        telemetry.record({
          id: nextUid("tel"),
          conversationId: rt.conversationId,
          timestamp: formatNowTime(),
          modelId: rt.modelId,
          usage,
          ttftMs,
          outcome,
          // 응답이 오다가 난 오류는 중단처럼 사용량을 다 받지 못한 것으로 적는다.
          responseStarted: gotFirstToken || usage !== null,
        });
      };
      // 끊긴 뒤에 어댑터가 넘겨준 사용량은 이미 남긴 중단 행에 채운다.
      const onLateEvent = (event: ToolTurnEvent) => {
        const rowId = rt.meter.abortedRowId;
        if (event.type !== "provider" || event.event.type !== "usage") return;
        if (rowId) telemetry.fillUsage(rowId, event.event.usage);
      };

      stream.start(
        (signal) => rt.turn.run(signal),
        (event) => {
          const { conversationId } = rt;
          const target = { conversationId, messageId: rt.messageId };
          switch (event.type) {
            case "request_start":
              rt.meter = { ...idleMeter(), open: true };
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
                rt.meter.ttftMs = e.ttftMs;
                rt.meter.gotFirstToken = true;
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
                rt.meter.usage = e.usage;
              } else if (e.type === "done") {
                if (e.stopReason === "aborted") {
                  recordAborted(rt);
                  break;
                }
                conv.applyEvent(target, e);
                recordTelemetry("ok");
              } else {
                rt.meter.ttftMs = e.elapsedMs;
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
        },
        onLateEvent
      );
    },
    [
      conv,
      nextUid,
      onProviderEvent,
      recordAborted,
      recordResult,
      stream,
      telemetry,
    ]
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
        meter: idleMeter(),
      });
      runTurn(start.turnId);
    },
    [runTurn]
  );

  /**
   * 돌고 있던 루프를 버리고, 그 턴에 남은 미처리 호출을 닫는다. 보내 둔 요청이
   * 있었으면 중단 행을 남긴다.
   */
  const cancelActive = useCallback(() => {
    const turnId = activeTurnIdRef.current;
    if (!turnId) return;
    const rt = turnsRef.current.get(turnId);
    if (rt) recordAborted(rt);
    turnsRef.current.delete(turnId);
    activeTurnIdRef.current = null;
    conv.skipTurnToolCalls(turnId, formatNowTime());
  }, [conv, recordAborted]);

  const forget = useCallback((conversationId?: string) => {
    for (const [turnId, rt] of turnsRef.current) {
      if (!conversationId || rt.conversationId === conversationId) {
        turnsRef.current.delete(turnId);
      }
    }
  }, []);

  /** 지금 스트림을 돌리고 있는 턴의 모델. 도는 턴이 없으면 null */
  const activeModelId = useCallback(
    () => turnsRef.current.get(activeTurnIdRef.current ?? "")?.modelId ?? null,
    []
  );

  /**
   * 조건에 맞는 모델의 턴을 메모리에서 버린다. 화면의 호출 상태는 건드리지
   * 않으므로, 승인 대기 중이던 호출은 대기 상태로 남는다. 그 호출을 결정하면
   * 대화 기록에서 턴을 되살리며, 그때의 키로 어댑터를 새로 만든다.
   */
  const forgetModels = useCallback((matches: (modelId: string) => boolean) => {
    for (const [turnId, rt] of turnsRef.current) {
      if (matches(rt.modelId)) turnsRef.current.delete(turnId);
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
    activeModelId,
    forgetModels,
  };
}
