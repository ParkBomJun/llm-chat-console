import { act, renderHook } from "@testing-library/react";
import { vi } from "vitest";
import { errorResponse, fixture, sseResponse } from "@/core/providers/anthropic.testkit";
import { geminiErrorResponse, geminiFixture } from "@/core/providers/gemini.testkit";
import type { MemoryStore } from "@/storage";
import { useChatSession } from "./useChatSession";
import { SAVE_DELAY_MS } from "./useSessionPersistence";
import { advance } from "./useChatSession.testkit";

type Body = Record<string, unknown>;

/** 저장소를 붙인 세션을 띄우고, 저장된 내용을 다 읽을 때까지 기다린다. */
export async function openSession(store: MemoryStore) {
  const hook = renderHook(() => useChatSession({ store }));
  await advance(0);
  return hook;
}

/** 예약된 저장이 끝날 때까지 기다린다. */
export const settleSaves = () => advance(SAVE_DELAY_MS + 10);

/** 새로 고침: 지금 세션을 내리고 같은 저장소로 새 세션을 띄운다. */
export async function reload(
  hook: Awaited<ReturnType<typeof openSession>>,
  store: MemoryStore
) {
  act(() => hook.unmount());
  await advance(0);
  return openSession(store);
}

/** 저장소에 든 것 전체를 글자로. 키 문자열이 섞였는지 볼 때 쓴다. */
export const dump = (store: MemoryStore) => JSON.stringify([...store.entries]);

/**
 * 두 제공자의 fetch 대역. 주소로 제공자를 가려 고정 응답을 순서대로 돌려주고
 * 요청 본문을 기록한다. 이름이 `error-<상태>.json`이면 그 상태의 오류로 답한다.
 */
export function stubProviders(script: { anthropic?: string[]; gemini?: string[] }) {
  const bodies: { anthropic: Body[]; gemini: Body[] } = { anthropic: [], gemini: [] };
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const request = input instanceof Request ? input : null;
      const url = request ? request.url : String(input);
      const text = request ? await request.clone().text() : String(init?.body);
      const provider = url.includes("api.anthropic.com") ? "anthropic" : "gemini";
      bodies[provider].push(JSON.parse(text) as Body);
      const name = script[provider]?.[bodies[provider].length - 1] ?? "text.sse";
      const status = Number(/^error-(\d+)\.json$/.exec(name)?.[1] ?? 0);
      if (provider === "anthropic") {
        return status ? errorResponse(status, name) : sseResponse(fixture(name));
      }
      return status
        ? geminiErrorResponse(status, name)
        : sseResponse(geminiFixture(name));
    })
  );
  return bodies;
}
