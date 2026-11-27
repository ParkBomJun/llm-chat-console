import { describe, expect, it } from "vitest";
import { executeFakeTool, TOOLS } from "../tools";
import { createToolTurn } from "../toolTurn";
import { drain, outline } from "../toolTurn.testkit";
import { createGeminiAdapter } from "./gemini";
import {
  fakeGeminiFetch,
  GEMINI_TEST_KEY,
  geminiFixture,
  sseResponse,
  steppingClock,
} from "./gemini.testkit";

function setup(first: string) {
  const { fetch, requests } = fakeGeminiFetch(() =>
    sseResponse(geminiFixture(requests.length === 1 ? first : "text.sse"))
  );
  const turn = createToolTurn({
    adapter: createGeminiAdapter({ apiKey: GEMINI_TEST_KEY, fetch, now: steppingClock() }),
    request: {
      model: "gemini-4-hydrogen",
      system: "You are a console.",
      messages: [{ role: "user", content: "Check worker-relay-01." }],
      tools: TOOLS,
      maxOutputTokens: 1024,
    },
    executeTool: executeFakeTool,
  });
  return { turn, requests };
}

describe("Gemini 함수 호출 왕복 (고정 응답)", () => {
  it("함수를 실행하고 결과를 돌려보내 답을 받는다", async () => {
    const { turn, requests } = setup("function-call.sse");

    expect(outline(await drain(turn))).toEqual([
      "request 1",
      "auto get_worker_status",
      "request 2",
      "end completed",
    ]);
    expect(requests.length).toBe(2);
  });

  it("둘째 요청에 생각 스텝과 함수 호출을 받은 그대로, 결과를 그 뒤에 보낸다", async () => {
    const { turn, requests } = setup("function-call.sse");
    await drain(turn);

    expect(requests[1].body.input).toEqual([
      { type: "user_input", content: [{ type: "text", text: "Check worker-relay-01." }] },
      { type: "thought", signature: "EpoGCpcGAXLI2nx/..." },
      {
        type: "function_call",
        id: "un6k8t18",
        name: "get_worker_status",
        arguments: { serviceId: "worker-relay-01" },
      },
      {
        type: "function_result",
        call_id: "un6k8t18",
        name: "get_worker_status",
        result: [
          {
            type: "text",
            text: executeFakeTool({
              id: "un6k8t18",
              name: "get_worker_status",
              input: { serviceId: "worker-relay-01" },
            }).content,
          },
        ],
      },
    ]);
  });

  it("두 요청의 system_instruction과 tools가 같다", async () => {
    const { turn, requests } = setup("function-call.sse");
    await drain(turn);

    expect(requests[1].body.system_instruction).toBe(requests[0].body.system_instruction);
    expect(requests[1].body.tools).toEqual(requests[0].body.tools);
  });

  it("거절한 호출은 is_error 결과로 돌려보낸다", async () => {
    const { turn, requests } = setup("function-call-restart.sse");

    expect(outline(await drain(turn))).toEqual([
      "request 1",
      "awaiting restart_service",
    ]);
    turn.decide("rs4t9w2k", "rejected");
    expect(outline(await drain(turn))).toEqual(["request 2", "end completed"]);

    const input = requests[1].body.input as Record<string, unknown>[];
    expect(input[input.length - 1]).toEqual({
      type: "function_result",
      call_id: "rs4t9w2k",
      name: "restart_service",
      result: [
        { type: "text", text: "The user declined this tool call. It was not executed." },
      ],
      is_error: true,
    });
  });
});
