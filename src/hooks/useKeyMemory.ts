"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  clearSessionKeys,
  createVaultKey,
  MIN_PASSPHRASE_LENGTH,
  sealVault,
  unsealVault,
  writeKeyMemory,
  writeSessionKeys,
  writeVault,
} from "@/storage";
import type { KeyValueStore, OpenVault, VaultRecord } from "@/storage";
import type { KeyAuditEntry, KeyMemoryMode } from "@/types/console";
import {
  checkNewPassphrase,
  fail,
  keysToFill,
  OK,
  sameKeys,
} from "./keyMemoryRules";
import type { KeyVaultSupport, VaultResult, VaultState } from "./keyMemoryRules";
import { loadKeyMemory } from "./keyMemoryLoad";
import type { KeyMemoryStores } from "./keyMemoryLoad";
import { formatNowTime } from "./time";
import type { useAuditLog } from "./useAuditLog";
import type { useProviderAccess } from "./useProviderAccess";

export type { KeyMemoryStores };

interface KeyMemoryDeps {
  stores?: KeyMemoryStores;
  access: ReturnType<typeof useProviderAccess>;
  audit: ReturnType<typeof useAuditLog>;
  nextUid: (prefix: string) => string;
  /** 키를 바꾸는 함수(useProviderKeyGuard). 그 키를 쓰던 요청은 기존 동작대로 끊긴다. */
  setProviderKey: (provider: string, key: string | null) => void;
}

export type KeyMemoryStatus = "off" | "loading" | "ready";

/**
 * 새로 고친 뒤에도 키를 쓰게 한다. 방식은 전체에 하나이고 기본은 "none"이다.
 * 어떤 방식이든 평문 키를 IndexedDB에 쓰지 않는다. 키와 암호는 감사 기록,
 * 오류, 콘솔 어디에도 남기지 않는다.
 */
export function useKeyMemory(deps: KeyMemoryDeps) {
  const { access, audit: auditLog, nextUid, setProviderKey } = deps;
  const { isDemo, keys } = access;
  // 잠금 해제와 처음 읽기로 들어오는 키는 키가 없던 제공자에만 넣으므로 요청을
  // 끊지 않는다(가드를 거치지 않는다). 지울 때는 가드를 거쳐 기존 동작대로 끊는다.
  const fillKey = access.setProviderKey;
  const addAudit = auditLog.addKey;
  const removeKey = useCallback(
    (provider: string) => setProviderKey(provider, null),
    [setProviderKey]
  );
  // 데모 빌드에서는 보이지도 동작하지도 않는다.
  // 부르는 쪽이 매번 새 객체로 넘겨도 저장소가 같으면 다시 읽지 않는다.
  const vaultStore = isDemo ? undefined : deps.stores?.vault;
  const sessionStore = isDemo ? undefined : deps.stores?.session;
  const stores = useMemo(
    () => (vaultStore && sessionStore ? { vault: vaultStore, session: sessionStore } : undefined),
    [sessionStore, vaultStore]
  );
  const [status, setStatus] = useState<KeyMemoryStatus>(stores ? "loading" : "off");
  const [mode, setModeState] = useState<KeyMemoryMode>("none");
  const [vaultState, setVaultState] = useState<VaultState>("none");
  const [support, setSupport] = useState<KeyVaultSupport>({
    supported: false,
    reason: "no_webcrypto",
  });
  const [busy, setBusy] = useState(false);

  const keysRef = useRef(keys);
  const openRef = useRef<OpenVault | null>(null);
  const recordRef = useRef<VaultRecord | null>(null);
  const writesRef = useRef<Promise<unknown>>(Promise.resolve());
  const busyRef = useRef(false);
  useEffect(() => {
    keysRef.current = keys;
  });

  const audit = useCallback(
    (action: KeyAuditEntry["action"], modes?: Pick<KeyAuditEntry, "fromMode" | "toMode">) =>
      addAudit({ id: nextUid("keyaudit"), timestamp: formatNowTime(), action, ...modes }),
    [addAudit, nextUid]
  );

  /**
   * 열린 보관함에 지금 키를 다시 암호화해 쓴다. 차례가 왔을 때의 암호화 키와
   * 키 묶음을 쓰므로, 그사이 암호를 바꾸거나 잠갔어도 예전 키로 덮어쓰지 않는다.
   */
  const resealTask = useCallback(
    (vault: KeyValueStore) => async () => {
      const open = openRef.current;
      if (!open) return;
      const record = await sealVault(open, keysRef.current);
      if (openRef.current !== open) return;
      await writeVault(vault, record);
      recordRef.current = record;
    },
    []
  );

  /** 보관함 쓰기는 차례대로 한다. 실패해도 던지지 않는다(값을 남기지 않는다). */
  const queue = useCallback((task: () => Promise<void>): Promise<boolean> => {
    const run = writesRef.current.then(task).then(
      () => true,
      () => false
    );
    writesRef.current = run;
    return run;
  }, []);

  // 처음 한 번 읽는다.
  useEffect(() => {
    if (!stores) return;
    let cancelled = false;
    void loadKeyMemory(stores).then((loaded) => {
      if (cancelled) return;
      recordRef.current = loaded.record;
      for (const [p, k] of Object.entries(loaded.sessionKeys)) fillKey(p, k);
      setSupport(loaded.support);
      setVaultState(loaded.vaultState);
      setModeState(loaded.mode);
      setStatus("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [fillKey, stores]);

  // 키가 바뀌면 고른 방식대로 저장한다. 잠긴 보관함에는 쓰지 않는다.
  useEffect(() => {
    if (!stores || status !== "ready") return;
    if (mode === "session") writeSessionKeys(stores.session, keys);
    if (mode !== "vault" || !openRef.current) return;
    void queue(resealTask(stores.vault));
  }, [keys, mode, queue, resealTask, status, stores]);

  /** 비동기 보관함 동작을 하나씩만 돌린다. */
  const exclusive = useCallback(
    async (task: () => Promise<VaultResult>): Promise<VaultResult> => {
      if (!stores || status !== "ready" || busyRef.current) return fail("busy");
      busyRef.current = true;
      setBusy(true);
      try {
        return await task();
      } catch {
        return fail("storage_failed");
      } finally {
        busyRef.current = false;
        setBusy(false);
      }
    },
    [status, stores]
  );

  const removeAllKeys = useCallback(() => {
    for (const provider of Object.keys(keysRef.current)) removeKey(provider);
  }, [removeKey]);

  /** "none"이나 "session"으로 바꾼다. 보관함은 지운다(잠겨 있었으면 그 키는 잃는다). */
  const setMode = useCallback(
    (next: "none" | "session") => {
      if (!stores || status !== "ready" || busyRef.current || next === mode) return;
      openRef.current = null;
      recordRef.current = null;
      if (next === "session") writeSessionKeys(stores.session, keysRef.current);
      else clearSessionKeys(stores.session);
      void queue(() => writeKeyMemory(stores.vault, next, null));
      setVaultState("none");
      setModeState(next);
      audit("mode_change", { fromMode: mode, toMode: next });
    },
    [audit, mode, queue, status, stores]
  );

  /** 암호로 보관함을 만들고 지금 메모리의 키를 넣는다. 방식이 "vault"가 된다. */
  const createVault = useCallback(
    (passphrase: string, confirmation: string) =>
      exclusive(async () => {
        if (!support.supported) return fail("unsupported");
        if (vaultState !== "none") return fail("vault_exists");
        const checked = checkNewPassphrase(passphrase, confirmation);
        if (!checked.ok) return checked;
        const open = await createVaultKey(passphrase);
        const record = await sealVault(open, keysRef.current);
        const saved = await queue(() => writeKeyMemory(stores!.vault, "vault", record));
        if (!saved) return fail("storage_failed");
        clearSessionKeys(stores!.session);
        openRef.current = open;
        recordRef.current = record;
        setVaultState("unlocked");
        setModeState("vault");
        if (mode !== "vault") audit("mode_change", { fromMode: mode, toMode: "vault" });
        audit("vault_create");
        return OK;
      }),
    [audit, exclusive, mode, queue, stores, support.supported, vaultState]
  );

  /** 암호로 연다. 메모리에 키가 없던 제공자에만 키를 넣는다. 틀리면 그렇다고만 알린다. */
  const unlock = useCallback(
    (passphrase: string) =>
      exclusive(async () => {
        if (!support.supported) return fail("unsupported");
        if (vaultState === "unreadable") return fail("unreadable");
        if (vaultState !== "locked" || !recordRef.current) return fail("invalid_state");
        const opened = await unsealVault(recordRef.current, passphrase);
        if (!opened.ok) {
          if (opened.error === "wrong_passphrase") audit("unlock_failed");
          return fail(opened.error);
        }
        openRef.current = opened.vault;
        const memory = keysRef.current;
        for (const [provider, key] of keysToFill(memory, opened.keys)) fillKey(provider, key);
        // 잠긴 동안 넣은 키가 있으면 합친 묶음을 다시 암호화해 둔다.
        const merged = { ...opened.keys, ...memory };
        if (!sameKeys(merged, opened.keys)) void queue(resealTask(stores!.vault));
        setVaultState("unlocked");
        audit("unlock");
        return OK;
      }),
    [audit, exclusive, fillKey, queue, resealTask, stores, support.supported, vaultState]
  );

  /** 메모리의 암호화 키와 API 키를 버린다. 그 키를 쓰던 요청은 끊긴다. */
  const lock = useCallback(() => {
    if (busyRef.current || vaultState !== "unlocked") return;
    // 키를 지우기 전에 암호화 키부터 버려, 빈 묶음이 보관함에 쓰이지 않게 한다.
    openRef.current = null;
    setVaultState("locked");
    removeAllKeys();
    audit("lock");
  }, [audit, removeAllKeys, vaultState]);

  /** 지금 암호를 확인한 뒤 새 암호(새 솔트)로 다시 암호화한다. */
  const changePassphrase = useCallback(
    (current: string, next: string, confirmation: string) =>
      exclusive(async () => {
        if (!support.supported) return fail("unsupported");
        if (vaultState !== "unlocked" || !recordRef.current) return fail("invalid_state");
        const checked = checkNewPassphrase(next, confirmation);
        if (!checked.ok) return checked;
        await writesRef.current;
        const verified = await unsealVault(recordRef.current, current);
        if (!verified.ok) return fail(verified.error);
        const open = await createVaultKey(next);
        const record = await sealVault(open, keysRef.current);
        const saved = await queue(() => writeVault(stores!.vault, record));
        if (!saved) return fail("storage_failed");
        openRef.current = open;
        recordRef.current = record;
        audit("passphrase_change");
        return OK;
      }),
    [audit, exclusive, queue, stores, support.supported, vaultState]
  );

  /**
   * 이 브라우저에서 키를 지운다: 보관함, sessionStorage, 메모리의 키. 방식은
   * "none"으로 돌아간다. 암호를 잊었을 때도 이것으로 지우고 키를 다시 넣는다.
   */
  const eraseStoredKeys = useCallback(
    () =>
      exclusive(async () => {
        openRef.current = null;
        recordRef.current = null;
        clearSessionKeys(stores!.session);
        const saved = await queue(() => writeKeyMemory(stores!.vault, "none", null));
        setVaultState("none");
        setModeState("none");
        removeAllKeys();
        audit("erase", { fromMode: mode, toMode: "none" });
        return saved ? OK : fail("storage_failed");
      }),
    [audit, exclusive, mode, queue, removeAllKeys, stores]
  );

  return {
    /** false면 키 기억이 없다(데모 빌드 등). 화면은 설정을 보여 주지 않는다. */
    enabled: Boolean(stores),
    status,
    mode,
    vaultState,
    /** "vault"를 고를 수 있는지. 못 고르면 reason을 보여 준다. */
    vaultSupport: support,
    minPassphraseLength: MIN_PASSPHRASE_LENGTH,
    busy,
    setMode,
    createVault,
    unlock,
    lock,
    changePassphrase,
    eraseStoredKeys,
  };
}
