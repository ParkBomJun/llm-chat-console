import { RESTART_SERVICE_TOOL } from "@/core";
import type { ToolApprovalCardData } from "@/types/console";

export interface ToolDecisionOutcome {
  /** 채팅 스트림에 남길 감사 안내 문구 */
  noticeText: string;
  /** 대화 목록에 보일 요약 태그 */
  summaryTag: string;
  /** 감사 로그의 대상과 메모 */
  target: string;
  auditNote: string;
}

/** 승인·거절 결과를 화면과 감사 로그에 남길 문구로 바꾼다. */
export function describeToolDecision(
  approval: ToolApprovalCardData,
  decision: "approved" | "rejected"
): ToolDecisionOutcome {
  const approved = decision === "approved";
  const { toolName, input } = approval;

  if (toolName === RESTART_SERVICE_TOOL.name) {
    const serviceId = String(input.serviceId);
    return {
      noticeText: approved
        ? `[도구 실행 완료] \`${toolName}\` 승인됨 — 가상 대상 \`${serviceId}\`(${String(input.graceSeconds)}초 드레인) 재기동 시뮬레이션이 정상 완료되었습니다.`
        : `[도구 실행 거절] \`${toolName}\` 거절됨 — 가상 대상 \`${serviceId}\`에 대한 재기동 호출이 사용자에 의해 차단되었습니다.`,
      summaryTag: approved ? "재기동 승인됨" : "재기동 거절됨",
      target: serviceId,
      auditNote: approved
        ? `${serviceId} 가상 서비스 안전 재기동 실행 완료`
        : `${serviceId} 가상 서비스 재기동 요청 거절·차단`,
    };
  }

  // 전용 문구가 없는 도구. 지금은 restart_service뿐이라 도달하지 않는다.
  return {
    noticeText: approved
      ? `[도구 실행 완료] \`${toolName}\` 승인됨`
      : `[도구 실행 거절] \`${toolName}\` 거절됨`,
    summaryTag: approved ? "도구 승인됨" : "도구 거절됨",
    target: "",
    auditNote: approved ? `${toolName} 실행 완료` : `${toolName} 요청 거절·차단`,
  };
}
