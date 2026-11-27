import { describe, expect, it, vi } from "vitest";
import { createMockAdapter } from "./providers/mock";
import { executeFakeTool, REJECTED_TOOL_RESULT } from "./tools";
import { createToolTurn } from "./toolTurn";
import {
  BASE_REQUEST,
  drain,
  outline,
  restartCall,
  scriptedAdapter,
  statusCall,
  textResponse,
  toolResponse,
} from "./toolTurn.testkit";

describe("도구 루프: 자동 실행", () => {
  it("승인이 필요 없는 도구는 바로 실행하고 결과를 붙여 다시 요청한다", async () => {
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([statusCall()]) : textResponse()
    );
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool });
    const events = await drain(turn);

    expect(outline(events)).toEqual([
      "request 1",
      "auto get_worker_status",
      "request 2",
      "end completed",
    ]);
    expect(turn.requestCount).toBe(2);
    expect(turn.status).toBe("ended");
    expect(requests[1].messages).toEqual([
      ...BASE_REQUEST.messages,
      {
        role: "assistant",
        content: [
          { type: "opaque", provider: "scripted", data: { keep: "as-is" } },
          { type: "text", text: "확인합니다." },
          { type: "tool_call", call: statusCall() },
        ],
      },
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            callId: "call-1",
            content: executeFakeTool(statusCall()).content,
          },
        ],
      },
    ]);
  });

  it("system, tools, 앞선 메시지를 고치지 않고 뒤에만 덧붙인다", async () => {
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index <= 2 ? toolResponse([statusCall(`call-${index}`)]) : textResponse()
    );
    await drain(createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool }));

    expect(requests.length).toBe(3);
    for (const request of requests) {
      expect(request.system).toBe(BASE_REQUEST.system);
      expect(request.tools).toBe(BASE_REQUEST.tools);
    }
    expect(requests[2].messages.slice(0, 3)).toEqual(requests[1].messages);
    expect(requests[2].messages.length).toBe(5);
  });

  it("등록되지 않은 도구는 실행하지 않고 오류 결과로 돌려보낸다", async () => {
    const executeTool = vi.fn(executeFakeTool);
    const unknown = { id: "call-x", name: "drop_database", input: {} };
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([unknown]) : textResponse()
    );
    const events = await drain(createToolTurn({ adapter, request: BASE_REQUEST, executeTool }));

    expect(outline(events)).toContain("auto drop_database (error)");
    expect(executeTool).not.toHaveBeenCalled();
    expect(requests[1].messages[2]).toMatchObject({
      content: [{ type: "tool_result", callId: "call-x", isError: true }],
    });
  });

  it("mock 어댑터와 이으면 조회 결과를 받아 답을 이어 간다", async () => {
    const adapter = createMockAdapter({ sleep: async () => {} });
    const turn = createToolTurn({
      adapter,
      request: { ...BASE_REQUEST, messages: [{ role: "user", content: "워커 상태 조회" }] },
      executeTool: executeFakeTool,
    });
    const events = await drain(turn);
    const secondText = events
      .flatMap((e) =>
        e.type === "provider" && e.index === 2 && e.event.type === "text_delta"
          ? [e.event.text]
          : []
      )
      .join("");

    expect(outline(events)).toEqual([
      "request 1",
      "auto get_worker_status",
      "request 2",
      "end completed",
    ]);
    expect(secondText).toContain("상태 조회 결과입니다");
  });
});

describe("도구 루프: 승인과 거절", () => {
  it("승인이 필요한 호출에서 멈추고, 승인하면 실행 결과로 이어 간다", async () => {
    const executeTool = vi.fn(executeFakeTool);
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([restartCall()]) : textResponse()
    );
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool });

    expect(outline(await drain(turn))).toEqual([
      "request 1",
      "awaiting restart_service",
    ]);
    expect(turn.status).toBe("awaiting_approval");
    expect(turn.pendingCalls).toEqual([restartCall()]);
    expect(requests.length).toBe(1);
    expect(executeTool).not.toHaveBeenCalled();

    // 결정 전에는 다시 돌려도 요청이 나가지 않는다.
    expect(await drain(turn)).toEqual([]);

    const decided = turn.decide("call-r", "approved");
    expect(decided).toMatchObject({ resolution: "approved", result: { isError: false } });
    expect(executeTool).toHaveBeenCalledTimes(1);
    expect(turn.status).toBe("ready");

    expect(outline(await drain(turn))).toEqual(["request 2", "end completed"]);
    expect(requests[1].messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          callId: "call-r",
          content: executeFakeTool(restartCall()).content,
        },
      ],
    });
  });

  it("거절하면 실행하지 않고 오류 결과로 돌려보내 모델이 이어서 답하게 한다", async () => {
    const executeTool = vi.fn(executeFakeTool);
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([restartCall()]) : textResponse("알겠습니다.")
    );
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool });
    await drain(turn);

    expect(turn.decide("call-r", "rejected")).toMatchObject({
      resolution: "rejected",
      result: REJECTED_TOOL_RESULT,
    });
    const events = await drain(turn);

    expect(executeTool).not.toHaveBeenCalled();
    expect(outline(events)).toEqual(["request 2", "end completed"]);
    expect(requests[1].messages[2]).toEqual({
      role: "user",
      content: [
        {
          type: "tool_result",
          callId: "call-r",
          content: REJECTED_TOOL_RESULT.content,
          isError: true,
        },
      ],
    });
  });

  it("한 응답에 조회와 재기동이 섞이면 조회는 바로 실행하고 결과는 한 메시지에 호출 순서대로 담는다", async () => {
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([restartCall(), statusCall()]) : textResponse()
    );
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool });

    expect(outline(await drain(turn))).toEqual([
      "request 1",
      "auto get_worker_status",
      "awaiting restart_service",
    ]);
    turn.decide("call-r", "approved");
    await drain(turn);

    const results = requests[1].messages[2].content;
    expect(Array.isArray(results) && results.map((p) => p.type === "tool_result" && p.callId)).toEqual([
      "call-r",
      "call-1",
    ]);
  });

  it("없는 호출이나 이미 결정한 호출에 대한 결정은 무시한다", async () => {
    const { adapter } = scriptedAdapter(() => toolResponse([restartCall()]));
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool });

    expect(turn.decide("call-r", "approved")).toBeNull();
    await drain(turn);
    expect(turn.decide("nope", "approved")).toBeNull();
    expect(turn.decide("call-r", "approved")).not.toBeNull();
    expect(turn.decide("call-r", "rejected")).toBeNull();
  });
});

describe("도구 루프: 5회 한도", () => {
  it("다섯 번째 요청도 도구를 부르면 그 호출은 실행하지 않고 limit으로 멈춘다", async () => {
    const executeTool = vi.fn(executeFakeTool);
    const { adapter, requests } = scriptedAdapter((_, index) =>
      toolResponse([statusCall(`call-${index}`)])
    );
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool });
    const events = await drain(turn);

    expect(requests.length).toBe(5);
    expect(executeTool).toHaveBeenCalledTimes(4);
    expect(events[events.length - 1]).toEqual({
      type: "end",
      reason: "limit",
      requestCount: 5,
    });
    expect(outline(events).filter((line) => line.startsWith("request")).length).toBe(5);
    // 끝난 턴은 다시 돌지 않는다.
    expect(await drain(turn)).toEqual([]);
  });

  it("승인을 거친 요청도 같은 한도에 센다", async () => {
    const { adapter, requests } = scriptedAdapter((_, index) =>
      toolResponse([restartCall(`call-${index}`)])
    );
    const turn = createToolTurn({
      adapter,
      request: BASE_REQUEST,
      executeTool: executeFakeTool,
      maxRequests: 2,
    });

    await drain(turn);
    turn.decide("call-1", "approved");
    const events = await drain(turn);

    expect(requests.length).toBe(2);
    expect(outline(events)).toEqual(["request 2", "end limit"]);
  });
});
