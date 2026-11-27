import { describe, expect, it } from "vitest";
import { executeFakeTool, TOOLS } from "../tools";
import { createToolTurn } from "../toolTurn";
import { drain, outline } from "../toolTurn.testkit";
import { createAnthropicAdapter } from "./anthropic";
import { fakeFetch, fixture, sseResponse, steppingClock, TEST_KEY } from "./anthropic.testkit";

function setup() {
  const { fetch, requests } = fakeFetch(() =>
    sseResponse(
      fixture(requests.length === 1 ? "thinking-tool-use.sse" : "text.sse")
    )
  );
  const adapter = createAnthropicAdapter({
    apiKey: TEST_KEY,
    fetch,
    now: steppingClock(),
  });
  const turn = createToolTurn({
    adapter,
    request: {
      model: "claude-opus-5-5",
      system: "You are a console.",
      messages: [{ role: "user", content: "Check worker-relay-01." }],
      tools: TOOLS,
      maxOutputTokens: 1024,
    },
    executeTool: executeFakeTool,
  });
  return { turn, requests };
}

describe("Anthropic 도구 왕복 (고정 응답)", () => {
  it("도구를 실행하고 결과를 돌려보내 답을 받는다", async () => {
    const { turn, requests } = setup();
    const events = await drain(turn);

    expect(outline(events)).toEqual([
      "request 1",
      "auto get_worker_status",
      "request 2",
      "end completed",
    ]);
    expect(requests.length).toBe(2);
  });

  it("생각 블록과 가려진 생각 블록을 원래 순서대로, 고치지 않고 돌려보낸다", async () => {
    const { turn, requests } = setup();
    await drain(turn);

    const messages = requests[1].body.messages as unknown[];
    expect(messages).toEqual([
      { role: "user", content: "Check worker-relay-01." },
      {
        role: "assistant",
        content: [
          {
            type: "thinking",
            thinking: "",
            signature: "EqQBCgIYAhIM1gbcDa9GJwZA2b3hGgxBdjrkzLoky3dl1pkiMOYds...",
          },
          {
            type: "redacted_thinking",
            data: "EmwKAhgBEgy3va3pzix/LafPsn4aDFIT2Xlxh0L5L8rLVyIw...",
          },
          { type: "text", text: "Checking the worker." },
          {
            type: "tool_use",
            id: "toolu_01StatusExample",
            name: "get_worker_status",
            input: { serviceId: "worker-relay-01" },
          },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            tool_use_id: "toolu_01StatusExample",
            content: executeFakeTool({
              id: "toolu_01StatusExample",
              name: "get_worker_status",
              input: { serviceId: "worker-relay-01" },
            }).content,
          },
        ],
      },
    ]);
  });

  it("두 요청의 system과 tools가 같다", async () => {
    const { turn, requests } = setup();
    await drain(turn);

    expect(requests[1].body.system).toEqual(requests[0].body.system);
    expect(requests[1].body.tools).toEqual(requests[0].body.tools);
    expect(requests[1].body.model).toBe(requests[0].body.model);
  });

  it("거절한 호출은 is_error 결과로 돌려보낸다", async () => {
    const { fetch, requests } = fakeFetch(() =>
      sseResponse(fixture(requests.length === 1 ? "tool-only.sse" : "text.sse"))
    );
    const turn = createToolTurn({
      adapter: createAnthropicAdapter({ apiKey: TEST_KEY, fetch }),
      request: {
        model: "claude-opus-5-5",
        messages: [{ role: "user", content: "Restart worker-relay-01." }],
        tools: TOOLS,
        maxOutputTokens: 1024,
      },
      executeTool: executeFakeTool,
    });

    expect(outline(await drain(turn))).toEqual([
      "request 1",
      "awaiting restart_service",
    ]);
    turn.decide("toolu_01ToolOnlyExample", "rejected");
    expect(outline(await drain(turn))).toEqual(["request 2", "end completed"]);

    const messages = requests[1].body.messages as { content: unknown }[];
    expect(messages[2].content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "toolu_01ToolOnlyExample",
        content: "The user declined this tool call. It was not executed.",
        is_error: true,
      },
    ]);
  });
});
