// @vitest-environment jsdom
import { act, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { SESSION_KEYS_ITEM } from "@/storage";
import type { KeyMemoryMode } from "@/types/console";
import { buildTelemetryCsv } from "./telemetryExport";
import {
  leaks,
  newStores,
  open,
  PASS,
  run,
  setKey,
  settle,
  type Result,
  type Stores,
} from "./useKeyMemory.testkit";

// 가짜 값만 쓴다. 제공자 키의 모양(접두사 등)을 흉내 내지 않는다.
const FIRST = "plain-fake-value-one";
const SECOND = "plain-fake-value-two";

beforeEach(() => window.sessionStorage.clear());

/** 그 방식으로 바꾼다. vault는 보관함을 만든다. */
async function choose(result: Result, mode: KeyMemoryMode) {
  if (mode === "session") act(() => result.current.keyMemory.setMode("session"));
  if (mode === "vault") {
    expect(await run(() => result.current.keyMemory.createVault(PASS, PASS))).toEqual({
      ok: true,
    });
  }
  expect(result.current.keyMemory.mode).toBe(mode);
}

/** 두 IndexedDB(대화 기록, 키 보관함) 어디에도 평문 키와 암호가 없다. */
function expectNoPlaintext(stores: Stores) {
  for (const store of [stores.sessionStore, stores.vault]) {
    for (const secret of [FIRST, SECOND, PASS]) expect(leaks(store, secret)).toBe(false);
  }
}

describe.each<KeyMemoryMode>(["none", "session", "vault"])("방식 %s", (mode) => {
  it("두 IndexedDB 모두에 평문 키가 없다(바꾼 뒤, 키를 바꾼 뒤, 다시 연 뒤)", async () => {
    const stores = newStores();
    const first = await open(stores);
    setKey(first.result, FIRST);
    await choose(first.result, mode);
    await settle();
    expectNoPlaintext(stores);

    // 키가 바뀌면 그 방식대로 다시 쓴다. 그때도 평문은 IndexedDB에 없다.
    setKey(first.result, SECOND);
    await settle();
    expectNoPlaintext(stores);
    first.unmount();

    const reopened = await open(stores);
    if (mode === "vault") await run(() => reopened.result.current.keyMemory.unlock(PASS));
    await settle();
    expectNoPlaintext(stores);
    expect(reopened.result.current.providersWithKey).toEqual(mode === "none" ? [] : ["anthropic"]);
  });
});

describe.each<["session" | "vault", "setMode" | "erase"]>([
  ["session", "setMode"],
  ["session", "erase"],
  ["vault", "setMode"],
  ["vault", "erase"],
])("%s에서 %s", (from, action) => {
  it("sessionStorage와 보관함에 남은 것이 없다", async () => {
    const stores = newStores();
    const { result } = await open(stores);
    setKey(result, FIRST);
    await choose(result, from);
    await settle();

    if (action === "setMode") act(() => result.current.keyMemory.setMode("none"));
    else expect(await run(() => result.current.keyMemory.eraseStoredKeys())).toEqual({ ok: true });
    await settle();

    expect(window.sessionStorage.getItem(SESSION_KEYS_ITEM)).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
    expect([...stores.vault.entries.keys()]).toEqual(["settings"]);
    expect(stores.vault.entries.get("settings")).toEqual({ version: 1, mode: "none" });
    expectNoPlaintext(stores);
  });
});

describe("기록과 내보내기", () => {
  it("CSV, 측정 기록, 도구 감사 기록, 키 감사 기록에 키와 암호가 없다", async () => {
    const stores = newStores();
    const { result } = await open(stores);
    setKey(result, FIRST);
    await choose(result, "vault");

    // mock으로 도구를 자동 실행하는 턴을 끝까지 돌려 측정 행과 도구 감사 기록을 만든다.
    act(() => result.current.createConversation());
    act(() => {
      result.current.send("워커 상태 조회");
    });
    await waitFor(() => expect(result.current.isGenerating).toBe(false), { timeout: 15_000 });

    act(() => result.current.keyMemory.lock());
    await run(() => result.current.keyMemory.unlock(`${PASS}?`));
    await run(() => result.current.keyMemory.unlock(PASS));
    const next = "another fake passphrase";
    await run(() => result.current.keyMemory.changePassphrase(PASS, next, next));
    await settle();

    const { telemetry, auditLogs, keyAuditLogs, conversations } = result.current;
    expect(telemetry.length).toBeGreaterThan(0);
    expect(auditLogs.length).toBeGreaterThan(0);
    expect(keyAuditLogs.map((e) => e.action).reverse()).toEqual([
      "mode_change",
      "vault_create",
      "lock",
      "unlock_failed",
      "unlock",
      "passphrase_change",
    ]);
    const records = {
      telemetry: JSON.stringify(telemetry),
      auditLogs: JSON.stringify(auditLogs),
      keyAuditLogs: JSON.stringify(keyAuditLogs),
      csvAll: buildTelemetryCsv(telemetry, conversations, null),
      csvConversation: result.current.exportTelemetryCsv("conversation"),
    };
    for (const [name, text] of Object.entries(records)) {
      for (const secret of [FIRST, PASS, next]) {
        expect({ name, leaked: text.includes(secret) }).toEqual({ name, leaked: false });
      }
    }
    // 저장된 기록(세션 저장소의 telemetry, audit, keyAudit)에도 없다.
    for (const secret of [FIRST, PASS, next]) {
      expect(leaks(stores.sessionStore, secret)).toBe(false);
    }
  }, 30_000);
});
