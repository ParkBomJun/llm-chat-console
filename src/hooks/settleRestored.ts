import { getModelById } from "@/core";
import type { ChatMessage, Conversation } from "@/types/console";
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

function settleMessage(m: ChatMessage, decidedAt: string): ChatMessage {
  if (m.isWaitingFirstToken || m.isStreaming) {
    // 받던 중이던 응답. 받은 데까지 남기고 중단으로 마무리한다.
    const closed = closeUnresolvedCalls(m, decidedAt, "expired");
    return {
      ...closed,
      isWaitingFirstToken: false,
      isStreaming: false,
      interruptedBy: "reload",
      content: m.content
        ? `${m.content}\n\n*(새로 고침으로 스트리밍이 중단되었습니다.)*`
        : "*(첫 글자 수신 전 새로 고침으로 요청이 중단되었습니다.)*",
    };
  }
  if (m.toolCalls?.some((c) => !c.result && c.status !== "skipped")) {
    return canResumeApproval(m) ? m : closeUnresolvedCalls(m, decidedAt, "expired");
  }
  return m;
}

/**
 * 저장된 대화를 불러온 직후, 새로 고치던 시점에 진행 중이던 것을 정리한다.
 * - 받던 중이던 응답은 중단으로 마무리한다.
 * - 승인 대기 중이던 호출은 이어 갈 수 있으면 그대로 두고, 없으면 만료로 닫는다.
 * 바뀐 것이 없는 대화와 메시지는 같은 객체를 돌려준다.
 */
export function settleRestoredConversations(
  conversations: Conversation[],
  decidedAt: string
): Conversation[] {
  return conversations.map((conversation) => {
    const messages = conversation.messages.map((m) => settleMessage(m, decidedAt));
    const changed = messages.some((m, i) => m !== conversation.messages[i]);
    return changed
      ? { ...conversation, summaryTag: "새로 고침으로 중단됨", messages }
      : conversation;
  });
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
