import {
  decodeSettings,
  decodeSnapshot,
  encodeSnapshot,
  isDataKey,
  SETTINGS_KEY,
  STORAGE_VERSION,
  type SessionSnapshot,
} from "./sessionFormat";
import type { KeyValueStore } from "./types";

export type LoadResult =
  /** 저장소를 쓸 수 없다(열기 실패 등). 메모리로만 동작한다. */
  | { status: "unavailable" }
  | {
      status: "empty" | "version_mismatch" | "corrupt";
      persistenceEnabled: boolean;
    }
  | { status: "ok"; snapshot: SessionSnapshot; persistenceEnabled: boolean };

export interface SessionPersister {
  load(): Promise<LoadResult>;
  /** 스냅숏을 저장한다. 마지막으로 저장한 것과 달라진 부분만 쓴다. */
  save(snapshot: SessionSnapshot): Promise<boolean>;
  /** 저장된 내용을 모두 지운다. 저장 설정만 남는다. */
  erase(): Promise<boolean>;
  /** 저장 설정을 바꾼다. 끄면 저장된 내용도 지운다. */
  setEnabled(enabled: boolean): Promise<boolean>;
}

/**
 * 저장소 위에서 스냅숏을 읽고 쓴다. React와 무관하다.
 * 쓰기는 호출한 순서대로 하나씩 처리하며, 실패해도 던지지 않고 false를 준다.
 */
export function createSessionPersister(store: KeyValueStore): SessionPersister {
  let lastSaved: SessionSnapshot | null = null;
  let storedKeys = new Set<string>();
  let queue: Promise<unknown> = Promise.resolve();

  const enqueue = (task: () => Promise<void>): Promise<boolean> => {
    const run = queue.then(task).then(
      () => true,
      () => false
    );
    queue = run;
    return run;
  };

  const removeAllData = async (put: Record<string, unknown> = {}) => {
    await store.write({ put, remove: [...storedKeys].filter(isDataKey) });
    storedKeys = new Set([...storedKeys].filter((key) => !isDataKey(key)));
    for (const key of Object.keys(put)) storedKeys.add(key);
    lastSaved = null;
  };

  return {
    async load() {
      let entries: Record<string, unknown>;
      try {
        await queue;
        entries = await store.readAll();
      } catch {
        return { status: "unavailable" };
      }
      storedKeys = new Set(Object.keys(entries));
      const { persistenceEnabled } = decodeSettings(entries);
      const decoded = decodeSnapshot(entries);
      if (decoded.status !== "ok") {
        lastSaved = null;
        return { status: decoded.status, persistenceEnabled };
      }
      lastSaved = decoded.snapshot;
      return { ...decoded, persistenceEnabled };
    },

    save(snapshot) {
      return enqueue(async () => {
        const batch = encodeSnapshot(
          snapshot,
          lastSaved,
          storedKeys,
          new Date().toISOString()
        );
        const put = batch.put ?? {};
        // 읽지 못한 데이터(다른 버전, 깨진 내용) 위에 처음 쓸 때는 남은 것을 모두 치운다.
        const remove =
          lastSaved === null
            ? [...storedKeys].filter((key) => isDataKey(key) && !(key in put))
            : (batch.remove ?? []);
        await store.write({ put, remove });
        for (const key of remove) storedKeys.delete(key);
        for (const key of Object.keys(put)) storedKeys.add(key);
        lastSaved = snapshot;
      });
    },

    erase() {
      return enqueue(() => removeAllData());
    },

    setEnabled(enabled) {
      const settings = { version: STORAGE_VERSION, persistenceEnabled: enabled };
      return enqueue(async () => {
        if (!enabled) {
          await removeAllData({ [SETTINGS_KEY]: settings });
          return;
        }
        await store.write({ put: { [SETTINGS_KEY]: settings } });
        storedKeys.add(SETTINGS_KEY);
      });
    },
  };
}
