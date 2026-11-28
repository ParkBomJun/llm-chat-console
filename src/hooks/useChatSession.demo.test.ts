// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS, MOCK_MODELS } from "@/core";
import { TEST_KEY } from "@/core/providers/anthropic.testkit";
import { GEMINI_TEST_KEY } from "@/core/providers/gemini.testkit";
import * as realProviders from "@/core/real";
import { createMemoryStore } from "@/storage";
import { dump, openSession, settleSaves } from "./useChatSession.storage.testkit";
import {
  advance,
  assistantBubbles,
  CLAUDE,
  setup,
} from "./useChatSession.testkit";

const GEMINI = GEMINI_MODELS[1].id;

let fetchSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  fetchSpy = vi.fn(async () => new Response("unexpected", { status: 500 }));
  vi.stubGlobal("fetch", fetchSpy);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("데모 모드", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "1");
  });

  it("훅이 데모 여부를 알려 준다", () => {
    expect(setup().result.current.isDemo).toBe(true);
  });

  it("키를 넣으려 해도 받지 않아, 실제 모델이 목록에 나오지 않는다", () => {
    const { result } = setup();

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.setProviderKey("gemini", GEMINI_TEST_KEY));

    expect(result.current.providersWithKey).toEqual([]);
    expect(result.current.availableModels.map((m) => m.provider)).toEqual(
      MOCK_MODELS.map(() => "mock")
    );
  });

  it("키를 넣고 실제 모델을 고르려 해도 어댑터가 만들어지지 않고 fetch가 호출되지 않는다", async () => {
    const createReal = vi.spyOn(realProviders, "realAdapterFactory");
    const { result } = setup();
    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.setProviderKey("gemini", GEMINI_TEST_KEY));
    act(() => result.current.createConversation());
    act(() => result.current.changeModel(CLAUDE));
    act(() => result.current.changeModel(GEMINI));

    let sent = false;
    act(() => {
      sent = result.current.send("안녕");
    });
    await advance(30_000);

    // 보낸 메시지는 mock이 답한다.
    expect(sent).toBe(true);
    const mockIds = MOCK_MODELS.map((m) => m.id);
    expect(mockIds).toContain(result.current.selectedModelId);
    const [bubble] = assistantBubbles(result);
    expect(mockIds).toContain(bubble.modelId);
    expect(bubble.content.length).toBeGreaterThan(0);
    expect(result.current.telemetry.at(-1)).toMatchObject({ currency: "CU", outcome: "ok" });
    expect(createReal).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("받는 중에 키를 넣으려 해도 응답이 끊기지 않는다", async () => {
    const { result } = setup();
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("긴 설명을 부탁해");
    });
    await advance(1_000);

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    expect(result.current.isGenerating).toBe(true);
    await advance(30_000);

    expect(assistantBubbles(result).at(-1)?.interruptedBy).toBeUndefined();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("넣으려던 키가 화면 상태와 저장소 어디에도 남지 않는다", async () => {
    const store = createMemoryStore();
    const { result } = await openSession(store);
    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("안녕");
    });
    await advance(30_000);
    await settleSaves();

    expect(dump(store)).not.toContain(TEST_KEY);
    expect(JSON.stringify(result.current)).not.toContain(TEST_KEY);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("로컬(데모가 아닌) 모드", () => {
  it("데모가 아니고, 키를 넣으면 실제 모델이 목록에 나온다", () => {
    const { result } = setup();

    act(() => result.current.setProviderKey("anthropic", TEST_KEY));

    expect(result.current.isDemo).toBe(false);
    expect(result.current.providersWithKey).toEqual(["anthropic"]);
    expect(result.current.availableModels.some((m) => m.id === CLAUDE)).toBe(true);
  });

  it.each(["0", "true", ""])("환경 변수 값이 %j이면 데모가 아니다", (value) => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", value);

    expect(setup().result.current.isDemo).toBe(false);
  });
});

describe("저장소 주소", () => {
  it("https 주소를 주면 그대로, 주지 않았거나 다른 모양이면 null이다", () => {
    expect(setup().result.current.repositoryUrl).toBeNull();

    vi.stubEnv("NEXT_PUBLIC_REPOSITORY_URL", "https://example.com/owner/repo");
    expect(setup().result.current.repositoryUrl).toBe("https://example.com/owner/repo");

    vi.stubEnv("NEXT_PUBLIC_REPOSITORY_URL", "javascript:alert(1)");
    expect(setup().result.current.repositoryUrl).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_REPOSITORY_URL", "http://example.com/x");
    expect(setup().result.current.repositoryUrl).toBeNull();
  });
});
