import {
  clearSessionKeys,
  readKeyMemory,
  readSessionKeys,
  vaultSupport,
} from "@/storage";
import type {
  KeyValueStore,
  ProviderKeys,
  SessionKeyStorage,
  VaultRecord,
} from "@/storage";
import type { KeyMemoryMode } from "@/types/console";
import type { KeyVaultSupport, VaultState } from "./keyMemoryRules";

/** 키를 기억할 곳. 주지 않으면(데모 빌드, 테스트) 키 기억이 꺼진다. */
export interface KeyMemoryStores {
  /** 보관함 데이터베이스. 대화·측정 기록과 다른 저장소다(createKeyVaultStore). */
  vault: KeyValueStore;
  /** 보통 window.sessionStorage */
  session: SessionKeyStorage;
}

export interface LoadedKeyMemory {
  support: KeyVaultSupport;
  mode: KeyMemoryMode;
  vaultState: VaultState;
  record: VaultRecord | null;
  /** 메모리에 넣을 키("session" 방식일 때만 있다) */
  sessionKeys: ProviderKeys;
}

/**
 * 시작할 때 한 번 읽는다. 던지지 않는다.
 * - "session"이면 sessionStorage의 키를 돌려준다. 다른 방식이면 남은 것을 지운다.
 * - "vault"이면 보관함을 잠긴 상태로 둔다(키는 잠금 해제 뒤에 들어온다).
 * - 보관함 데이터베이스를 열 수 없으면 "vault"는 고를 수 없다. sessionStorage에
 *   키가 남아 있으면 "session"으로 본다.
 */
export async function loadKeyMemory(stores: KeyMemoryStores): Promise<LoadedKeyMemory> {
  const empty = { vaultState: "none" as const, record: null, sessionKeys: {} };
  let stored;
  try {
    stored = await readKeyMemory(stores.vault);
  } catch {
    const sessionKeys = readSessionKeys(stores.session);
    const hasKeys = Object.keys(sessionKeys).length > 0;
    return {
      ...empty,
      support: { supported: false, reason: "storage_unavailable" },
      mode: hasKeys ? "session" : "none",
      sessionKeys,
    };
  }
  const support = vaultSupport();
  if (stored.mode === "session") {
    return { ...empty, support, mode: "session", sessionKeys: readSessionKeys(stores.session) };
  }
  clearSessionKeys(stores.session);
  if (stored.mode !== "vault" || stored.vault === null) {
    return { ...empty, support, mode: "none" };
  }
  if (stored.vault === "unreadable") {
    return { ...empty, support, mode: "vault", vaultState: "unreadable" };
  }
  return { ...empty, support, mode: "vault", vaultState: "locked", record: stored.vault };
}
