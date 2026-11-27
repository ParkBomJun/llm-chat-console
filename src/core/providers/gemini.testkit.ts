import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOLS } from "../tools";
import type { ChatRequest, ProviderEvent } from "../types";
import { createGeminiAdapter } from "./gemini";

export { sseResponse, steppingClock } from "./anthropic.testkit";
import { steppingClock } from "./anthropic.testkit";

/** 진짜처럼 보이지 않게 지은 가짜 키 */
export const GEMINI_TEST_KEY = "gemini-test-key-not-a-real-credential";

const FIXTURE_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "__fixtures__",
  "gemini"
);

export function geminiFixture(name: string): string {
  return readFileSync(join(FIXTURE_DIR, name), "utf8");
}

export interface GeminiRecordedRequest {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
  signal: AbortSignal | null;
}

type Responder = (request: GeminiRecordedRequest) => Response | Promise<Response>;

/**
 * 네트워크 대신 준비한 응답을 돌려주고 받은 요청을 기록하는 fetch 대역.
 * SDK는 fetch에 Request 객체를 넘긴다. 실제 fetch처럼, 이미 중단된 요청은
 * AbortError로 거절한다.
 */
export function fakeGeminiFetch(responder: Responder) {
  const requests: GeminiRecordedRequest[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const request = input instanceof Request ? input : new Request(input, init);
    if (request.signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    const recorded: GeminiRecordedRequest = {
      url: request.url,
      headers: request.headers,
      body: JSON.parse((await request.clone().text()) || "{}") as Record<string, unknown>,
      signal: request.signal,
    };
    requests.push(recorded);
    return responder(recorded);
  };
  return { fetch, requests };
}

export function geminiErrorResponse(status: number, fixtureName: string): Response {
  return new Response(geminiFixture(fixtureName), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function makeGeminiRequest(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: "gemini-4-hydrogen",
    messages: [{ role: "user", content: "Hello" }],
    tools: TOOLS,
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    ...overrides,
  };
}

export async function collectGemini(
  fetch: typeof globalThis.fetch,
  request: ChatRequest = makeGeminiRequest()
): Promise<ProviderEvent[]> {
  const adapter = createGeminiAdapter({
    apiKey: GEMINI_TEST_KEY,
    fetch,
    now: steppingClock(),
  });
  const events: ProviderEvent[] = [];
  for await (const event of adapter.stream(request)) events.push(event);
  return events;
}
