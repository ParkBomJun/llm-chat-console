import { describe, expect, it, vi } from "vitest";
import { INITIAL_CONVERSATIONS, INITIAL_TELEMETRY } from "@/mock";
import type { AuditLogEntry } from "@/types/console";
import { createMemoryStore } from "./memoryStore";
import { META_KEY, STORAGE_VERSION, type SessionSnapshot } from "./sessionFormat";
import { createSessionPersister } from "./sessionPersister";
import type { KeyValueStore } from "./types";

const audit: AuditLogEntry = {
  id: "audit-1",
  timestamp: "10:00:00",
  conversationId: "conv-01",
  conversationTitle: "t",
  modelId: "model-c",
  toolName: "restart_service",
  target: "worker-relay-01",
  decision: "approved",
  resolution: "approved",
  note: "n",
};

const snapshot = (): SessionSnapshot => ({
  conversations: structuredClone(INITIAL_CONVERSATIONS),
  activeConversationId: "conv-02",
  selectedModelId: "model-b",
  system: "You are terse.",
  telemetry: structuredClone(INITIAL_TELEMETRY),
  auditLogs: [audit],
  keyAuditLogs: [],
});

async function saved(value = snapshot()) {
  const store = createMemoryStore();
  await createSessionPersister(store).save(value);
  return store;
}

describe("저장 후 불러오기", () => {
  it("저장한 내용이 그대로 돌아온다", async () => {
    const original = snapshot();
    const store = await saved(original);

    const result = await createSessionPersister(store).load();

    expect(result).toEqual({ status: "ok", snapshot: original, persistenceEnabled: true });
  });

  it("중단 행과 사용량 표시가 그대로 돌아오고, 표시가 없는 예전 행도 읽힌다", async () => {
    const original = snapshot();
    original.telemetry.push(
      { ...INITIAL_TELEMETRY[0], id: "tel-a", outcome: "aborted", usageStatus: "unknown" },
      { ...INITIAL_TELEMETRY[0], id: "tel-b", outcome: "aborted", usageStatus: "partial" }
    );
    const store = await saved(original);

    const result = await createSessionPersister(store).load();

    expect(result).toMatchObject({ status: "ok" });
    if (result.status !== "ok") return;
    expect(result.snapshot.telemetry).toEqual(original.telemetry);
    expect("usageStatus" in result.snapshot.telemetry[0]).toBe(false);
  });

  it("아무것도 없으면 empty다", async () => {
    const result = await createSessionPersister(createMemoryStore()).load();

    expect(result).toEqual({ status: "empty", persistenceEnabled: true });
  });

  it("저장 형식에 버전 번호가 들어 있다", async () => {
    const store = await saved();

    expect(store.entries.get(META_KEY)).toMatchObject({ version: STORAGE_VERSION });
  });

  it("바뀐 대화만 다시 쓰고, 목록에서 빠진 대화는 지운다", async () => {
    const store = createMemoryStore();
    const write = vi.spyOn(store, "write");
    const persister = createSessionPersister(store);
    const first = snapshot();
    await persister.save(first);

    const [a, b] = first.conversations;
    const next = { ...first, conversations: [{ ...a, title: "바뀐 제목" }, b] };
    await persister.save(next);

    const batch = write.mock.calls[1][0];
    expect(Object.keys(batch.put ?? {}).sort()).toEqual(["conversation:conv-01", "meta"]);
    expect(batch.remove).toEqual(["conversation:conv-03"]);
    expect((await createSessionPersister(store).load()).status).toBe("ok");
  });
});

describe("읽을 수 없는 저장 내용", () => {
  it("버전이 다르면 version_mismatch를 주고 던지지 않는다", async () => {
    const store = await saved();
    store.entries.set(META_KEY, { ...(store.entries.get(META_KEY) as object), version: 99 });

    expect((await createSessionPersister(store).load()).status).toBe("version_mismatch");
  });

  const breakers: [string, (entries: Map<string, unknown>) => void][] = [
    ["meta가 객체가 아니다", (e) => e.set(META_KEY, "oops")],
    ["meta 없이 다른 값만 있다", (e) => e.delete(META_KEY)],
    ["목록에 있는 대화가 없다", (e) => e.delete("conversation:conv-02")],
    ["대화가 문자열이다", (e) => e.set("conversation:conv-01", "{broken")],
    ["대화의 messages가 배열이 아니다", (e) => e.set("conversation:conv-01", { ...(e.get("conversation:conv-01") as object), messages: null })],
    ["메시지의 role을 모른다", (e) => {
      const c = e.get("conversation:conv-01") as { messages: { role: string }[] };
      c.messages[0].role = "system";
    }],
    ["도구 호출에 input이 없다", (e) => {
      const c = e.get("conversation:conv-01") as { messages: Record<string, unknown>[] };
      c.messages[1].toolCalls = [{ callId: "x", toolName: "t", status: "pending" }];
    }],
    ["원본 메시지의 조각을 모른다", (e) => {
      const c = e.get("conversation:conv-01") as { messages: Record<string, unknown>[] };
      c.messages[1].providerMessage = { role: "assistant", content: [{ type: "mystery" }] };
    }],
    ["측정 행의 숫자가 글자다", (e) => e.set("telemetry", [{ ...INITIAL_TELEMETRY[0], costCu: "4.97" }])],
    ["측정 행의 사용량 표시가 모르는 값이다", (e) => e.set("telemetry", [{ ...INITIAL_TELEMETRY[0], usageStatus: "guess" }])],
    ["측정 행의 결과가 모르는 값이다", (e) => e.set("telemetry", [{ ...INITIAL_TELEMETRY[0], outcome: "lost" }])],
    ["측정 기록이 배열이 아니다", (e) => e.set("telemetry", { rows: [] })],
    ["감사 로그 항목이 null이다", (e) => e.set("audit", [null])],
  ];

  it.each(breakers)("%s → corrupt", async (_label, damage) => {
    const store = await saved();
    damage(store.entries);

    const result = await createSessionPersister(store).load();

    expect(result).toEqual({ status: "corrupt", persistenceEnabled: true });
  });

  it("읽지 못한 내용 위에 처음 저장하면 남은 것을 모두 치운다", async () => {
    const store = await saved();
    store.entries.set(META_KEY, { version: 99 });
    store.entries.set("leftover-from-v99", [1, 2, 3]);
    const persister = createSessionPersister(store);
    await persister.load();

    const fresh = { ...snapshot(), conversations: [], activeConversationId: null };
    await persister.save(fresh);

    expect([...store.entries.keys()].sort()).toEqual([
      "audit",
      "keyAudit",
      "meta",
      "telemetry",
    ]);
    expect(await createSessionPersister(store).load()).toMatchObject({
      status: "ok",
      snapshot: fresh,
    });
  });
});

describe("키 보관 감사 기록", () => {
  it("키 보관 감사 기록이 없는 예전 기록도 버전 1 그대로 읽는다", async () => {
    const store = await saved();
    store.entries.delete("keyAudit");
    const result = await createSessionPersister(store).load();
    expect(result).toMatchObject({ status: "ok", snapshot: { keyAuditLogs: [] } });
  });

  it("모양이 맞지 않는 키 보관 감사 기록은 corrupt다", async () => {
    const store = await saved();
    store.entries.set("keyAudit", [{ id: "keyaudit-1", timestamp: "t", action: "steal" }]);
    const result = await createSessionPersister(store).load();
    expect(result).toEqual({ status: "corrupt", persistenceEnabled: true });
  });
});

describe("저장소를 쓸 수 없을 때", () => {
  const broken: KeyValueStore = {
    readAll: () => Promise.reject(new Error("blocked")),
    write: () => Promise.reject(new Error("quota")),
  };

  it("읽기가 실패하면 unavailable을 주고 던지지 않는다", async () => {
    expect(await createSessionPersister(broken).load()).toEqual({ status: "unavailable" });
  });

  it("쓰기가 실패하면 false를 주고, 다음 쓰기는 정상으로 처리한다", async () => {
    const store = createMemoryStore();
    const write = vi.spyOn(store, "write").mockRejectedValueOnce(new Error("quota"));
    const persister = createSessionPersister(store);

    expect(await persister.save(snapshot())).toBe(false);
    expect(await persister.save(snapshot())).toBe(true);
    expect(write).toHaveBeenCalledTimes(2);
    expect((await createSessionPersister(store).load()).status).toBe("ok");
  });
});

describe("전체 삭제와 저장 끄기", () => {
  it("erase는 저장된 내용을 모두 지운다", async () => {
    const store = createMemoryStore();
    const persister = createSessionPersister(store);
    await persister.save(snapshot());

    await persister.erase();

    expect(store.entries.size).toBe(0);
    expect((await createSessionPersister(store).load()).status).toBe("empty");
  });

  it("저장을 끄면 내용은 지우고 설정만 남긴다", async () => {
    const store = createMemoryStore();
    const persister = createSessionPersister(store);
    await persister.save(snapshot());

    await persister.setEnabled(false);

    expect([...store.entries.keys()]).toEqual(["settings"]);
    expect(await createSessionPersister(store).load()).toEqual({
      status: "empty",
      persistenceEnabled: false,
    });
  });

  it("erase는 저장 설정을 지우지 않는다", async () => {
    const store = createMemoryStore();
    const persister = createSessionPersister(store);
    await persister.setEnabled(true);
    await persister.save(snapshot());

    await persister.erase();

    expect([...store.entries.keys()]).toEqual(["settings"]);
  });
});
