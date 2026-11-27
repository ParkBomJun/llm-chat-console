// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEMINI_MODELS } from "@/core";
import { fixture, sseResponse, TEST_KEY } from "@/core/providers/anthropic.testkit";
import { GEMINI_TEST_KEY, geminiFixture } from "@/core/providers/gemini.testkit";
import { advance, CLAUDE, setup, type Session } from "./useChatSession.testkit";

const GEMINI = GEMINI_MODELS[1].id;

type Body = Record<string, unknown>;

/**
 * 두 제공자의 fetch 대역. 주소로 제공자를 가려 각자의 고정 응답을 순서대로
 * 돌려주고, 요청 본문을 제공자별로 기록한다.
 */
function stubProviders(script: { anthropic: string[]; gemini: string[] }) {
  const bodies: { anthropic: Body[]; gemini: Body[] } = { anthropic: [], gemini: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = request ? request.url : String(input);
      const text = request ? await request.clone().text() : String(init?.body);
      if (url.includes("api.anthropic.com")) {
        bodies.anthropic.push(JSON.parse(text) as Body);
        return sseResponse(fixture(script.anthropic[bodies.anthropic.length - 1]));
      }
      bodies.gemini.push(JSON.parse(text) as Body);
      return sseResponse(geminiFixture(script.gemini[bodies.gemini.length - 1]));
    })
  );
  return bodies;
}

async function sendWith(result: Session, modelId: string, prompt: string) {
  act(() => result.current.changeModel(modelId));
  act(() => {
    result.current.send(prompt);
  });
  await advance(300);
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Gemini 키", () => {
  it("키를 넣으면 Gemini 모델을 고를 수 있고 Anthropic 모델은 여전히 못 고른다", () => {
    const { result } = setup();

    act(() => result.current.setProviderKey("gemini", GEMINI_TEST_KEY));
    const ids = result.current.availableModels.map((m) => m.id);

    expect(ids).toContain(GEMINI);
    expect(ids).not.toContain(CLAUDE);
    expect(JSON.stringify(result.current)).not.toContain(GEMINI_TEST_KEY);
  });
});

describe("한 대화에서 제공자를 바꿔 가며 보내기 (fetch 대역)", () => {
  async function runMixedConversation() {
    const bodies = stubProviders({
      anthropic: ["thinking-tool-use.sse", "text.sse", "text.sse"],
      gemini: ["function-call.sse", "text.sse"],
    });
    const { result } = setup();
    act(() => result.current.setProviderKey("anthropic", TEST_KEY));
    act(() => result.current.setProviderKey("gemini", GEMINI_TEST_KEY));
    act(() => result.current.createConversation());

    await sendWith(result, CLAUDE, "Check worker-relay-01.");
    await sendWith(result, GEMINI, "Check it again.");
    await sendWith(result, CLAUDE, "Summarize.");
    return { bodies, result };
  }

  it("제공자마다 자기 요청만 받는다", async () => {
    const { bodies, result } = await runMixedConversation();

    expect(bodies.anthropic.length).toBe(3);
    expect(bodies.gemini.length).toBe(2);
    expect(result.current.isGenerating).toBe(false);
    expect(result.current.telemetry.slice(-5).map((row) => row.modelId)).toEqual([
      CLAUDE,
      CLAUDE,
      GEMINI,
      GEMINI,
      CLAUDE,
    ]);
  });

  it("Gemini로 보낼 때 Anthropic의 생각 블록은 빼고 도구 호출과 결과는 짝지어 보낸다", async () => {
    const { bodies } = await runMixedConversation();
    const input = bodies.gemini[0].input as Record<string, unknown>[];

    expect(JSON.stringify(input)).not.toContain("EqQBCgIYAhIM1gbcDa9GJwZA2b3hGgxBdjrkzLoky3dl1pkiMOYds");
    expect(input.map((s) => s.type)).toEqual([
      "user_input",
      "model_output",
      "function_call",
      "function_result",
      "model_output",
      "user_input",
    ]);
    expect(input[2]).toMatchObject({ id: "toolu_01StatusExample", name: "get_worker_status" });
    expect(input[3]).toMatchObject({
      call_id: "toolu_01StatusExample",
      name: "get_worker_status",
    });
  });

  it("Gemini의 도구 결과 요청에는 자기 생각 스텝을 받은 그대로 보낸다", async () => {
    const { bodies } = await runMixedConversation();
    const input = bodies.gemini[1].input as Record<string, unknown>[];

    expect(input.slice(-3)).toMatchObject([
      { type: "thought", signature: "EpoGCpcGAXLI2nx/..." },
      { type: "function_call", id: "un6k8t18" },
      { type: "function_result", call_id: "un6k8t18" },
    ]);
  });

  it("다시 Anthropic으로 보낼 때 Gemini의 생각 스텝과 지난 턴의 생각 블록은 빼고 짝은 유지한다", async () => {
    const { bodies } = await runMixedConversation();
    const messages = bodies.anthropic[2].messages as { role: string; content: unknown }[];
    const text = JSON.stringify(messages);
    const blocks = messages.flatMap((m) =>
      Array.isArray(m.content) ? (m.content as Record<string, unknown>[]) : []
    );

    expect(text).not.toContain("EpoGCpcGAXLI2nx");
    expect(text).not.toContain('"thought"');
    expect(text).not.toContain('"thinking"');
    expect(blocks.flatMap((b) => (b.type === "tool_use" ? [b.id] : []))).toEqual([
      "toolu_01StatusExample",
      "un6k8t18",
    ]);
    expect(blocks.flatMap((b) => (b.type === "tool_result" ? [b.tool_use_id] : []))).toEqual([
      "toolu_01StatusExample",
      "un6k8t18",
    ]);
    expect(messages[messages.length - 1]).toEqual({ role: "user", content: "Summarize." });
  });

  it("Gemini 응답의 사용량과 USD 비용을 측정 행에 남긴다", async () => {
    const { result } = await runMixedConversation();
    const row = result.current.telemetry.filter((r) => r.modelId === GEMINI)[0];

    // function-call.sse: 입력 412, 출력 18 + 생각 64
    expect(row).toMatchObject({
      inputTokens: 412,
      outputTokens: 82,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      currency: "USD",
      // 412 × $1.50/M + 82 × $7.50/M
      costCu: 0.001233,
      outcome: "ok",
    });
  });
});

describe("가짜 기록 안내", () => {
  it("mock 응답이 든 대화에서 실제 모델을 고르면 알린다", () => {
    const { result } = setup();
    expect(result.current.sendsFakeHistory).toBe(false);

    act(() => result.current.setProviderKey("gemini", GEMINI_TEST_KEY));
    act(() => result.current.changeModel(GEMINI));
    expect(result.current.sendsFakeHistory).toBe(true);

    act(() => result.current.createConversation());
    expect(result.current.sendsFakeHistory).toBe(false);
  });
});
