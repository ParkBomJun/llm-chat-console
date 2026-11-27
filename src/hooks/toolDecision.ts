import { RESTART_SERVICE_TOOL } from "@/core";

export interface ToolOutcomeText {
  /** 채팅 스트림에 남길 감사 안내 문구 */
  noticeText: string;
  /** 대화 목록에 보일 요약 태그 */
  summaryTag: string;
  /** 감사 로그의 대상과 메모 */
  target: string;
  auditNote: string;
}

interface ToolCallLike {
  toolName: string;
  input: Record<string, unknown>;
}

function targetOf(input: Record<string, unknown>): string {
  return typeof input.serviceId === "string" ? input.serviceId : "";
}

/** 사용자의 승인·거절을 화면과 감사 로그에 남길 문구로 바꾼다. */
export function describeToolDecision(
  call: ToolCallLike,
  decision: "approved" | "rejected"
): ToolOutcomeText {
  const approved = decision === "approved";
  const { toolName, input } = call;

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

  return {
    noticeText: approved
      ? `[도구 실행 완료] \`${toolName}\` 승인됨`
      : `[도구 실행 거절] \`${toolName}\` 거절됨`,
    summaryTag: approved ? "도구 승인됨" : "도구 거절됨",
    target: targetOf(input),
    auditNote: approved ? `${toolName} 실행 완료` : `${toolName} 요청 거절·차단`,
  };
}

/** 승인 없이 바로 실행한 도구 호출을 화면과 감사 로그에 남길 문구로 바꾼다. */
export function describeAutoToolRun(
  call: ToolCallLike,
  isError: boolean
): ToolOutcomeText {
  const target = targetOf(call.input);
  const about = target ? ` — 대상 \`${target}\`` : "";
  return {
    noticeText: isError
      ? `[도구 자동 실행 실패] \`${call.toolName}\`${about}. 승인이 필요 없는 도구라 바로 실행했지만 결과를 얻지 못했습니다.`
      : `[도구 자동 실행] \`${call.toolName}\`${about}. 승인이 필요 없는 조회 도구라 바로 실행했습니다.`,
    summaryTag: "도구 자동 실행",
    target,
    auditNote: isError
      ? `${call.toolName} 자동 실행 실패 (승인 불필요)`
      : `${call.toolName} 자동 실행 (승인 불필요)`,
  };
}

/** 도구 요청 반복이 한도에 닿았을 때 대화에 남기는 안내 */
export function describeLoopLimit(maxRequests: number): string {
  return `*(도구 요청이 메시지 하나당 최대 ${maxRequests}회 한도에 닿아 멈췄습니다. 마지막 응답이 요청한 도구는 실행하지 않았습니다. 이어서 진행하려면 새 메시지를 보내 주세요.)*`;
}
