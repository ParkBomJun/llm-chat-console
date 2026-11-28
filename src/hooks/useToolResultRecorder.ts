"use client";

import { useCallback, type RefObject } from "react";
import type { ToolResultEvent } from "@/core";
import type { Conversation } from "@/types/console";
import { formatNowTime, formatShortTime } from "./time";
import type { TurnContext } from "./toolTurnTypes";
import { describeAutoToolRun, describeToolDecision } from "./toolDecision";
import type { useAuditLog } from "./useAuditLog";
import type { useConversations } from "./useConversations";

interface RecorderDeps {
  conv: ReturnType<typeof useConversations>;
  audit: ReturnType<typeof useAuditLog>;
  nextUid: (prefix: string) => string;
  /** 지금의 대화 목록. 감사 로그에 대화 제목을 적는 데 쓴다. */
  conversationsRef: RefObject<Conversation[]>;
}

/**
 * 도구 호출 한 건이 처리됐을 때(자동 실행, 승인, 거절) 호출 상태, 대화의 안내
 * 메시지, 감사 로그를 남기는 함수를 돌려준다.
 */
export function useToolResultRecorder(deps: RecorderDeps) {
  const { conv, audit, nextUid, conversationsRef } = deps;
  return useCallback(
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
    [audit, conv, conversationsRef, nextUid]
  );
}
