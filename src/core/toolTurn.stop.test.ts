import { describe, expect, it } from "vitest";
import { executeFakeTool } from "./tools";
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

describe("도구 루프: 중단과 오류", () => {
  it("두 번째 요청 도중 중단하면 aborted로 끝나고 더 요청하지 않는다", async () => {
    const controller = new AbortController();
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([statusCall()]) : toolResponse([statusCall("call-2")])
    );
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool });
    const events = await drain(turn, controller.signal, (event) => {
      if (event.type === "provider" && event.index === 2 && event.event.type === "text_delta") {
        controller.abort();
      }
    });

    expect(requests.length).toBe(2);
    expect(events[events.length - 1]).toEqual({
      type: "end",
      reason: "aborted",
      requestCount: 2,
    });
    expect(outline(events)).not.toContain("request 3");
  });

  it("도구 결과를 받은 직후 중단하면 다음 요청을 보내지 않는다", async () => {
    const controller = new AbortController();
    const { adapter, requests } = scriptedAdapter(() => toolResponse([statusCall()]));
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool });
    const events = await drain(turn, controller.signal, (event) => {
      if (event.type === "tool_result") controller.abort();
    });

    expect(requests.length).toBe(1);
    expect(outline(events)).toEqual(["request 1", "auto get_worker_status", "end aborted"]);
  });

  it("제공자 오류가 나면 error로 끝난다", async () => {
    const { adapter } = scriptedAdapter(() => [
      {
        type: "error",
        error: { code: "overloaded", message: "과부하", retryable: true },
        elapsedMs: 10,
      },
    ]);
    const turn = createToolTurn({ adapter, request: BASE_REQUEST, executeTool: executeFakeTool });

    expect(outline(await drain(turn))).toEqual(["request 1", "end error"]);
  });

  it("도구 실행이 예외를 던지면 오류 결과로 바꿔 이어 간다", async () => {
    const { adapter, requests } = scriptedAdapter((_, index) =>
      index === 1 ? toolResponse([statusCall()]) : textResponse()
    );
    const turn = createToolTurn({
      adapter,
      request: BASE_REQUEST,
      executeTool: () => {
        throw new Error("boom");
      },
    });
    const events = await drain(turn);

    expect(outline(events)).toContain("auto get_worker_status (error)");
    expect(requests.length).toBe(2);
  });
});

describe("도구 루프: 받은 응답에서 이어 가기", () => {
  it("승인 대기 상태로 시작해 결정 뒤 다음 요청부터 보낸다", async () => {
    const { adapter, requests } = scriptedAdapter(() => textResponse());
    const assistant = {
      role: "assistant" as const,
      content: [
        { type: "text" as const, text: "재기동을 요청합니다." },
        { type: "tool_call" as const, call: restartCall() },
      ],
    };
    const turn = createToolTurn({
      adapter,
      request: BASE_REQUEST,
      executeTool: executeFakeTool,
      resume: { assistant, requestCount: 1 },
    });

    expect(turn.status).toBe("awaiting_approval");
    expect(turn.pendingCalls).toEqual([restartCall()]);
    turn.decide("call-r", "approved");

    expect(outline(await drain(turn))).toEqual(["request 2", "end completed"]);
    expect(requests[0].messages.slice(-2)).toEqual([
      assistant,
      {
        role: "user",
        content: [
          {
            type: "tool_result",
            callId: "call-r",
            content: executeFakeTool(restartCall()).content,
          },
        ],
      },
    ]);
  });
});
