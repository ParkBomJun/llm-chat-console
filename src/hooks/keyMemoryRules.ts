import { MIN_PASSPHRASE_LENGTH } from "@/storage";
import type { ProviderKeys, VaultSupport } from "@/storage";

/** 보관함 동작이 실패한 이유. 화면은 이 값으로 안내한다. 키나 암호는 들어 있지 않다. */
export type VaultError =
  /** 이 환경에서 보관함을 쓸 수 없다(vaultSupport의 reason을 본다). */
  | "unsupported"
  /** 다른 보관함 동작이 진행 중이거나 아직 불러오는 중이다. */
  | "busy"
  /** 암호가 최소 길이보다 짧다. */
  | "too_short"
  /** 두 번 넣은 암호가 다르다. */
  | "mismatch"
  /** 암호가 틀렸다. */
  | "wrong_passphrase"
  /** 보관함이 있어야 하는 동작인데 없다(또는 이미 열렸다, 잠겼다). */
  | "invalid_state"
  /** 보관함이 이미 있다. 지운 뒤 다시 만든다. */
  | "vault_exists"
  /** 보관함의 형식을 읽을 수 없다. 지우고 다시 넣어야 한다. */
  | "unreadable"
  /** 저장소에 쓰지 못했다. */
  | "storage_failed";

export type VaultResult = { ok: true } | { ok: false; error: VaultError };

/**
 * 보관함을 쓸 수 있는지. WebCrypto의 사정(vaultSupport)에 더해 보관함
 * 데이터베이스를 열 수 없는 경우가 있다.
 */
export type KeyVaultSupport =
  | VaultSupport
  | { supported: false; reason: "storage_unavailable" };

/**
 * 보관함의 상태.
 * - none: 보관함이 없다.
 * - locked: 보관함이 있고 잠겨 있다. 잠금 해제를 요청한다(mock은 그대로 쓸 수 있다).
 * - unlocked: 열려 있다. 키가 바뀌면 다시 암호화해 저장한다.
 * - unreadable: 형식을 읽을 수 없다. 지우고 다시 넣는다.
 */
export type VaultState = "none" | "locked" | "unlocked" | "unreadable";

export const fail = (error: VaultError): VaultResult => ({ ok: false, error });
export const OK: VaultResult = { ok: true };

/** 새 암호를 검사한다. 글자 수는 코드 포인트로 센다. 앞뒤 공백도 암호의 일부다. */
export function checkNewPassphrase(
  passphrase: string,
  confirmation: string
): VaultResult {
  if (Array.from(passphrase).length < MIN_PASSPHRASE_LENGTH) return fail("too_short");
  if (passphrase !== confirmation) return fail("mismatch");
  return OK;
}

/**
 * 잠금 해제로 들어온 키 중, 메모리에 아직 키가 없는 제공자의 것만 고른다.
 * 이미 있는 키는 바꾸지 않으므로 진행 중인 요청이 끊기지 않는다.
 */
export function keysToFill(memory: ProviderKeys, vault: ProviderKeys): [string, string][] {
  return Object.entries(vault).filter(([provider]) => !(provider in memory));
}

/** 두 키 묶음이 같은지 */
export function sameKeys(a: ProviderKeys, b: ProviderKeys): boolean {
  const names = Object.keys(a);
  return (
    names.length === Object.keys(b).length && names.every((name) => a[name] === b[name])
  );
}
