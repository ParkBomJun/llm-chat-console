// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS } from "@/core";
import { TEST_KEY } from "@/core/providers/anthropic.testkit";
import { GEMINI_TEST_KEY } from "@/core/providers/gemini.testkit";
import { INITIAL_CONVERSATIONS } from "@/mock";
import { createMemoryStore } from "@/storage";
import {
  dump,
  openSession,
  reload,
  settleSaves,
  stubProviders,
} from "./useChatSession.storage.testkit";
import { advance, CLAUDE, decide, sendOnFreshConversation } from "./useChatSession.testkit";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("저장 후 불러오기", () => {
  it("처음 방문하면 예시 대화로 시작하고, 바꾸기 전에는 아무것도 쓰지 않는다", async () => {
    const store = createMemoryStore();
    const { result } = await openSession(store);
    await settleSaves();

    expect(result.current.conversations).toEqual(INITIAL_CONVERSATIONS);
    expect(result.current.storage).toMatchObject({
      status: "ready",
      restoreOutcome: "none",
      persistenceEnabled: true,
    });
    expect(store.entries.size).toBe(0);
  });

  it("대화, 도구 호출과 결과, 시스템 프롬프트, 모델, 측정, 감사 로그가 돌아온다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.setSystem("You are terse."));
    await sendOnFreshConversation(first.result, "워커 재기동 요청");
    decide(first.result, "approved");
    await advance(30_000);
    act(() => first.result.current.changeModel("model-b"));
    await settleSaves();
    const before = first.result.current;

    const { result } = await reload(first, store);

    expect(result.current.storage.restoreOutcome).toBe("restored");
    expect(result.current.conversations).toEqual(before.conversations);
    expect(result.current.activeConversationId).toBe(before.activeConversationId);
    expect(result.current.selectedModelId).toBe("model-b");
    expect(result.current.system).toBe("You are terse.");
    expect(result.current.telemetry).toEqual(before.telemetry);
    expect(result.current.auditLogs).toEqual(before.auditLogs);
    const calls = result.current.activeConversation?.messages.flatMap((m) => m.toolCalls ?? []);
    expect(calls?.[0]).toMatchObject({ status: "approved", result: { isError: false } });
  });

  it("불러온 뒤에 만든 메시지의 id가 저장된 것과 겹치지 않는다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    await sendOnFreshConversation(first.result, "첫 질문");
    await settleSaves();

    const { result } = await reload(first, store);
    act(() => {
      result.current.send("둘째 질문");
    });
    await advance(30_000);

    const ids = result.current.conversations.flatMap((c) => c.messages.map((m) => m.id));
    expect(new Set(ids).size).toBe(ids.length);
    const telemetryIds = result.current.telemetry.map((t) => t.id);
    expect(new Set(telemetryIds).size).toBe(telemetryIds.length);
  });
});

describe("읽을 수 없는 저장 내용", () => {
  it.each([
    ["버전이 다르면", "version_mismatch", { meta: { version: 99, anything: true } }],
    ["내용이 깨졌으면", "corrupt", { meta: { version: 1 }, "conversation:x": "{broken" }],
  ] as const)("%s 죽지 않고 빈 상태로 시작한다", async (_label, outcome, initial) => {
    const store = createMemoryStore(initial);
    const { result } = await openSession(store);

    expect(result.current.storage).toMatchObject({ status: "ready", restoreOutcome: outcome });
    expect(result.current.conversations).toEqual([]);
    expect(result.current.telemetry).toEqual([]);
    expect(result.current.auditLogs).toEqual([]);

    // 그대로 쓸 수 있고, 새 내용이 읽지 못한 내용을 대신한다.
    act(() => {
      result.current.send("안녕");
    });
    await advance(30_000);
    await settleSaves();
    expect(result.current.conversations).toHaveLength(1);
    const next = await openSession(store);
    expect(next.result.current.storage.restoreOutcome).toBe("restored");
    expect(next.result.current.conversations).toHaveLength(1);
  });

  it("저장소를 쓸 수 없으면 메모리로만 동작한다", async () => {
    const store = createMemoryStore();
    vi.spyOn(store, "readAll").mockRejectedValue(new Error("blocked"));
    const { result } = await openSession(store);

    expect(result.current.storage).toMatchObject({
      status: "unavailable",
      persistenceEnabled: false,
    });
    expect(result.current.conversations).toEqual(INITIAL_CONVERSATIONS);
    await sendOnFreshConversation(result, "안녕");
    await settleSaves();
    expect(store.entries.size).toBe(0);
  });
});

describe("API 키는 저장하지 않는다", () => {
  it("두 제공자의 키로 정상 응답, 도구 왕복, 인증 오류를 거쳐도 저장소에 키가 없다", async () => {
    stubProviders({
      anthropic: ["thinking-tool-use.sse", "text.sse", "error-401.json"],
      gemini: ["function-call.sse", "text.sse", "error-401.json"],
    });
    const store = createMemoryStore();
    const { result } = await openSession(store);
    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.setProviderKey("gemini", GEMINI_TEST_KEY));
    act(() => result.current.createConversation());
    for (const modelId of [CLAUDE, GEMINI_MODELS[1].id]) {
      act(() => result.current.changeModel(modelId));
      for (const prompt of ["Check worker-relay-01.", "Again."]) {
        act(() => {
          result.current.send(prompt);
        });
        await advance(300);
      }
    }
    act(() => result.current.setSystem("System prompt."));
    await settleSaves();

    const stored = dump(store);
    expect(result.current.telemetry.some((t) => t.outcome === "error")).toBe(true);
    expect(stored).toContain("Check worker-relay-01.");
    expect(stored).not.toContain(TEST_KEY);
    expect(stored).not.toContain(GEMINI_TEST_KEY);
    expect(result.current.exportTelemetryCsv("all")).not.toContain(TEST_KEY);
  });

  it("새로 고치면 키는 사라지고, 키가 필요한 모델은 다시 넣기 전까지 고를 수 없다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => first.result.current.createConversation());
    act(() => first.result.current.changeModel(CLAUDE));
    await settleSaves();

    const { result } = await reload(first, store);

    expect(result.current.providersWithKey).toEqual([]);
    expect(result.current.selectedModelId).not.toBe(CLAUDE);
    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    expect(result.current.selectedModelId).toBe(CLAUDE);
  });
});

describe("저장 끄기", () => {
  it("끄면 저장된 내용을 지우고 더 쓰지 않으며, 화면의 내용은 그대로다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    await sendOnFreshConversation(first.result, "저장되는 질문");
    await settleSaves();
    expect(dump(store)).toContain("저장되는 질문");

    act(() => first.result.current.storage.setPersistenceEnabled(false));
    await sendOnFreshConversation(first.result, "저장되지 않는 질문");
    await settleSaves();

    expect([...store.entries.keys()]).toEqual(["settings"]);
    expect(first.result.current.storage.persistenceEnabled).toBe(false);
    expect(first.result.current.conversations.length).toBeGreaterThan(3);

    // 새로 고치면 저장된 것이 없으므로 예시 대화로 시작하고, 끈 설정은 남는다.
    const { result } = await reload(first, store);
    expect(result.current.conversations).toEqual(INITIAL_CONVERSATIONS);
    expect(result.current.storage.persistenceEnabled).toBe(false);
  });

  it("다시 켜면 지금 상태를 바로 저장한다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.storage.setPersistenceEnabled(false));
    await sendOnFreshConversation(first.result, "꺼 둔 동안의 질문");
    await settleSaves();

    act(() => first.result.current.storage.setPersistenceEnabled(true));
    await settleSaves();

    expect(dump(store)).toContain("꺼 둔 동안의 질문");
    const { result } = await reload(first, store);
    expect(result.current.conversations).toEqual(first.result.current.conversations);
  });
});

describe("전체 삭제와 기존 비우기 동작", () => {
  it("전체 삭제는 저장소와 화면을 모두 비우고, 빈 상태를 다시 쓰지 않는다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.setSystem("System prompt."));
    await sendOnFreshConversation(first.result, "지워질 질문");
    await settleSaves();

    act(() => first.result.current.storage.eraseAll());
    await settleSaves();

    expect(store.entries.size).toBe(0);
    expect(first.result.current.conversations).toEqual([]);
    expect(first.result.current.telemetry).toEqual([]);
    expect(first.result.current.auditLogs).toEqual([]);
    expect(first.result.current.system).toBe("");
    expect(first.result.current.storage.persistenceEnabled).toBe(true);

    // 저장된 것이 없으므로 새로 고치면 처음 방문한 것과 같다.
    const { result } = await reload(first, store);
    expect(result.current.conversations).toEqual(INITIAL_CONVERSATIONS);
  });

  it("전체 삭제 뒤에 새로 만든 내용은 다시 저장된다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.storage.eraseAll());
    await sendOnFreshConversation(first.result, "삭제 뒤의 질문");
    await settleSaves();

    const { result } = await reload(first, store);

    expect(result.current.conversations).toHaveLength(1);
    expect(dump(store)).toContain("삭제 뒤의 질문");
  });

  it("모두 비우기는 빈 상태를 저장해, 새로 고쳐도 비어 있다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.clearAll());
    await settleSaves();

    const { result } = await reload(first, store);

    expect(result.current.conversations).toEqual([]);
    expect(result.current.telemetry).toEqual([]);
    expect(result.current.storage.restoreOutcome).toBe("restored");
  });

  it("기본 가짜 데이터 초기화는 예시 대화를 저장해, 새로 고쳐도 예시 대화다", async () => {
    const store = createMemoryStore();
    const first = await openSession(store);
    act(() => first.result.current.clearAll());
    act(() => first.result.current.restoreDefaults());
    await settleSaves();

    const { result } = await reload(first, store);

    expect(result.current.conversations).toEqual(INITIAL_CONVERSATIONS);
    expect(result.current.storage.restoreOutcome).toBe("restored");
  });
});
