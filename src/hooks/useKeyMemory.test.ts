// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TEST_KEY } from "@/core/providers/anthropic.testkit";
import { SESSION_KEYS_ITEM } from "@/storage";
import { buildTelemetryCsv } from "./telemetryExport";
import { useChatSession } from "./useChatSession";
import { leaks, newStores, open, PASS, run, setKey, settle } from "./useKeyMemory.testkit";

beforeEach(() => window.sessionStorage.clear());
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("저장 안 함(기본)", () => {
  it("키를 어디에도 쓰지 않고, 새로 고치면 사라진다", async () => {
    const stores = newStores();
    const { result, unmount } = await open(stores);
    expect(result.current.keyMemory.mode).toBe("none");
    setKey(result, TEST_KEY);
    await settle();

    expect(window.sessionStorage.getItem(SESSION_KEYS_ITEM)).toBeNull();
    expect(leaks(stores.vault, TEST_KEY)).toBe(false);
    expect(leaks(stores.sessionStore, TEST_KEY)).toBe(false);
    unmount();

    const reopened = await open(stores);
    expect(reopened.result.current.providersWithKey).toEqual([]);
  });
});

describe("탭 닫을 때까지", () => {
  it("sessionStorage에 두어 새로 고쳐도 남고, 저장 안 함으로 바꾸면 지운다", async () => {
    const stores = newStores();
    const first = await open(stores);
    setKey(first.result, TEST_KEY);
    act(() => first.result.current.keyMemory.setMode("session"));
    expect(window.sessionStorage.getItem(SESSION_KEYS_ITEM)).toContain(TEST_KEY);
    await settle();
    expect(leaks(stores.vault, TEST_KEY)).toBe(false);
    first.unmount();

    const { result } = await open(stores);
    expect(result.current.keyMemory.mode).toBe("session");
    expect(result.current.providersWithKey).toEqual(["anthropic"]);

    act(() => result.current.keyMemory.setMode("none"));
    expect(window.sessionStorage.getItem(SESSION_KEYS_ITEM)).toBeNull();
    // 메모리의 키는 그대로 쓴다.
    expect(result.current.providersWithKey).toEqual(["anthropic"]);
    expect(result.current.keyAuditLogs.map((e) => [e.action, e.fromMode, e.toMode])).toEqual([
      ["mode_change", "session", "none"],
      // 새로 고치기 전에 남긴 기록도 저장소에서 돌아온다.
      ["mode_change", "none", "session"],
    ]);
  });
});

describe("암호로 잠가 저장", () => {
  it("암호는 최소 길이와 두 번 입력을 확인한다", async () => {
    const { result } = await open(newStores());
    const short = "a".repeat(result.current.keyMemory.minPassphraseLength - 1);
    expect(await run(() => result.current.keyMemory.createVault(short, short))).toEqual({
      ok: false,
      error: "too_short",
    });
    expect(await run(() => result.current.keyMemory.createVault(PASS, `${PASS}x`))).toEqual({
      ok: false,
      error: "mismatch",
    });
    expect(result.current.keyMemory.vaultState).toBe("none");
  });

  it("암호문만 저장하고, 다시 열면 잠긴 채 mock으로 쓸 수 있으며, 틀린 암호는 그렇다고만 알린다", async () => {
    const stores = newStores();
    const first = await open(stores);
    setKey(first.result, TEST_KEY);
    expect(await run(() => first.result.current.keyMemory.createVault(PASS, PASS))).toEqual({
      ok: true,
    });
    await settle();
    expect(leaks(stores.vault, TEST_KEY)).toBe(false);
    expect(leaks(stores.vault, PASS)).toBe(false);
    expect(leaks(stores.sessionStore, TEST_KEY)).toBe(false);
    expect(leaks(stores.sessionStore, PASS)).toBe(false);
    expect(window.sessionStorage.getItem(SESSION_KEYS_ITEM)).toBeNull();
    first.unmount();

    const { result } = await open(stores);
    expect(result.current.keyMemory).toMatchObject({ mode: "vault", vaultState: "locked" });
    expect(result.current.providersWithKey).toEqual([]);
    act(() => result.current.createConversation());
    let sent = false;
    act(() => {
      sent = result.current.send("잠긴 상태에서 mock");
    });
    expect(sent).toBe(true);
    act(() => result.current.stop());

    expect(await run(() => result.current.keyMemory.unlock("wrong passphrase here"))).toEqual({
      ok: false,
      error: "wrong_passphrase",
    });
    expect(await run(() => result.current.keyMemory.unlock(PASS))).toEqual({ ok: true });
    expect(result.current.providersWithKey).toEqual(["anthropic"]);
    expect(result.current.keyMemory.vaultState).toBe("unlocked");

    await settle();
    const actions = result.current.keyAuditLogs.map((e) => e.action).reverse();
    expect(actions).toEqual(["mode_change", "vault_create", "unlock_failed", "unlock"]);
    // 감사 기록, 측정, CSV에 키와 암호가 없다.
    expect(leaks(stores.sessionStore, TEST_KEY)).toBe(false);
    expect(leaks(stores.sessionStore, PASS)).toBe(false);
    const csv = buildTelemetryCsv(result.current.telemetry, result.current.conversations, null);
    expect(csv).not.toContain(TEST_KEY);
  });

  it("잠그면 메모리의 키를 버리고, 암호를 바꾸면 예전 암호로는 열리지 않는다", async () => {
    const stores = newStores();
    const first = await open(stores);
    setKey(first.result, TEST_KEY);
    await run(() => first.result.current.keyMemory.createVault(PASS, PASS));
    const next = "a different long passphrase";
    expect(
      await run(() => first.result.current.keyMemory.changePassphrase("not the current one", next, next))
    ).toEqual({ ok: false, error: "wrong_passphrase" });
    expect(
      await run(() => first.result.current.keyMemory.changePassphrase(PASS, next, next))
    ).toEqual({ ok: true });

    act(() => first.result.current.keyMemory.lock());
    expect(first.result.current.providersWithKey).toEqual([]);
    expect(first.result.current.keyMemory.vaultState).toBe("locked");
    await settle();
    first.unmount();

    const { result } = await open(stores);
    expect(await run(() => result.current.keyMemory.unlock(PASS))).toMatchObject({ ok: false });
    expect(await run(() => result.current.keyMemory.unlock(next))).toEqual({ ok: true });
    expect(result.current.providersWithKey).toEqual(["anthropic"]);
  });

  it("이 브라우저에서 키 지우기는 보관함과 메모리의 키를 지우고 저장 안 함으로 돌아간다", async () => {
    const stores = newStores();
    const { result } = await open(stores);
    setKey(result, TEST_KEY);
    await run(() => result.current.keyMemory.createVault(PASS, PASS));
    expect(await run(() => result.current.keyMemory.eraseStoredKeys())).toEqual({ ok: true });
    expect(result.current.keyMemory).toMatchObject({ mode: "none", vaultState: "none" });
    expect(result.current.providersWithKey).toEqual([]);
    expect(stores.vault.entries.has("vault")).toBe(false);
    expect(result.current.keyAuditLogs[0]).toMatchObject({
      action: "erase",
      fromMode: "vault",
      toMode: "none",
    });
  });

  it("세션의 전체 삭제는 보관함을 건드리지 않는다", async () => {
    const stores = newStores();
    const { result } = await open(stores);
    setKey(result, TEST_KEY);
    await run(() => result.current.keyMemory.createVault(PASS, PASS));
    await settle();
    act(() => result.current.storage.eraseAll());
    await settle();
    expect(stores.vault.entries.has("vault")).toBe(true);
    expect(result.current.keyMemory.vaultState).toBe("unlocked");
  });

  it("잠긴 동안 넣은 키는 잠금 해제로 바뀌지 않고, 진행 중인 요청도 끊기지 않는다", async () => {
    const stores = newStores();
    const first = await open(stores);
    setKey(first.result, "vault-copy-not-a-real-credential");
    await run(() => first.result.current.keyMemory.createVault(PASS, PASS));
    await settle();
    first.unmount();

    const { result } = await open(stores);
    // mock 응답을 받는 도중에 잠금 해제한다.
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("받는 중");
    });
    setKey(result, TEST_KEY);
    expect(result.current.isGenerating).toBe(true);
    expect(await run(() => result.current.keyMemory.unlock(PASS))).toEqual({ ok: true });
    expect(result.current.isGenerating).toBe(true);
    const bubble = result.current.activeConversation?.messages.at(-1);
    expect(bubble?.interruptedBy).toBeUndefined();
    act(() => result.current.stop());
  });

  it("안전하지 않은 주소에서는 고를 수 없고 이유를 준다", async () => {
    vi.stubGlobal("isSecureContext", false);
    const { result } = await open(newStores());
    expect(result.current.keyMemory.vaultSupport).toEqual({
      supported: false,
      reason: "insecure_context",
    });
    expect(await run(() => result.current.keyMemory.createVault(PASS, PASS))).toEqual({
      ok: false,
      error: "unsupported",
    });
  });
});

describe("데모 빌드", () => {
  it("키 기억이 꺼져 있고 저장소를 읽지도 않는다", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "1");
    const stores = newStores();
    const readAll = vi.spyOn(stores.vault, "readAll");
    window.sessionStorage.setItem(SESSION_KEYS_ITEM, JSON.stringify({ version: 1, keys: { anthropic: TEST_KEY } }));
    const { result } = renderHook(() =>
      useChatSession({ keyStores: { vault: stores.vault, session: stores.session } })
    );
    expect(result.current.keyMemory).toMatchObject({ enabled: false, status: "off" });
    act(() => result.current.keyMemory.setMode("session"));
    expect(result.current.keyMemory.mode).toBe("none");
    expect(result.current.providersWithKey).toEqual([]);
    expect(readAll).not.toHaveBeenCalled();
  });
});
