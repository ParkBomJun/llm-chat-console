// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS } from "@/core";
import { TEST_KEY } from "@/core/providers/anthropic.testkit";
import { GEMINI_TEST_KEY } from "@/core/providers/gemini.testkit";
import { createMemoryStore } from "@/storage";
import {
  openSession,
  reload,
  settleSaves,
  stubProviders,
} from "./useChatSession.storage.testkit";
import {
  advance,
  assistantBubbles,
  CLAUDE,
  decide,
  pendingCard,
} from "./useChatSession.testkit";

const GEMINI = GEMINI_MODELS[1].id;
type Hook = Awaited<ReturnType<typeof openSession>>;

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("새로 고친 뒤 키 없이 승인 카드를 누를 때 (fetch 대역)", () => {
  async function reloadedWithPendingApproval(provider: "anthropic" | "gemini") {
    const bodies = stubProviders({
      anthropic: ["thinking-tool-restart.sse", "text.sse"],
      gemini: ["function-call-restart.sse", "text.sse"],
    });
    const key = provider === "anthropic" ? TEST_KEY : GEMINI_TEST_KEY;
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.setProviderKey(provider, key));
    act(() => first.result.current.createConversation());
    act(() => first.result.current.changeModel(provider === "anthropic" ? CLAUDE : GEMINI));
    act(() => {
      first.result.current.send("Restart worker-relay-01.");
    });
    await advance(300);
    await settleSaves();
    const { result } = await reload(first, store);
    return { result, bodies: bodies[provider], key, provider };
  }
  const notices = (result: Hook["result"]) =>
    (result.current.activeConversation?.messages ?? []).filter((m) => m.keyRequired);

  it.each(["anthropic", "gemini"] as const)(
    "%s: 결정을 기록하지 않고, 키를 다시 넣으라는 안내를 남긴다",
    async (provider) => {
      const { result, bodies } = await reloadedWithPendingApproval(provider);
      expect(result.current.approvalBlockedProviders).toEqual([provider]);

      expect(decide(result, "approved")).toBe(false);
      await advance(300);

      // 호출은 대기 상태 그대로이고, 감사 로그와 요청이 생기지 않는다.
      expect(pendingCard(result)?.toolCalls?.[0]).toMatchObject({ status: "pending" });
      expect(pendingCard(result)?.toolCalls?.[0].result).toBeUndefined();
      expect(result.current.auditLogs).toEqual([]);
      expect(bodies).toHaveLength(1);
      expect(result.current.isGenerating).toBe(false);

      const [notice] = notices(result);
      expect(notice).toMatchObject({ localOnly: true, keyRequired: { provider } });
      expect(notice.content).toContain("키를 다시 넣은 뒤");
    }
  );

  it("거절도 같은 방식으로 막고, 여러 번 눌러도 안내는 하나만 남는다", async () => {
    const { result } = await reloadedWithPendingApproval("anthropic");

    expect(decide(result, "rejected")).toBe(false);
    expect(decide(result, "approved")).toBe(false);
    expect(decide(result, "approved")).toBe(false);

    expect(notices(result)).toHaveLength(1);
    expect(pendingCard(result)).toBeDefined();
  });

  it("키를 다시 넣으면 승인이 처리되어 답이 이어지고, 안내는 모델에게 보내지 않는다", async () => {
    const { result, bodies, key } = await reloadedWithPendingApproval("anthropic");
    decide(result, "approved");

    act(() => result.current.setProviderKey("anthropic", key));
    expect(result.current.approvalBlockedProviders).toEqual([]);
    expect(decide(result, "approved")).toBe(true);
    await advance(300);

    expect(bodies).toHaveLength(2);
    expect(JSON.stringify(bodies[1])).toContain("tool_result");
    expect(JSON.stringify(bodies[1])).not.toContain("키를 다시 넣은 뒤");
    expect(result.current.auditLogs[0]).toMatchObject({ resolution: "approved" });
    expect(assistantBubbles(result).at(-1)?.content).toContain("Hello");
  });

  it("안내는 저장되지만 키는 저장되지 않는다", async () => {
    const { result } = await reloadedWithPendingApproval("gemini");
    decide(result, "approved");
    await settleSaves();

    expect(notices(result)).toHaveLength(1);
    expect(JSON.stringify(result.current.conversations)).not.toContain(GEMINI_TEST_KEY);
  });
});
