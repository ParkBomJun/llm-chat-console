// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ANTHROPIC_MODELS, MOCK_MODELS } from "@/core";
import {
  fixture,
  sseResponse,
  TEST_KEY,
} from "@/core/providers/anthropic.testkit";
import type { ChatMessage } from "@/types/console";
import { useChatSession } from "./useChatSession";

const CLAUDE = ANTHROPIC_MODELS[0].id;

function setup() {
  return renderHook(() => useChatSession());
}

type Session = ReturnType<typeof setup>["result"];

function allMessages(result: Session): ChatMessage[] {
  return result.current.conversations.flatMap((c) => c.messages);
}

function pendingBubbles(result: Session): ChatMessage[] {
  return allMessages(result).filter(
    (m) => m.isWaitingFirstToken || m.isStreaming
  );
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("스트리밍 도중 대화 전환", () => {
  it("첫 글자를 기다리던 말풍선이 로딩 중으로 남지 않는다", async () => {
    const { result } = setup();

    act(() => {
      result.current.send("정책을 설명해 주세요.", "code_reply");
    });
    expect(pendingBubbles(result).length).toBe(1);
    expect(result.current.isGenerating).toBe(true);

    act(() => result.current.selectConversation("conv-02"));

    expect(result.current.activeConversationId).toBe("conv-02");
    expect(result.current.isGenerating).toBe(false);
    expect(pendingBubbles(result)).toEqual([]);
    const interrupted = allMessages(result).filter((m) => m.interruptedBy);
    expect(interrupted.length).toBe(1);
    // 본문에는 안내 문구를 붙이지 않는다. 사유는 필드에만 있다.
    expect(interrupted[0]).toMatchObject({ content: "", interruptedBy: "user" });
  });

  it("글자가 나오던 말풍선은 받은 데까지 남기고 중단으로 마무리한다", async () => {
    const { result } = setup();

    act(() => {
      result.current.send("정책을 설명해 주세요.", "code_reply");
    });
    // 첫 글자까지 520ms, 이후 14ms마다 한 글자
    await advance(800);
    const [streaming] = pendingBubbles(result);
    expect(streaming.isStreaming).toBe(true);
    expect(streaming.content.startsWith("[model-c]")).toBe(true);

    act(() => result.current.selectConversation("conv-02"));
    const stopped = allMessages(result).find((m) => m.id === streaming.id);
    const contentAtSwitch = stopped?.content ?? "";

    expect(pendingBubbles(result)).toEqual([]);
    expect(stopped?.interruptedBy).toBe("user");
    expect(contentAtSwitch).toBe(streaming.content);
    expect(contentAtSwitch).not.toMatch(/중단|\*\(/);

    // 중단 행은 끊는 순간에 남는다. 끊긴 스트림이 뒤늦게 말풍선을 고치거나
    // 측정 행을 더 남기지 않는다.
    const telemetryCount = result.current.telemetry.length;
    await advance(20_000);
    expect(allMessages(result).find((m) => m.id === streaming.id)?.content).toBe(
      contentAtSwitch
    );
    expect(result.current.telemetry.length).toBe(telemetryCount);
  });

  it("새 대화를 만들어도 진행 중이던 말풍선이 남지 않는다", async () => {
    const { result } = setup();

    act(() => {
      result.current.send("정책을 설명해 주세요.", "code_reply");
    });
    act(() => result.current.createConversation());

    expect(result.current.isGenerating).toBe(false);
    expect(pendingBubbles(result)).toEqual([]);
  });

  it("전환한 뒤 바로 새 메시지를 보낼 수 있다", async () => {
    const { result } = setup();

    act(() => {
      result.current.send("정책을 설명해 주세요.", "code_reply");
    });
    act(() => result.current.selectConversation("conv-02"));
    let sent = false;
    act(() => {
      sent = result.current.send("다시 보냅니다.", "code_reply");
    });

    expect(sent).toBe(true);
    expect(pendingBubbles(result).length).toBe(1);
  });
});

describe("제공자 키", () => {
  it("키가 없으면 mock 모델만 고를 수 있다", () => {
    const { result } = setup();

    expect(result.current.availableModels.map((m) => m.id)).toEqual(
      MOCK_MODELS.map((m) => m.id)
    );
    act(() => result.current.changeModel(CLAUDE));
    expect(result.current.selectedModelId).toBe("model-c");
  });

  it("키를 넣으면 Anthropic 모델을 고를 수 있고, 지우면 mock으로 돌아간다", () => {
    const { result } = setup();

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    expect(result.current.providersWithKey).toEqual(["anthropic"]);
    expect(result.current.availableModels.map((m) => m.id)).toContain(CLAUDE);

    act(() => result.current.changeModel(CLAUDE));
    expect(result.current.selectedModelId).toBe(CLAUDE);

    act(() => result.current.setProviderKey("anthropic", null));
    expect(result.current.providersWithKey).toEqual([]);
    expect(result.current.selectedModelId).toBe(MOCK_MODELS[0].id);
  });

  it("키를 저장소에 쓰지 않고 훅이 돌려주는 값에도 넣지 않는다", () => {
    const { result } = setup();

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));

    const stored = [window.localStorage, window.sessionStorage].map((s) =>
      JSON.stringify(Object.entries(s))
    );
    expect(stored.join("")).not.toContain(TEST_KEY);
    expect(document.cookie).not.toContain(TEST_KEY);
    expect(JSON.stringify(result.current)).not.toContain(TEST_KEY);
  });
});

describe("Anthropic 모델로 보내기 (fetch 대역)", () => {
  it("응답을 말풍선에 채우고 USD 비용과 캐시 토큰을 측정 행에 남긴다", async () => {
    const fetchSpy = vi.fn(async () => sseResponse(fixture("cache-write.sse")));
    vi.stubGlobal("fetch", fetchSpy);
    const { result } = setup();

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.setSystem("You are a console."));
    act(() => result.current.changeModel(CLAUDE));
    act(() => {
      result.current.send("Hello");
    });
    await advance(50);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.current.isGenerating).toBe(false);
    const messages = result.current.activeConversation?.messages ?? [];
    expect(messages[messages.length - 1]).toMatchObject({
      role: "assistant",
      modelId: CLAUDE,
      content: "Cached.",
      isStreaming: false,
    });
    const rows = result.current.telemetry;
    expect(rows[rows.length - 1]).toMatchObject({
      modelId: CLAUDE,
      inputTokens: 5128,
      outputTokens: 4,
      cacheReadTokens: 0,
      cacheWriteTokens: 5120,
      cacheReused: false,
      currency: "USD",
      // 8 × $4/M + 5,120 × $5/M + 4 × $20/M
      costCu: 0.025712,
      outcome: "ok",
    });
  });

  it("인증 오류를 오류 말풍선과 오류 측정 행으로 남긴다", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(fixture("error-401.json"), {
            status: 401,
            headers: { "content-type": "application/json" },
          })
      )
    );
    const { result } = setup();

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.changeModel(CLAUDE));
    act(() => {
      result.current.send("Hello");
    });
    await advance(50);

    const messages = result.current.activeConversation?.messages ?? [];
    expect(messages[messages.length - 1].fakeError).toMatchObject({
      code: "authentication_error",
      title: "API 키 인증에 실패했습니다",
      retryPrompt: "Hello",
    });
    const rows = result.current.telemetry;
    expect(rows[rows.length - 1].outcome).toBe("error");
    expect(JSON.stringify(result.current.conversations)).not.toContain(TEST_KEY);
  });
});
