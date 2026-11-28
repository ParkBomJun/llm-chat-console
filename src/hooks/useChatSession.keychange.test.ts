// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS } from "@/core";
import { fixture, sseResponse, TEST_KEY } from "@/core/providers/anthropic.testkit";
import { GEMINI_TEST_KEY, geminiFixture } from "@/core/providers/gemini.testkit";
import {
  advance,
  assistantBubbles,
  CLAUDE,
  decide,
  pendingCard,
  setup,
  type Session,
} from "./useChatSession.testkit";

const GEMINI = GEMINI_MODELS[1].id;
const NEW_KEY = "replacement-key-not-a-real-credential";

interface Sent {
  provider: "anthropic" | "gemini";
  /** 요청에 실린 인증 헤더 값들을 이어 붙인 것 */
  credentials: string;
  signal: AbortSignal | null;
}

/**
 * fetch 대역. 제공자별로 고정 응답을 순서대로 돌려주고, 요청에 실린 키와 중단
 * 신호를 기록한다. 이름이 "hang"이면 중단될 때까지 응답하지 않는다.
 */
function stubProviders(script: { anthropic?: string[]; gemini?: string[] }) {
  const sent: Sent[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = request ? request.url : String(input);
      const headers = request ? request.headers : new Headers(init?.headers);
      const signal = request ? request.signal : (init?.signal ?? null);
      const provider = url.includes("api.anthropic.com") ? "anthropic" : "gemini";
      const index = sent.filter((s) => s.provider === provider).length;
      sent.push({
        provider,
        credentials: [
          headers.get("authorization"),
          headers.get("x-api-key"),
          headers.get("x-goog-api-key"),
        ].join(" "),
        signal,
      });
      const name = script[provider]?.[index] ?? "text.sse";
      if (name === "hang") {
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener("abort", () =>
            reject(new DOMException("The operation was aborted.", "AbortError"))
          );
        });
      }
      return sseResponse(provider === "anthropic" ? fixture(name) : geminiFixture(name));
    })
  );
  return sent;
}

function start(result: Session, provider: "anthropic" | "gemini", prompt: string) {
  const key = provider === "anthropic" ? TEST_KEY : GEMINI_TEST_KEY;
  act(() => result.current.setProviderKey(provider, key));
  act(() => result.current.createConversation());
  act(() => result.current.changeModel(provider === "anthropic" ? CLAUDE : GEMINI));
  act(() => {
    result.current.send(prompt);
  });
}

const setKey = (result: Session, provider: string, key: string | null) =>
  act(() => result.current.setProviderKey(provider, key));

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("응답을 받는 중에 키를 지우거나 바꿀 때 (fetch 대역)", () => {
  // 첫 응답이 조회 도구를 부르고, 그 결과를 보내는 둘째 요청이 응답 없이 걸려 있다.
  const midTurn = { anthropic: ["thinking-tool-use.sse", "hang"] };

  it("키를 지우면 걸려 있던 요청을 끊고 중단으로 마무리하며, 더 요청하지 않는다", async () => {
    const sent = stubProviders(midTurn);
    const { result } = setup();
    start(result, "anthropic", "Check worker-relay-01.");
    await advance(300);
    expect(sent).toHaveLength(2);
    expect(result.current.isGenerating).toBe(true);

    setKey(result, "anthropic", null);
    await advance(30_000);

    expect(sent[1].signal?.aborted).toBe(true);
    expect(sent).toHaveLength(2);
    expect(result.current.isGenerating).toBe(false);
    const bubbles = assistantBubbles(result);
    expect(bubbles.at(-1)).toMatchObject({ content: "", interruptedBy: "key_change" });
    expect(bubbles.some((m) => m.isStreaming || m.isWaitingFirstToken)).toBe(false);
    expect(result.current.providersWithKey).toEqual([]);
  });

  it("키를 바꿔도 예전 키의 요청을 끊고, 다음 요청은 새 키로만 나간다", async () => {
    const sent = stubProviders({ anthropic: ["thinking-tool-use.sse", "hang", "text.sse"] });
    const { result } = setup();
    start(result, "anthropic", "Check worker-relay-01.");
    await advance(300);

    setKey(result, "anthropic", NEW_KEY);
    await advance(300);
    expect(sent[1].signal?.aborted).toBe(true);
    expect(result.current.isGenerating).toBe(false);

    act(() => {
      result.current.send("Again.");
    });
    await advance(300);

    expect(sent).toHaveLength(3);
    expect(sent[2].credentials).toContain(NEW_KEY);
    expect(sent[2].credentials).not.toContain(TEST_KEY);
    expect(assistantBubbles(result).at(-1)?.content).toContain("Hello");
  });

  it("같은 키를 다시 넣으면 받던 응답을 끊지 않는다", async () => {
    const sent = stubProviders(midTurn);
    const { result } = setup();
    start(result, "anthropic", "Check worker-relay-01.");
    await advance(300);

    setKey(result, "anthropic", `  ${TEST_KEY} `);
    await advance(300);

    expect(sent[1].signal?.aborted).toBe(false);
    expect(result.current.isGenerating).toBe(true);
  });

  it("다른 제공자의 키를 넣거나 지워도 받던 응답을 끊지 않는다", async () => {
    const sent = stubProviders(midTurn);
    const { result } = setup();
    start(result, "anthropic", "Check worker-relay-01.");
    await advance(300);

    setKey(result, "gemini", GEMINI_TEST_KEY);
    setKey(result, "gemini", null);
    await advance(300);

    expect(sent[1].signal?.aborted).toBe(false);
    expect(result.current.isGenerating).toBe(true);
  });

  it("mock으로 받던 응답은 키를 바꿔도 끊지 않는다", async () => {
    stubProviders({});
    const { result } = setup();
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("긴 설명을 부탁해");
    });
    await advance(1_000);

    setKey(result, "anthropic", TEST_KEY);
    setKey(result, "anthropic", null);

    expect(result.current.isGenerating).toBe(true);
  });
});

describe("승인 대기 중에 키를 지우거나 바꿀 때 (fetch 대역)", () => {
  const script = {
    anthropic: ["thinking-tool-restart.sse", "text.sse"],
    gemini: ["function-call-restart.sse", "text.sse"],
  };
  const notices = (result: Session) =>
    (result.current.activeConversation?.messages ?? []).filter((m) => m.keyRequired);

  it.each(["anthropic", "gemini"] as const)(
    "%s: 키를 지우면 카드는 대기로 남고, 결정하면 '키 다시 입력' 안내로 넘어간다",
    async (provider) => {
      const sent = stubProviders(script);
      const { result } = setup();
      start(result, provider, "Restart worker-relay-01.");
      await advance(300);
      expect(pendingCard(result)).toBeDefined();

      setKey(result, provider, null);

      expect(pendingCard(result)?.toolCalls?.[0].status).toBe("pending");
      expect(result.current.approvalBlockedProviders).toEqual([provider]);
      expect(decide(result, "approved")).toBe(false);
      await advance(300);

      // 지운 키로는 요청이 나가지 않는다.
      expect(sent).toHaveLength(1);
      expect(result.current.auditLogs).toEqual([]);
      expect(notices(result)).toHaveLength(1);
      expect(notices(result)[0].keyRequired).toEqual({ provider });
    }
  );

  it("키를 지웠다가 다시 넣고 승인하면 답이 이어진다", async () => {
    const sent = stubProviders(script);
    const { result } = setup();
    start(result, "anthropic", "Restart worker-relay-01.");
    await advance(300);

    setKey(result, "anthropic", null);
    setKey(result, "anthropic", TEST_KEY);
    expect(decide(result, "approved")).toBe(true);
    await advance(300);

    expect(sent).toHaveLength(2);
    expect(assistantBubbles(result).at(-1)?.content).toContain("Hello");
    expect(result.current.auditLogs[0]).toMatchObject({ resolution: "approved" });
  });

  it("키를 바꾸고 승인하면 이어 가는 요청은 새 키로만 나간다", async () => {
    const sent = stubProviders(script);
    const { result } = setup();
    start(result, "anthropic", "Restart worker-relay-01.");
    await advance(300);
    expect(sent[0].credentials).toContain(TEST_KEY);

    setKey(result, "anthropic", NEW_KEY);
    expect(result.current.approvalBlockedProviders).toEqual([]);
    expect(decide(result, "approved")).toBe(true);
    await advance(300);

    expect(sent).toHaveLength(2);
    expect(sent[1].credentials).toContain(NEW_KEY);
    expect(sent[1].credentials).not.toContain(TEST_KEY);
  });

  it("다른 제공자의 키를 지워도 승인 대기 턴은 그대로 이어 갈 수 있다", async () => {
    const sent = stubProviders(script);
    const { result } = setup();
    setKey(result, "gemini", GEMINI_TEST_KEY);
    start(result, "anthropic", "Restart worker-relay-01.");
    await advance(300);

    setKey(result, "gemini", null);
    expect(decide(result, "approved")).toBe(true);
    await advance(300);

    expect(sent).toHaveLength(2);
    expect(sent[1].credentials).toContain(TEST_KEY);
  });
});
