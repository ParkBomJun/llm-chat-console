import { expect } from "vitest";
import { TOOLS } from "../tools";
import type { ChatRequest, ProviderEvent } from "../types";
import { createMockAdapter, type MockAdapterOptions } from "./mock";

export type EventOf<T extends ProviderEvent["type"]> = Extract<
  ProviderEvent,
  { type: T }
>;

export function makeRequest(
  prompt: string,
  overrides: Partial<ChatRequest> = {}
): ChatRequest {
  return {
    model: "model-c",
    messages: [{ role: "user", content: prompt }],
    tools: TOOLS,
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    ...overrides,
  };
}

/** 대기를 건너뛰고 요청된 대기 시간만 기록한다. */
export function instantSleep() {
  const delays: number[] = [];
  const sleep = async (ms: number) => {
    delays.push(ms);
  };
  return { delays, sleep };
}

export async function collect(
  request: ChatRequest,
  options: MockAdapterOptions = {}
): Promise<{ events: ProviderEvent[]; delays: number[] }> {
  const { delays, sleep } = instantSleep();
  const events: ProviderEvent[] = [];
  const adapter = createMockAdapter({ sleep, ...options });
  for await (const event of adapter.stream(request)) {
    events.push(event);
  }
  return { events, delays };
}

export function only<T extends ProviderEvent["type"]>(
  events: ProviderEvent[],
  type: T
): EventOf<T>[] {
  return events.filter((e): e is EventOf<T> => e.type === type);
}

/** types.ts에 적힌 순서 규칙을 그대로 검사한다. */
export function expectContractOrder(events: ProviderEvent[]) {
  const types = events.map((e) => e.type);
  const terminalCount = types.filter((t) => t === "done" || t === "error").length;
  expect(terminalCount).toBe(1);
  expect(["done", "error"]).toContain(types[types.length - 1]);
  expect(types.filter((t) => t === "first_token").length).toBeLessThanOrEqual(1);
  expect(types.filter((t) => t === "usage").length).toBeLessThanOrEqual(1);

  // first_token은 첫 응답 조각 바로 앞에 한 번만 온다.
  const firstTokenAt = types.indexOf("first_token");
  const firstPieceAt = types.findIndex(
    (t) => t === "text_delta" || t === "tool_call"
  );
  if (firstPieceAt >= 0) expect(firstTokenAt).toBe(firstPieceAt - 1);
  else expect(firstTokenAt).toBe(-1);
  const usageAt = types.indexOf("usage");
  if (usageAt >= 0) expect(usageAt).toBe(types.length - 2);
}
