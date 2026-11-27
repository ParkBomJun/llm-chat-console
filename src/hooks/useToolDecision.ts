"use client";

import { useCallback } from "react";
import { formatNowTime, formatShortTime } from "./time";
import { describeToolDecision } from "./toolDecision";
import type { useAuditLog } from "./useAuditLog";
import type { useConversations } from "./useConversations";

/**
 * 도구 승인·거절을 대화와 감사 로그에 함께 기록하는 동작.
 * 기록했으면 true, 대상이 없거나 이미 결정된 요청이면 false를 돌려준다.
 */
export function useToolDecision(
  conv: ReturnType<typeof useConversations>,
  audit: ReturnType<typeof useAuditLog>,
  nextUid: (prefix: string) => string
) {
  return useCallback(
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
}
