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

describe("새로 고침 시점에 진행 중이던 것 (mock)", () => {
  it("받던 중에 끊긴 요청은 사용량을 알 수 없는 측정 행을 하나 남기고, 다시 새로 고쳐도 늘지 않는다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.createConversation());
    act(() => {
      first.result.current.send("긴 설명을 부탁해");
    });
    await advance(1_500);
    const conversationId = first.result.current.activeConversationId;
    const before = first.result.current.telemetry.length;

    const second = await reload(first, store);

    const rows = second.result.current.telemetry;
    expect(rows).toHaveLength(before + 1);
    expect(rows.at(-1)).toMatchObject({
      conversationId,
      outcome: "aborted",
      usageStatus: "unknown",
      inputTokens: 0,
      outputTokens: 0,
      costCu: 0,
      ttftMs: 0,
    });

    // 정리한 상태는 다른 변경이 없어도 저장되므로 같은 행이 그대로 돌아온다.
    await settleSaves();
    const third = await reload(second, store);

    expect(third.result.current.telemetry).toEqual(rows);
  });

  it("글자가 나오던 응답은 받은 데까지 남기고 중단으로 마무리한다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.createConversation());
    act(() => {
      first.result.current.send("긴 설명을 부탁해");
    });
    await advance(1_500);
    const partial = assistantBubbles(first.result)[0];
    expect(partial.isStreaming).toBe(true);
    expect(partial.content.length).toBeGreaterThan(0);

    const { result } = await reload(first, store);

    const [bubble] = assistantBubbles(result);
    expect(bubble).toMatchObject({
      isStreaming: false,
      isWaitingFirstToken: false,
      interruptedBy: "reload",
    });
    expect(bubble.content.startsWith(partial.content)).toBe(true);
    expect(bubble.content).toContain("새로 고침으로 스트리밍이 중단되었습니다");
    expect(result.current.isGenerating).toBe(false);

    // 멈춘 응답 뒤에 이어서 보낼 수 있다.
    act(() => {
      result.current.send("이어서");
    });
    await advance(30_000);
    expect(assistantBubbles(result)).toHaveLength(2);
    expect(assistantBubbles(result)[1].isStreaming).toBe(false);
  });

  it("첫 글자를 기다리던 응답도 중단으로 마무리한다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.createConversation());
    act(() => {
      first.result.current.send("안녕");
    });
    await advance(10);
    expect(assistantBubbles(first.result)[0].isWaitingFirstToken).toBe(true);

    const { result } = await reload(first, store);

    expect(assistantBubbles(result)[0]).toMatchObject({
      isWaitingFirstToken: false,
      interruptedBy: "reload",
    });
    expect(assistantBubbles(result)[0].content).toContain("새로 고침으로 요청이 중단");
  });

  it("승인 대기 중이던 호출은 그대로 남고, 불러온 뒤에 승인하면 답을 이어 간다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.createConversation());
    act(() => {
      first.result.current.send("워커 재기동 요청");
    });
    await advance(30_000);
    expect(pendingCard(first.result)).toBeDefined();
    await settleSaves();

    const { result } = await reload(first, store);

    expect(pendingCard(result)?.toolApproval).toMatchObject({
      toolName: "restart_service",
      decision: "pending",
    });
    expect(decide(result, "approved")).toBe(true);
    await advance(30_000);
    const bubbles = assistantBubbles(result);
    expect(bubbles).toHaveLength(2);
    expect(bubbles[0].toolCalls?.[0]).toMatchObject({ status: "approved" });
    expect(bubbles[1].content).toContain("재기동이 정상 완료되었습니다");
    expect(result.current.auditLogs[0]).toMatchObject({ resolution: "approved" });
  });
});

/**
 * 승인 대기에서 멈춘 대화를 승인해 이어 보내고, 다음 턴을 한 번 더 보낸다.
 * reloads가 true면 승인 전과 다음 턴 전에 새로 고친다. 보낸 요청 본문을 돌려준다.
 */
async function approveAndContinue(
  provider: "anthropic" | "gemini",
  reloads: boolean
) {
  const bodies = stubProviders({
    anthropic: ["thinking-tool-restart.sse", "text.sse", "text.sse"],
    gemini: ["function-call-restart.sse", "text.sse", "text.sse"],
  });
  const modelId = provider === "anthropic" ? CLAUDE : GEMINI;
  const key = provider === "anthropic" ? TEST_KEY : GEMINI_TEST_KEY;
  const store = createMemoryStore();
  let hook: Hook = await openSession(store);
  const refresh = async (editSystem = false) => {
    if (!reloads) return;
    await settleSaves();
    hook = await reload(hook, store);
    // 키는 저장되지 않으므로 다시 넣는다.
    act(() => hook.result.current.setProviderKey(provider, key));
    if (editSystem) act(() => hook.result.current.setSystem("Edited after reload."));
  };

  act(() => hook.result.current.setProviderKey(provider, key));
  act(() => hook.result.current.createConversation());
  act(() => hook.result.current.changeModel(modelId));
  act(() => hook.result.current.setSystem("Original system prompt."));
  act(() => {
    hook.result.current.send("Restart worker-relay-01.");
  });
  await advance(300);

  await refresh(true);
  const hadPendingCard = Boolean(pendingCard(hook.result));
  decide(hook.result, "approved");
  await advance(300);

  await refresh();
  act(() => hook.result.current.setSystem("Original system prompt."));
  act(() => {
    hook.result.current.send("Thanks.");
  });
  await advance(300);
  return { bodies: bodies[provider], hadPendingCard, result: hook.result };
}

describe("불러온 대화에서 이어 보내기: Anthropic (fetch 대역)", () => {
  it("새로 고친 뒤 승인하면 새로 고치지 않았을 때와 같은 요청을 보낸다", async () => {
    const control = await approveAndContinue("anthropic", false);
    const reloaded = await approveAndContinue("anthropic", true);

    expect(reloaded.hadPendingCard).toBe(true);
    expect(reloaded.bodies).toHaveLength(3);
    expect(reloaded.bodies[1]).toEqual(control.bodies[1]);
    expect(reloaded.bodies[2]).toEqual(control.bodies[2]);
  });

  it("생각 블록과 가려진 생각 블록이 서명까지 그대로 실린다", async () => {
    const { bodies } = await approveAndContinue("anthropic", true);
    const messages = bodies[1].messages as { role: string; content: unknown }[];
    const assistant = messages.find((m) => m.role === "assistant");

    expect(assistant?.content).toEqual([
      {
        type: "thinking",
        thinking: "",
        signature: "EqQBCgIYAhIM1gbcDa9GJwZA2b3hGgxBdjrkzLoky3dl1pkiMOYds...",
      },
      {
        type: "redacted_thinking",
        data: "EmwKAhgBEgy3va3pzix/LafPsn4aDFIT2Xlxh0L5L8rLVyIw...",
      },
      { type: "text", text: "Restarting the worker." },
      {
        type: "tool_use",
        id: "toolu_01RestartExample",
        name: "restart_service",
        input: { serviceId: "worker-relay-01" },
      },
    ]);
  });

  it("새로 고친 뒤 시스템 프롬프트를 바꿔도, 이어 가는 턴은 처음 값으로 보낸다", async () => {
    const { bodies } = await approveAndContinue("anthropic", true);

    expect(JSON.stringify(bodies[1].system)).toContain("Original system prompt.");
    expect(JSON.stringify(bodies[1].system)).not.toContain("Edited after reload.");
  });
});

describe("불러온 대화에서 이어 보내기: Gemini (fetch 대역)", () => {
  it("새로 고친 뒤 승인하면 새로 고치지 않았을 때와 같은 요청을 보낸다", async () => {
    const control = await approveAndContinue("gemini", false);
    const reloaded = await approveAndContinue("gemini", true);

    expect(reloaded.hadPendingCard).toBe(true);
    expect(reloaded.bodies).toHaveLength(3);
    expect(reloaded.bodies[1]).toEqual(control.bodies[1]);
    expect(reloaded.bodies[2]).toEqual(control.bodies[2]);
  });

  it("thought 스텝이 서명까지 그대로, 다음 턴에도 실린다", async () => {
    const { bodies } = await approveAndContinue("gemini", true);
    const steps = (body: Record<string, unknown>) =>
      body.input as { type: string; signature?: string }[];

    expect(steps(bodies[1]).map((s) => s.type)).toEqual([
      "user_input",
      "thought",
      "function_call",
      "function_result",
    ]);
    for (const body of [bodies[1], bodies[2]]) {
      const thought = steps(body).find((s) => s.type === "thought");
      expect(thought?.signature).toBe("EpoGCpcGAXLI2nx/...");
    }
    expect(steps(bodies[2]).at(-1)?.type).toBe("user_input");
  });
});
