import { act, renderHook, waitFor } from "@testing-library/react";
import { expect } from "vitest";
import { createMemoryStore } from "@/storage";
import type { MemoryStore } from "@/storage";
import type { VaultResult } from "./keyMemoryRules";
import { useChatSession } from "./useChatSession";

export const PASS = "correct horse battery staple";

export interface Stores {
  vault: MemoryStore;
  session: Storage;
  sessionStore: MemoryStore;
}

export function newStores(): Stores {
  return {
    vault: createMemoryStore(),
    session: window.sessionStorage,
    sessionStore: createMemoryStore(),
  };
}

/** 같은 저장소로 앱을 연다(새로 고침은 이것을 한 번 더 부른다). */
export async function open(stores: Stores) {
  const hook = renderHook(() =>
    useChatSession({
      store: stores.sessionStore,
      keyStores: { vault: stores.vault, session: stores.session },
    })
  );
  await waitFor(() => expect(hook.result.current.keyMemory.status).toBe("ready"));
  await waitFor(() => expect(hook.result.current.storage.status).toBe("ready"));
  return hook;
}

export type Result = Awaited<ReturnType<typeof open>>["result"];

export async function run(task: () => Promise<VaultResult>): Promise<VaultResult> {
  let result: VaultResult = { ok: false, error: "busy" };
  await act(async () => {
    result = await task();
  });
  return result;
}

export const setKey = (result: Result, key: string | null) =>
  act(() => result.current.setProviderKey("anthropic", key));

/** 저장소의 모든 값에 평문이 들어 있는지(바이트까지 본다) */
export function leaks(store: MemoryStore, needle: string): boolean {
  const target = new TextEncoder().encode(needle);
  const hit = (v: unknown): boolean => {
    if (ArrayBuffer.isView(v)) {
      const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
      return bytes.some((_, i) => target.every((b, j) => bytes[i + j] === b));
    }
    if (typeof v === "string") return v.includes(needle);
    return Boolean(v && typeof v === "object" && Object.values(v).some(hit));
  };
  return [...store.entries.values()].some(hit);
}

/** 저장이 모아 쓰는 시간과 보관함 쓰기가 끝날 때까지 기다린다. */
export const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 400)));

