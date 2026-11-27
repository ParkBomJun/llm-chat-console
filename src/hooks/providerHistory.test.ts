import { describe, expect, it } from "vitest";
import type { ChatMessage } from "@/types/console";
import { toProviderHistory } from "./providerHistory";

const user = (content: string): ChatMessage => ({
  id: `u-${content}`,
  role: "user",
  content,
  timestamp: "00:00:00",
});

const assistant = (content: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `a-${content}`,
  role: "assistant",
  content,
  timestamp: "00:00:00",
  ...extra,
});

describe("toProviderHistory", () => {
  it("글자만 있는 대화를 그대로 옮긴다", () => {
    expect(toProviderHistory([user("안녕"), assistant("반갑습니다")])).toEqual([
      { role: "user", content: "안녕" },
      { role: "assistant", content: "반갑습니다" },
    ]);
  });

  it("결과가 모두 있는 도구 호출은 호출과 결과를 짝지어 넣는다", () => {
    const history = toProviderHistory([
      user("상태 조회"),
      assistant("조회합니다.", {
        toolCalls: [
          {
            callId: "c1",
            toolName: "get_worker_status",
            input: { serviceId: "w1" },
            requiresApproval: false,
            status: "auto",
            result: { content: "{}", isError: false },
          },
          {
            callId: "c2",
            toolName: "restart_service",
            input: { serviceId: "w1" },
            requiresApproval: true,
            status: "rejected",
            result: { content: "declined", isError: true },
          },
        ],
      }),
    ]);

    expect(history).toEqual([
      { role: "user", content: "상태 조회" },
      {
        role: "assistant",
        content: [
          { type: "text", text: "조회합니다." },
          { type: "tool_call", call: { id: "c1", name: "get_worker_status", input: { serviceId: "w1" } } },
          { type: "tool_call", call: { id: "c2", name: "restart_service", input: { serviceId: "w1" } } },
        ],
      },
      {
        role: "user",
        content: [
          { type: "tool_result", callId: "c1", content: "{}" },
          { type: "tool_result", callId: "c2", content: "declined", isError: true },
        ],
      },
    ]);
  });

  it("결과가 빠진 호출이 있으면 그 응답은 글자만 넣는다", () => {
    const history = toProviderHistory([
      user("재기동"),
      assistant("재기동을 요청합니다.", {
        toolCalls: [
          {
            callId: "c1",
            toolName: "restart_service",
            input: {},
            requiresApproval: true,
            status: "pending",
          },
        ],
      }),
    ]);

    expect(history).toEqual([
      { role: "user", content: "재기동" },
      { role: "assistant", content: "재기동을 요청합니다." },
    ]);
  });

  it("감사 안내, 화면 전용 안내, 빈 말풍선은 넣지 않는다", () => {
    const history = toProviderHistory([
      user("질문"),
      { id: "n1", role: "audit_notice", content: "[도구 실행 완료]", timestamp: "00:00:00" },
      assistant("*(한도 안내)*", { localOnly: true }),
      assistant(""),
    ]);

    expect(history).toEqual([{ role: "user", content: "질문" }]);
  });
});
