import type { KeyValueStore, StoreBatch } from "./types";

/** 대화와 측정 기록을 두는 데이터베이스(저장 형식 버전 1) */
const DB_NAME = "llm-chat-console";
const DEFAULT_OBJECT_STORE = "session";

export interface IndexedDbStoreOptions {
  /** 데이터베이스 이름. 기본은 대화와 측정 기록의 것이다. */
  database?: string;
  /** 객체 저장소 이름 */
  objectStore?: string;
}

function openDatabase(name: string, objectStore: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is not available."));
      return;
    }
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(objectStore)) {
        request.result.createObjectStore(objectStore);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("open failed"));
    request.onblocked = () => reject(new Error("IndexedDB open was blocked."));
  });
}

/**
 * IndexedDB 구현. 객체 저장소 하나에 키-값으로 넣는다.
 * 만들 때는 아무것도 열지 않고 처음 읽거나 쓸 때 연다. 그래서 서버 렌더링
 * 중에 만들어도 된다. IndexedDB를 쓸 수 없으면 읽기와 쓰기가 거부된다.
 */
export function createIndexedDbStore(
  options: IndexedDbStoreOptions = {}
): KeyValueStore {
  const storeName = options.objectStore ?? DEFAULT_OBJECT_STORE;
  const name = options.database ?? DB_NAME;
  let opening: Promise<IDBDatabase> | null = null;
  const database = () => {
    opening ??= openDatabase(name, storeName).catch((error: unknown) => {
      opening = null;
      throw error;
    });
    return opening;
  };

  return {
    async readAll() {
      const db = await database();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeName, "readonly");
        const store = tx.objectStore(storeName);
        const keys = store.getAllKeys();
        const values = store.getAll();
        tx.oncomplete = () => {
          const entries: Record<string, unknown> = {};
          keys.result.forEach((key, i) => {
            entries[String(key)] = values.result[i];
          });
          resolve(entries);
        };
        tx.onerror = () => reject(tx.error ?? new Error("read failed"));
        tx.onabort = () => reject(tx.error ?? new Error("read aborted"));
      });
    },

    async write(batch: StoreBatch) {
      const db = await database();
      return new Promise((resolve, reject) => {
        // 한 트랜잭션이라 전부 반영되거나 전부 반영되지 않는다.
        const tx = db.transaction(storeName, "readwrite");
        const store = tx.objectStore(storeName);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("write failed"));
        tx.onabort = () => reject(tx.error ?? new Error("write aborted"));
        try {
          for (const key of batch.remove ?? []) store.delete(key);
          for (const [key, value] of Object.entries(batch.put ?? {})) {
            store.put(value, key);
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      });
    },
  };
}
