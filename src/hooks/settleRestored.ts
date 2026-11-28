import { getModelById } from "@/core";
import type {
  ChatMessage,
  Conversation,
  InterruptReason,
} from "@/types/console";
import { IN_FLIGHT_SUMMARIES, INTERRUPTED_SUMMARY } from "./conversationUpdates";
import { closeUnresolvedCalls } from "./toolCallUpdates";

/**
 * 승인 대기 중인 호출을 불러온 뒤에도 이어서 결정할 수 있는지.
 *
 * 두 제공자 모두 서버에 대화를 두지 않고 매 요청에 기록 전체를 받으며, 도구
 * 결과를 언제까지 보내야 한다는 제한이나 생각 블록 서명의 만료가 문서에 없다
 * (docs/ARCHITECTURE.md의 "저장" 절). 그래서 응답이 끝까지 왔고(원본 메시지가
 * 있고) 남은 것이 승인 대기뿐이면 이어 갈 수 있다. mock은 원본이 없어도 된다.
 */
function canResumeApproval(m: ChatMessage): boolean {
  const open = (m.toolCalls ?? []).filter((c) => !c.result);
  if (m.fakeError || !open.every((c) => c.requiresApproval && c.status === "pending")) {
    return false;
  }
  const isMock = getModelById(m.modelId ?? "").provider === "mock";
  return Boolean(m.providerMessage) || isMock;
}

/**
 * 예전 버전이 응답 본문 끝에 붙여 저장한 중단 문구. 지금은 본문에 붙이지 않고
 * interruptedBy에만 적는다.
 */
const LEGACY_NOTES: readonly { text: string; reason: InterruptReason }[] = [
  { text: "*(사용자 요청으로 스트리밍이 중단되었습니다.)*", reason: "user" },
  { text: "*(첫 글자 수신 전 사용자에 의해 요청이 취소되었습니다.)*", reason: "user" },
  { text: "*(새로 고침으로 스트리밍이 중단되었습니다.)*", reason: "reload" },
  { text: "*(첫 글자 수신 전 새로 고침으로 요청이 중단되었습니다.)*", reason: "reload" },
];

/**
 * 예전에 저장된 응답의 본문 끝에서 중단 문구를 떼고 사유를 필드로 옮긴다.
 * 그대로 두면 화면에 문구와 표시가 겹쳐 보이고, 다음 요청에 모델의 말처럼
 * 실려 간다. 문구가 본문 맨 끝에 글자 그대로 있을 때만 뗀다.
 */
export function liftLegacyInterruptNote(m: ChatMessage): ChatMessage {
  if (m.role !== "assistant") return m;
  for (const { text, reason } of LEGACY_NOTES) {
    if (!m.content.endsWith(text)) continue;
    const content = m.content.slice(0, -text.length).replace(/\n\n$/, "");
    return { ...m, content, interruptedBy: m.interruptedBy ?? reason };
  }
  return m;
}

function settleMessage(m: ChatMessage, decidedAt: string): ChatMessage {
  if (m.isWaitingFirstToken || m.isStreaming) {
    // 받던 중이던 응답. 받은 데까지 남기고 중단으로 마무리한다.
    const closed = closeUnresolvedCalls(m, decidedAt, "expired");
    return {
      ...closed,
      isWaitingFirstToken: false,
      isStreaming: false,
      interruptedBy: "reload",
    };
  }
  if (m.toolCalls?.some((c) => !c.result && c.status !== "skipped")) {
    return canResumeApproval(m) ? m : closeUnresolvedCalls(m, decidedAt, "expired");
  }
  return m;
}

/**
 * 저장된 대화를 불러온 직후, 새로 고치던 시점에 진행 중이던 것을 정리한다.
 * - 받던 중이던 응답은 중단으로 마무리한다(본문은 받은 데까지 그대로 둔다).
 * - 예전 버전이 본문 끝에 붙여 둔 중단 문구는 떼고 사유를 필드로 옮긴다.
 * - 승인 대기 중이던 호출은 이어 갈 수 있으면 그대로 두고, 없으면 만료로 닫는다.
 * 바뀐 것이 없는 대화와 메시지는 같은 객체를 돌려준다.
 */
export function settleRestoredConversations(
  conversations: Conversation[],
  decidedAt: string
): Conversation[] {
  return conversations.map((conversation) => {
    const lifted = conversation.messages.map(liftLegacyInterruptNote);
    const messages = lifted.map((m) => settleMessage(m, decidedAt));
    const summaryTag = settledSummary(conversation, lifted, messages);
    if (
      summaryTag === conversation.summaryTag &&
      messages.every((m, i) => m === conversation.messages[i])
    ) {
      return conversation;
    }
    return { ...conversation, summaryTag, messages };
  });
}

/**
 * 정리한 뒤의 목록 요약.
 * - 이번에 중단으로 마무리한 응답이 있으면 새로 고침 중단이다.
 * - 예전 버전은 중단한 뒤에도 요약을 "스트리밍 중"으로 남겨 저장했다. 받는
 *   중인 응답이 없는데 그런 요약이 남아 있으면 마지막 중단의 사유로 바꾼다.
 * - 그 밖에는(문구만 옮긴 대화 포함) 그대로 둔다.
 */
function settledSummary(
  conversation: Conversation,
  lifted: ChatMessage[],
  messages: ChatMessage[]
): string {
  if (messages.some((m, i) => m !== lifted[i] && m.interruptedBy === "reload")) {
    return INTERRUPTED_SUMMARY.reload;
  }
  if (!IN_FLIGHT_SUMMARIES.includes(conversation.summaryTag)) {
    return conversation.summaryTag;
  }
  const last = messages.findLast((m) => m.role === "assistant");
  return last?.interruptedBy
    ? INTERRUPTED_SUMMARY[last.interruptedBy]
    : conversation.summaryTag;
}

/**
 * 불러온 기록에 쓰인 일련번호 중 가장 큰 값. 새로 발급하는 id가 겹치지 않게
 * 번호를 이보다 크게 올리는 데 쓴다.
 */
export function highestUid(ids: Iterable<string>): number {
  let highest = 0;
  for (const id of ids) {
    const n = Number(/(\d{1,9})$/.exec(id)?.[1] ?? 0);
    if (n > highest) highest = n;
  }
  return highest;
}
