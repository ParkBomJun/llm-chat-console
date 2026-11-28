// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { advance, assistantBubbles, setup, type Session } from "./useChatSession.testkit";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

const summaryOf = (result: Session, id: string | null) =>
  result.current.conversations.find((c) => c.id === id)?.summaryTag;

/** 새 대화에서 긴 답을 받기 시작한 데까지 간다. */
async function startStreaming(result: Session) {
  act(() => result.current.createConversation());
  act(() => {
    result.current.send("긴 설명을 부탁해");
  });
  await advance(1_500);
  expect(assistantBubbles(result)[0].isStreaming).toBe(true);
  return result.current.activeConversationId;
}

describe("중단한 대화의 목록 요약 (mock)", () => {
  it("받는 동안에는 스트리밍 중이고, 중단하면 중단됨으로 바뀌어 그대로 남는다", async () => {
    const { result } = setup();
    const id = await startStreaming(result);
    expect(summaryOf(result, id)).toBe("스트리밍 중");

    act(() => result.current.stop());

    expect(summaryOf(result, id)).toBe("중단됨");
    expect(assistantBubbles(result)[0]).toMatchObject({
      isStreaming: false,
      interruptedBy: "user",
    });
    // 끊긴 요청에서 뒤늦게 오는 것이 있어도 요약을 되돌리지 않는다.
    await advance(30_000);
    expect(summaryOf(result, id)).toBe("중단됨");
  });

  it("첫 글자를 기다리던 중에 중단해도 중단됨이다", async () => {
    const { result } = setup();
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("안녕");
    });
    await advance(10);
    const id = result.current.activeConversationId;

    act(() => result.current.stop());

    expect(summaryOf(result, id)).toBe("중단됨");
  });

  it("대화를 바꿔 끊긴 대화도 중단됨이고, 다른 대화의 요약은 건드리지 않는다", async () => {
    const { result } = setup();
    const others = Object.fromEntries(
      result.current.conversations.map((c) => [c.id, c.summaryTag])
    );
    const id = await startStreaming(result);

    act(() => result.current.createConversation());
    await advance(30_000);

    expect(result.current.activeConversationId).not.toBe(id);
    expect(summaryOf(result, id)).toBe("중단됨");
    for (const [otherId, tag] of Object.entries(others)) {
      expect(summaryOf(result, otherId)).toBe(tag);
    }
  });

  it("중단한 뒤 다시 보내 끝까지 받으면 응답 완료가 된다", async () => {
    const { result } = setup();
    const id = await startStreaming(result);
    act(() => result.current.stop());

    act(() => {
      result.current.send("이어서");
    });
    await advance(30_000);

    expect(summaryOf(result, id)).toBe("응답 완료");
  });
});
