/**
 * API 키 보관함. 사용자가 정한 암호로 키를 암호화한다. WebCrypto만 쓴다.
 *
 * - 암호에서 PBKDF2-SHA256으로 AES-GCM 256비트 키를 만든다. 만든 키는 추출할
 *   수 없는 CryptoKey(extractable: false)이고 부르는 쪽의 메모리에만 둔다.
 * - 저장하는 것은 형식 버전, 반복 횟수, 솔트, IV, 암호문뿐이다. 암호와
 *   암호화 키는 저장하지 않는다.
 * - 암호화할 때마다 IV를 새로 만든다. 같은 키로 IV를 다시 쓰지 않는다.
 * - 평문은 제공자 ID를 이름으로 하는 키 묶음 하나다. 제공자가 늘어도 이
 *   형식은 바뀌지 않고, 어느 제공자의 키가 들어 있는지도 암호문 밖으로
 *   드러나지 않는다.
 *
 * 확인한 문서(2026-11-29):
 * - 반복 횟수: OWASP Password Storage Cheat Sheet, "PBKDF2-HMAC-SHA256:
 *   600,000 iterations" https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html
 * - IV 96비트, 키마다 IV 고유: https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams
 * - extractable: https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey
 * - 최소 길이 15자: NIST SP 800-63B-4 3.1.1.2(단일 인증 수단인 암호)
 *   https://pages.nist.gov/800-63-4/sp800-63b/authenticators/
 */

/** 보관함 형식의 버전. 형식이 바뀌면 올린다. */
export const VAULT_FORMAT_VERSION = 1;
/** OWASP가 권장하는 PBKDF2-HMAC-SHA256의 반복 횟수(위 주석의 출처) */
export const PBKDF2_ITERATIONS = 600_000;
/** 암호의 최소 길이(글자 수). 보관함 파일을 가져간 사람이 암호를 맞혀 보는 공격만 막으면 되므로 단일 인증 수단의 기준을 쓴다. */
export const MIN_PASSPHRASE_LENGTH = 15;
const SALT_BYTES = 16;
const IV_BYTES = 12;
/** 암호문을 이 앱의 이 형식에 묶는다(추가 인증 데이터). */
const AAD = new TextEncoder().encode("llm-chat-console/key-vault/v1");

export interface VaultRecord {
  version: number;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: Uint8Array };
  cipher: { name: "AES-GCM"; iv: Uint8Array };
  ciphertext: Uint8Array;
}

/** 열린 보관함. key는 추출할 수 없는 CryptoKey다. */
export interface OpenVault {
  key: CryptoKey;
  salt: Uint8Array;
  iterations: number;
}

export type ProviderKeys = Readonly<Record<string, string>>;

/** 이 환경에서 보관함을 쓸 수 있는지. 쓸 수 없으면 이유를 준다. */
export type VaultSupport =
  | { supported: true }
  | { supported: false; reason: "insecure_context" | "no_webcrypto" };

export function vaultSupport(scope: typeof globalThis = globalThis): VaultSupport {
  // SubtleCrypto는 안전한 주소(https, localhost)에서만 있다.
  if (scope.isSecureContext === false) {
    return { supported: false, reason: "insecure_context" };
  }
  if (!scope.crypto?.subtle || !scope.crypto.getRandomValues) {
    return { supported: false, reason: "no_webcrypto" };
  }
  return { supported: true };
}

const bytes = (n: number) => crypto.getRandomValues(new Uint8Array(n));

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

/** 새 솔트로 키를 만든다. 보관함을 만들거나 암호를 바꿀 때 쓴다. */
export async function createVaultKey(passphrase: string): Promise<OpenVault> {
  const salt = bytes(SALT_BYTES);
  const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);
  return { key, salt, iterations: PBKDF2_ITERATIONS };
}

/** 키 묶음을 암호화해 저장할 기록을 만든다. 부를 때마다 IV가 새로 만들어진다. */
export async function sealVault(
  open: OpenVault,
  keys: ProviderKeys
): Promise<VaultRecord> {
  const iv = bytes(IV_BYTES);
  const plaintext = new TextEncoder().encode(JSON.stringify({ keys }));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource, additionalData: AAD },
    open.key,
    plaintext
  );
  return {
    version: VAULT_FORMAT_VERSION,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations: open.iterations, salt: open.salt },
    cipher: { name: "AES-GCM", iv },
    ciphertext: new Uint8Array(ciphertext),
  };
}

export type UnsealResult =
  | { ok: true; vault: OpenVault; keys: ProviderKeys }
  | { ok: false; error: "wrong_passphrase" | "unreadable" };

/**
 * 암호로 보관함을 연다. 던지지 않는다. 암호가 틀리면(인증 태그가 맞지 않으면)
 * wrong_passphrase, 형식이 맞지 않으면 unreadable이다.
 */
export async function unsealVault(
  record: unknown,
  passphrase: string
): Promise<UnsealResult> {
  if (!isVaultRecord(record)) return { ok: false, error: "unreadable" };
  let key: CryptoKey;
  let plaintext: ArrayBuffer;
  try {
    key = await deriveKey(passphrase, record.kdf.salt, record.kdf.iterations);
    plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: record.cipher.iv as BufferSource, additionalData: AAD },
      key,
      record.ciphertext as BufferSource
    );
  } catch {
    return { ok: false, error: "wrong_passphrase" };
  }
  const keys = parseKeys(new TextDecoder().decode(plaintext));
  if (!keys) return { ok: false, error: "unreadable" };
  return {
    ok: true,
    vault: { key, salt: record.kdf.salt, iterations: record.kdf.iterations },
    keys,
  };
}

function parseKeys(text: string): ProviderKeys | null {
  try {
    const parsed: unknown = JSON.parse(text);
    const keys = (parsed as { keys?: unknown } | null)?.keys;
    return isProviderKeys(keys) ? keys : null;
  } catch {
    return null;
  }
}

export function isProviderKeys(v: unknown): v is ProviderKeys {
  return (
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    Object.values(v).every((key) => typeof key === "string" && key !== "")
  );
}

// 구조화 복제를 거친 값은 다른 실행 환경(realm)의 Uint8Array일 수 있어
// instanceof 대신 내부 형을 본다.
const isBytes = (v: unknown, length?: number): v is Uint8Array =>
  ArrayBuffer.isView(v) &&
  Object.prototype.toString.call(v) === "[object Uint8Array]" &&
  (length === undefined || (v as Uint8Array).length === length);

export function isVaultRecord(v: unknown): v is VaultRecord {
  if (typeof v !== "object" || v === null) return false;
  const r = v as Partial<VaultRecord>;
  return (
    r.version === VAULT_FORMAT_VERSION &&
    r.kdf?.name === "PBKDF2" &&
    r.kdf.hash === "SHA-256" &&
    Number.isInteger(r.kdf.iterations) &&
    r.kdf.iterations > 0 &&
    isBytes(r.kdf.salt) &&
    r.kdf.salt.length >= SALT_BYTES &&
    r.cipher?.name === "AES-GCM" &&
    isBytes(r.cipher.iv, IV_BYTES) &&
    isBytes(r.ciphertext) &&
    r.ciphertext.length > 0
  );
}
