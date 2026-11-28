import { describe, expect, it } from "vitest";
import {
  createVaultKey,
  isVaultRecord,
  PBKDF2_ITERATIONS,
  sealVault,
  unsealVault,
  VAULT_FORMAT_VERSION,
  vaultSupport,
} from "./keyVault";
import {
  readKeyMemory,
  readSessionKeys,
  SESSION_KEYS_ITEM,
  writeKeyMemory,
  writeSessionKeys,
} from "./keyMemoryStore";
import { createMemoryStore } from "./memoryStore";

const KEY = "vault-test-key-not-a-real-credential";
const PASS = "correct horse battery staple";

/** 기록의 모든 바이트와 글자에서 평문 키를 찾는다. */
function containsPlaintext(record: unknown, needle: string): boolean {
  const target = new TextEncoder().encode(needle);
  const chunks: Uint8Array[] = [];
  const walk = (v: unknown) => {
    if (ArrayBuffer.isView(v)) chunks.push(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
    else if (typeof v === "string") chunks.push(new TextEncoder().encode(v));
    else if (v && typeof v === "object") Object.values(v).forEach(walk);
  };
  walk(record);
  return chunks.some((bytes) =>
    bytes.some((_, i) => target.every((b, j) => bytes[i + j] === b))
  );
}

describe("보관함 암호화", () => {
  it("형식 버전, 반복 횟수, 솔트, IV와 암호문만 저장하고 평문 키는 없다", async () => {
    const open = await createVaultKey(PASS);
    const record = await sealVault(open, { anthropic: KEY });

    expect(record.version).toBe(VAULT_FORMAT_VERSION);
    expect(record.kdf).toMatchObject({ name: "PBKDF2", hash: "SHA-256", iterations: 600_000 });
    expect(PBKDF2_ITERATIONS).toBe(600_000);
    expect(record.kdf.salt).toHaveLength(16);
    expect(record.cipher.iv).toHaveLength(12);
    expect(containsPlaintext(record, KEY)).toBe(false);
    expect(containsPlaintext(record, PASS)).toBe(false);
    expect(containsPlaintext(record, "anthropic")).toBe(false);
    expect(isVaultRecord(structuredClone(record))).toBe(true);
  });

  it("맞는 암호로 열면 제공자별 키가 돌아온다", async () => {
    const open = await createVaultKey(PASS);
    const record = await sealVault(open, { anthropic: KEY, openrouter: "other-key" });
    const result = await unsealVault(structuredClone(record), PASS);
    expect(result).toMatchObject({ ok: true, keys: { anthropic: KEY, openrouter: "other-key" } });
  });

  it("틀린 암호나 바뀐 암호문은 wrong_passphrase다", async () => {
    const record = await sealVault(await createVaultKey(PASS), { anthropic: KEY });
    expect(await unsealVault(record, `${PASS}!`)).toEqual({
      ok: false,
      error: "wrong_passphrase",
    });
    const tampered = structuredClone(record);
    tampered.ciphertext[0] ^= 1;
    expect(await unsealVault(tampered, PASS)).toEqual({ ok: false, error: "wrong_passphrase" });
  });

  it("형식이 맞지 않으면 unreadable이다", async () => {
    expect(await unsealVault({ version: 99 }, PASS)).toEqual({ ok: false, error: "unreadable" });
    expect(await unsealVault(null, PASS)).toEqual({ ok: false, error: "unreadable" });
  });

  it("암호화할 때마다 IV가 새로 만들어진다", async () => {
    const open = await createVaultKey(PASS);
    const a = await sealVault(open, { anthropic: KEY });
    const b = await sealVault(open, { anthropic: KEY });
    expect(a.cipher.iv).not.toEqual(b.cipher.iv);
    expect(a.kdf.salt).toEqual(b.kdf.salt);
  });

  it("만든 암호화 키는 추출할 수 없다", async () => {
    const { key } = await createVaultKey(PASS);
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toThrow();
  });

  it("안전하지 않은 주소에서는 쓸 수 없다고 알린다", () => {
    const insecure = { isSecureContext: false, crypto } as unknown as typeof globalThis;
    expect(vaultSupport(insecure)).toEqual({ supported: false, reason: "insecure_context" });
    const noCrypto = { isSecureContext: true } as unknown as typeof globalThis;
    expect(vaultSupport(noCrypto)).toEqual({ supported: false, reason: "no_webcrypto" });
    expect(vaultSupport()).toEqual({ supported: true });
  });
});

describe("키 기억 저장소", () => {
  it("방식과 보관함을 함께 쓰고, 보관함을 빼면 지운다", async () => {
    const store = createMemoryStore();
    expect(await readKeyMemory(store)).toEqual({ mode: "none", vault: null });

    const record = await sealVault(await createVaultKey(PASS), { anthropic: KEY });
    await writeKeyMemory(store, "vault", record);
    const read = await readKeyMemory(store);
    expect(read.mode).toBe("vault");
    expect(isVaultRecord(read.vault)).toBe(true);

    await writeKeyMemory(store, "none", null);
    expect(await readKeyMemory(store)).toEqual({ mode: "none", vault: null });
    expect([...store.entries.keys()]).toEqual(["settings"]);
  });

  it("형식이 맞지 않는 보관함은 unreadable로 읽는다", async () => {
    const store = createMemoryStore({
      settings: { version: 1, mode: "vault" },
      vault: { version: 1, ciphertext: "x" },
    });
    expect(await readKeyMemory(store)).toEqual({ mode: "vault", vault: "unreadable" });
  });

  it("sessionStorage에는 버전과 제공자별 키를 두고, 비면 항목을 지운다", () => {
    const items = new Map<string, string>();
    const storage = {
      getItem: (k: string) => items.get(k) ?? null,
      setItem: (k: string, v: string) => void items.set(k, v),
      removeItem: (k: string) => void items.delete(k),
    };
    expect(writeSessionKeys(storage, { anthropic: KEY })).toBe(true);
    expect(JSON.parse(items.get(SESSION_KEYS_ITEM) ?? "")).toEqual({
      version: 1,
      keys: { anthropic: KEY },
    });
    expect(readSessionKeys(storage)).toEqual({ anthropic: KEY });

    writeSessionKeys(storage, {});
    expect(items.has(SESSION_KEYS_ITEM)).toBe(false);

    items.set(SESSION_KEYS_ITEM, "{not json");
    expect(readSessionKeys(storage)).toEqual({});
  });

  it("sessionStorage를 쓸 수 없어도 던지지 않는다", () => {
    const broken = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    expect(readSessionKeys(broken)).toEqual({});
    expect(writeSessionKeys(broken, { anthropic: KEY })).toBe(false);
  });
});
