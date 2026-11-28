import { createIndexedDbStore } from "./indexedDbStore";
import { isProviderKeys, isVaultRecord } from "./keyVault";
import type { ProviderKeys, VaultRecord } from "./keyVault";
import type { KeyMemoryMode } from "@/types/console";
import type { KeyValueStore } from "./types";

export type { KeyMemoryMode };

/**
 * 보관함은 대화·측정·감사 기록과 다른 데이터베이스에 둔다. 그래서 세션 형식의
 * 버전, 전체 삭제, 저장 끄기, CSV 내보내기와 섞이지 않는다.
 */
export const KEY_VAULT_DATABASE = "llm-chat-console-keys";
const KEY_VAULT_OBJECT_STORE = "vault";
const SETTINGS_KEY = "settings";
const VAULT_KEY = "vault";
const SETTINGS_VERSION = 1;
/** sessionStorage의 이름. 값은 { version, keys } JSON이다. */
export const SESSION_KEYS_ITEM = "llm-chat-console:provider-keys";

/** 보관함 데이터베이스. 처음 읽거나 쓸 때 연다. */
export function createKeyVaultStore(): KeyValueStore {
  return createIndexedDbStore({
    database: KEY_VAULT_DATABASE,
    objectStore: KEY_VAULT_OBJECT_STORE,
  });
}

export interface StoredKeyMemory {
  mode: KeyMemoryMode;
  /** 보관함 기록. 없으면 null, 있지만 형식이 맞지 않으면 "unreadable" */
  vault: VaultRecord | null | "unreadable";
}

const isMode = (v: unknown): v is KeyMemoryMode =>
  v === "none" || v === "session" || v === "vault";

/** 보관함 데이터베이스를 읽는다. 읽을 수 없으면 던진다. */
export async function readKeyMemory(store: KeyValueStore): Promise<StoredKeyMemory> {
  const entries = await store.readAll();
  const settings = entries[SETTINGS_KEY] as { version?: unknown; mode?: unknown } | undefined;
  const mode =
    settings?.version === SETTINGS_VERSION && isMode(settings.mode) ? settings.mode : "none";
  const raw = entries[VAULT_KEY];
  const vault = raw === undefined ? null : isVaultRecord(raw) ? raw : "unreadable";
  return { mode, vault };
}

/** 방식과 보관함을 한 트랜잭션으로 쓴다. vault가 null이면 보관함을 지운다. */
export function writeKeyMemory(
  store: KeyValueStore,
  mode: KeyMemoryMode,
  vault: VaultRecord | null
): Promise<void> {
  return store.write({
    put: {
      [SETTINGS_KEY]: { version: SETTINGS_VERSION, mode },
      ...(vault ? { [VAULT_KEY]: vault } : {}),
    },
    remove: vault ? [] : [VAULT_KEY],
  });
}

/** 보관함만 바꾼다(키가 바뀌었을 때 다시 암호화한 기록). */
export function writeVault(store: KeyValueStore, vault: VaultRecord): Promise<void> {
  return store.write({ put: { [VAULT_KEY]: vault } });
}

/** sessionStorage처럼 쓰는 최소한의 저장소 */
export type SessionKeyStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * 브라우저의 sessionStorage. 부를 때마다 window.sessionStorage를 찾으므로 서버
 * 렌더링 중에 만들어도 된다. 없으면 던지고, 아래 읽기·쓰기 함수가 그것을 받는다.
 */
export function browserSessionKeyStorage(): SessionKeyStorage {
  const storage = () => globalThis.sessionStorage;
  return {
    getItem: (key) => storage().getItem(key),
    setItem: (key, value) => storage().setItem(key, value),
    removeItem: (key) => storage().removeItem(key),
  };
}

/** sessionStorage의 키 묶음. 없거나 읽을 수 없으면 빈 묶음이다. 던지지 않는다. */
export function readSessionKeys(storage: SessionKeyStorage): ProviderKeys {
  try {
    const raw = storage.getItem(SESSION_KEYS_ITEM);
    if (raw === null) return {};
    const parsed = JSON.parse(raw) as { version?: unknown; keys?: unknown };
    return parsed.version === SETTINGS_VERSION && isProviderKeys(parsed.keys)
      ? parsed.keys
      : {};
  } catch {
    return {};
  }
}

/** 키 묶음을 쓴다. 비어 있으면 항목을 지운다. 실패하면 false(던지지 않는다). */
export function writeSessionKeys(storage: SessionKeyStorage, keys: ProviderKeys): boolean {
  try {
    if (Object.keys(keys).length === 0) storage.removeItem(SESSION_KEYS_ITEM);
    else
      storage.setItem(
        SESSION_KEYS_ITEM,
        JSON.stringify({ version: SETTINGS_VERSION, keys })
      );
    return true;
  } catch {
    return false;
  }
}

export function clearSessionKeys(storage: SessionKeyStorage): void {
  try {
    storage.removeItem(SESSION_KEYS_ITEM);
  } catch {
    // 지울 수 없는 환경이면 처음부터 쓰지도 못했다.
  }
}
