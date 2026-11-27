import { act, renderHook } from "@testing-library/react";
import { vi } from "vitest";
import { ANTHROPIC_MODELS } from "@/core";
import {
  fixture,
  sseResponse,
  TEST_KEY,
} from "@/core/providers/anthropic.testkit";
import type { ChatMessage } from "@/types/console";
import { useChatSession } from "./useChatSession";

export const CLAUDE = ANTHROPIC_MODELS[0].id;

export function setup() {
  return renderHook(() => useChatSession());
}

export type Session = ReturnType<typeof setup>["result"];

export const messages = (result: Session): ChatMessage[] =>
  result.current.activeConversation?.messages ?? [];

export const assistantBubbles = (result: Session) =>
  messages(result).filter((m) => m.role === "assistant");

export const pendingCard = (result: Session) =>
  messages(result).find((m) => m.toolApproval?.decision === "pending");

export async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

/** 새 대화에서 mock으로 한 번 보내고 스트림이 멈출 때까지 기다린다. */
export async function sendOnFreshConversation(result: Session, prompt: string) {
  act(() => result.current.createConversation());
  act(() => {
    result.current.send(prompt);
  });
  await advance(30_000);
}

export function decide(result: Session, decision: "approved" | "rejected") {
  const card = pendingCard(result);
  let recorded = false;
  act(() => {
    recorded = result.current.decideTool(
      result.current.activeConversationId ?? "",
      card?.id ?? "",
      decision
    );
  });
  return recorded;
}

/** fetch 대역: 요청 순번에 따라 고정 응답을 돌려주고 요청 본문을 기록한다. */
export function stubAnthropic(pick: (index: number) => string) {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: unknown, init?: RequestInit) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return sseResponse(fixture(pick(bodies.length)));
    })
  );
  return bodies;
}

export function useClaude(result: Session) {
  act(() => result.current.setProviderKey("anthropic", TEST_KEY));
  act(() => result.current.createConversation());
  act(() => result.current.changeModel(CLAUDE));
}
