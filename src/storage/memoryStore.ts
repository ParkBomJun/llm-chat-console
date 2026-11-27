import type { KeyValueStore, StoreBatch } from "./types";

export interface MemoryStore extends KeyValueStore {
  /** 지금 들어 있는 값 그대로(복제하지 않음). 테스트에서 내용을 들여다볼 때 쓴다. */
  readonly entries: Map<string, unknown>;
}

/**
 * 메모리 구현. IndexedDB처럼 값을 넣고 꺼낼 때 구조화 복제를 거치므로,
 * 저장한 쪽과 불러온 쪽이 같은 객체를 나눠 갖지 않는다.
 */
export function createMemoryStore(
  initial: Readonly<Record<string, unknown>> = {}
): MemoryStore {
  const entries = new Map<string, unknown>(
    Object.entries(initial).map(([key, value]) => [key, structuredClone(value)])
  );
  return {
    entries,
    async readAll() {
      return Object.fromEntries(
        [...entries].map(([key, value]) => [key, structuredClone(value)])
      );
    },
    async write(batch: StoreBatch) {
      // 복제가 실패하면 아무것도 반영하지 않는다.
      const puts = Object.entries(batch.put ?? {}).map(
        ([key, value]) => [key, structuredClone(value)] as const
      );
      for (const key of batch.remove ?? []) entries.delete(key);
      for (const [key, value] of puts) entries.set(key, value);
    },
  };
}
