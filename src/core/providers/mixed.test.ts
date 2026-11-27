import { describe, expect, it } from "vitest";
import { TOOLS } from "../tools";
import type { ChatRequest, ProviderMessage } from "../types";
import { buildMessageParams } from "./anthropic-request";
import { toSteps } from "./gemini-request";

const THINKING = { type: "thinking", thinking: "", signature: "anthropic-signature" };
const THOUGHT = { type: "thought", signature: "gemini-signature" };

/** Anthropic 모델이 도구를 써서 답한 턴 */
const anthropicTurn: ProviderMessage[] = [
  { role: "user", content: "Check worker-relay-01." },
  {
    role: "assistant",
    content: [
      { type: "opaque", provider: "anthropic", data: THINKING },
      { type: "text", text: "Checking." },
      {
        type: "tool_call",
        call: { id: "toolu_01", name: "get_worker_status", input: { serviceId: "worker-relay-01" } },
      },
    ],
  },
  {
    role: "user",
    content: [{ type: "tool_result", callId: "toolu_01", content: '{"state":"degraded"}' }],
  },
  { role: "assistant", content: [{ type: "text", text: "It is degraded." }] },
];

/** Gemini 모델이 도구를 써서 답한 턴. 거절된 호출이 들어 있다. */
const geminiTurn: ProviderMessage[] = [
  { role: "user", content: "Restart it." },
  {
    role: "assistant",
    content: [
      { type: "opaque", provider: "gemini", data: THOUGHT },
      {
        type: "tool_call",
        call: { id: "rs4t9w2k", name: "restart_service", input: { serviceId: "worker-relay-01" } },
      },
    ],
  },
  {
    role: "user",
    content: [
      { type: "tool_result", callId: "rs4t9w2k", content: "declined", isError: true },
    ],
  },
  {
    role: "assistant",
    content: [
      { type: "opaque", provider: "gemini", data: { ...THOUGHT, signature: "gemini-signature-2" } },
      { type: "text", text: "Understood, not restarting." },
    ],
  },
];

const request = (messages: ProviderMessage[]): ChatRequest => ({
  model: "any",
  messages,
  tools: TOOLS,
  maxOutputTokens: 1024,
  signal: new AbortController().signal,
});

const anthropicMessages = (messages: ProviderMessage[]) =>
  buildMessageParams(request(messages)).messages;

describe("제공자를 섞은 대화: Anthropic 기록을 Gemini로", () => {
  const steps = toSteps([...anthropicTurn, { role: "user", content: "Thanks." }]);

  it("Anthropic의 불투명한 값은 건너뛴다", () => {
    expect(JSON.stringify(steps)).not.toContain("anthropic-signature");
    expect(steps.some((s) => s.type === "thinking")).toBe(false);
  });

  it("도구 호출과 결과를 같은 id와 이름으로 짝지어 보낸다", () => {
    expect(steps).toEqual([
      { type: "user_input", content: [{ type: "text", text: "Check worker-relay-01." }] },
      { type: "model_output", content: [{ type: "text", text: "Checking." }] },
      {
        type: "function_call",
        id: "toolu_01",
        name: "get_worker_status",
        arguments: { serviceId: "worker-relay-01" },
      },
      {
        type: "function_result",
        call_id: "toolu_01",
        name: "get_worker_status",
        result: [{ type: "text", text: '{"state":"degraded"}' }],
      },
      { type: "model_output", content: [{ type: "text", text: "It is degraded." }] },
      { type: "user_input", content: [{ type: "text", text: "Thanks." }] },
    ]);
  });
});

describe("제공자를 섞은 대화: Gemini 기록을 Anthropic으로", () => {
  const messages = anthropicMessages([...geminiTurn, { role: "user", content: "Thanks." }]);

  it("Gemini의 불투명한 값은 건너뛴다", () => {
    expect(JSON.stringify(messages)).not.toContain("gemini-signature");
  });

  it("도구 호출과 결과를 같은 id로 짝지어 보내고 거절 표시를 지킨다", () => {
    expect(messages).toEqual([
      { role: "user", content: "Restart it." },
      {
        role: "assistant",
        content: [
          {
            type: "tool_use",
            id: "rs4t9w2k",
            name: "restart_service",
            input: { serviceId: "worker-relay-01" },
          },
        ],
      },
      {
        role: "user",
        content: [
          { type: "tool_result", tool_use_id: "rs4t9w2k", content: "declined", is_error: true },
        ],
      },
      { role: "assistant", content: [{ type: "text", text: "Understood, not restarting." }] },
      { role: "user", content: "Thanks." },
    ]);
  });

  it("불투명한 값만 있던 메시지는 빈 메시지로 보내지 않는다", () => {
    const onlyOpaque = anthropicMessages([
      { role: "user", content: "Hi" },
      { role: "assistant", content: [{ type: "opaque", provider: "gemini", data: THOUGHT }] },
      { role: "user", content: "Again" },
    ]);

    expect(onlyOpaque).toEqual([
      { role: "user", content: "Hi" },
      { role: "user", content: "Again" },
    ]);
  });
});

describe("제공자를 섞은 대화: 두 제공자를 오간 기록", () => {
  const mixed = [...anthropicTurn, ...geminiTurn, { role: "user" as const, content: "Summary?" }];

  it("Gemini에는 Gemini의 생각 스텝만, 지난 턴 것까지 모두 보낸다", () => {
    const thoughts = toSteps(mixed).filter((s) => s.type === "thought");

    expect(thoughts).toEqual([THOUGHT, { ...THOUGHT, signature: "gemini-signature-2" }]);
  });

  it("Anthropic에는 지난 턴의 생각 블록을 보내지 않는다", () => {
    const text = JSON.stringify(anthropicMessages(mixed));

    expect(text).not.toContain("anthropic-signature");
    expect(text).not.toContain("gemini-signature");
  });

  it("두 제공자 모두 도구 호출 두 건의 짝이 유지된다", () => {
    const steps = toSteps(mixed);
    const calls = steps.filter((s) => s.type === "function_call").map((s) => s.id);
    const results = steps.filter((s) => s.type === "function_result").map((s) => s.call_id);
    expect(calls).toEqual(["toolu_01", "rs4t9w2k"]);
    expect(results).toEqual(calls);

    const blocks = anthropicMessages(mixed).flatMap((m) =>
      typeof m.content === "string" ? [] : m.content
    );
    const uses = blocks.flatMap((b) => (b.type === "tool_use" ? [b.id] : []));
    const answered = blocks.flatMap((b) => (b.type === "tool_result" ? [b.tool_use_id] : []));
    expect(uses).toEqual(["toolu_01", "rs4t9w2k"]);
    expect(answered).toEqual(uses);
  });
});

describe("Anthropic: 생각 블록은 현재 턴의 것만 보낸다", () => {
  it("도구 결과를 돌려보내는 중인 턴의 블록은 그대로 보낸다", () => {
    const inTurn = anthropicMessages(anthropicTurn.slice(0, 3));

    expect(inTurn[1].content).toEqual([
      THINKING,
      { type: "text", text: "Checking." },
      {
        type: "tool_use",
        id: "toolu_01",
        name: "get_worker_status",
        input: { serviceId: "worker-relay-01" },
      },
    ]);
  });

  it("다음 사용자 메시지부터는 지난 턴의 블록을 뺀다", () => {
    const nextTurn = anthropicMessages([
      ...anthropicTurn,
      { role: "user", content: "Thanks." },
    ]);

    expect(JSON.stringify(nextTurn)).not.toContain("anthropic-signature");
    expect(nextTurn[1].content).toEqual([
      { type: "text", text: "Checking." },
      {
        type: "tool_use",
        id: "toolu_01",
        name: "get_worker_status",
        input: { serviceId: "worker-relay-01" },
      },
    ]);
  });
});
