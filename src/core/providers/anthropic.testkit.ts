import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { TOOLS } from "../tools";
import type { ChatRequest, ProviderEvent } from "../types";
import { createAnthropicAdapter } from "./anthropic";

/** 진짜처럼 보이지 않게 지은 가짜 키 */
export const TEST_KEY = "test-key-not-a-real-credential";

const FIXTURE_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "__fixtures__",
  "anthropic"
);

export function fixture(name: string): string {
  return readFileSync(join(FIXTURE_DIR, name), "utf8");
}

export interface RecordedRequest {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
  signal: AbortSignal | null;
}

type Responder = (request: RecordedRequest) => Response | Promise<Response>;

/** 네트워크 대신 준비한 응답을 돌려주고, 받은 요청을 기록하는 fetch 대역 */
export function fakeFetch(responder: Responder) {
  const requests: RecordedRequest[] = [];
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const recorded: RecordedRequest = {
      url: String(input instanceof Request ? input.url : input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>,
      signal: init?.signal ?? null,
    };
    requests.push(recorded);
    return responder(recorded);
  };
  return { fetch, requests };
}

interface SseOptions {
  /** 본문을 다 보낸 뒤 스트림을 닫는 대신 할 일 */
  after?: (controller: ReadableStreamDefaultController<Uint8Array>) => void;
}

/** SSE 본문을 여러 조각으로 나눠 흘려보내는 200 응답 */
export function sseResponse(body: string, options: SseOptions = {}): Response {
  const bytes = new TextEncoder().encode(body);
  const chunkSize = 97;
  let offset = 0;
  // 읽는 쪽이 가져갈 때마다 한 조각씩 준다. 다 준 다음에야 닫거나 끊는다.
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset < bytes.length) {
        controller.enqueue(bytes.slice(offset, offset + chunkSize));
        offset += chunkSize;
      } else if (options.after) {
        options.after(controller);
      } else {
        controller.close();
      }
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

export function errorResponse(status: number, fixtureName: string): Response {
  return new Response(fixture(fixtureName), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function makeRequest(overrides: Partial<ChatRequest> = {}): ChatRequest {
  return {
    model: "claude-opus-5-5",
    messages: [{ role: "user", content: "Hello" }],
    tools: TOOLS,
    maxOutputTokens: 1024,
    signal: new AbortController().signal,
    ...overrides,
  };
}

/** 부를 때마다 100ms씩 흐르는 시계 */
export function steppingClock() {
  let t = -100;
  return () => (t += 100);
}

export async function collect(
  fetch: typeof globalThis.fetch,
  request: ChatRequest = makeRequest()
): Promise<ProviderEvent[]> {
  const adapter = createAnthropicAdapter({
    apiKey: TEST_KEY,
    fetch,
    now: steppingClock(),
  });
  const events: ProviderEvent[] = [];
  for await (const event of adapter.stream(request)) events.push(event);
  return events;
}
