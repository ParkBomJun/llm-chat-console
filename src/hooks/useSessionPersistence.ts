"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createSessionPersister } from "@/storage";
import type { KeyValueStore, LoadResult, SessionSnapshot } from "@/storage";

/**
 * - off: 저장소를 주지 않았다. 메모리로만 동작한다.
 * - loading: 저장된 내용을 읽는 중이다.
 * - ready: 읽기가 끝났다.
 * - unavailable: 저장소를 쓸 수 없다(IndexedDB가 막힌 환경 등). 메모리로만 동작한다.
 */
export type StorageStatus = "off" | "loading" | "ready" | "unavailable";

/** 시작할 때 저장된 내용을 어떻게 했는지 */
export type RestoreOutcome =
  /** 저장된 내용이 없었거나 저장이 꺼져 있었다. */
  | "none"
  | "restored"
  /** 저장 형식의 버전이 달라 읽지 않았다. 빈 상태로 시작했다. */
  | "version_mismatch"
  /** 내용이 깨져 읽지 않았다. 빈 상태로 시작했다. */
  | "corrupt";

/** 상태가 바뀐 뒤 이만큼 모아서 한 번 쓴다. */
export const SAVE_DELAY_MS = 250;

const sameParts = (a: SessionSnapshot | null, b: SessionSnapshot) =>
  a !== null &&
  a.conversations === b.conversations &&
  a.activeConversationId === b.activeConversationId &&
  a.selectedModelId === b.selectedModelId &&
  a.system === b.system &&
  a.telemetry === b.telemetry &&
  a.auditLogs === b.auditLogs &&
  a.keyAuditLogs === b.keyAuditLogs;

interface Options {
  store?: KeyValueStore;
  /** 지금 상태. 바뀌면 저장한다. */
  snapshot: SessionSnapshot;
  /**
   * 읽기가 끝났을 때 한 번 불린다. 여기서 상태를 채운다. 옮기면서 내용을
   * 고쳤으면 true를 돌려준다(그 상태를 한 번 저장한다).
   */
  onLoaded: (result: LoadResult) => boolean;
}

/**
 * 저장소에서 상태를 한 번 불러오고, 그 뒤로 상태가 바뀔 때마다 저장한다.
 * 저장소가 없거나 쓸 수 없으면 아무것도 하지 않는다.
 */
export function useSessionPersistence({ store, snapshot, onLoaded }: Options) {
  const persister = useMemo(
    () => (store ? createSessionPersister(store) : null),
    [store]
  );
  const [status, setStatus] = useState<StorageStatus>(store ? "loading" : "off");
  const [restoreOutcome, setRestoreOutcome] = useState<RestoreOutcome>("none");
  const [persistenceEnabled, setEnabled] = useState(true);
  // 저장된 내용을 지운 횟수. 지운 직후의 빈 상태를 다시 쓰지 않으려고 둔다.
  const [eraseCount, setEraseCount] = useState(0);

  const latestRef = useRef(snapshot);
  const onLoadedRef = useRef(onLoaded);
  const baselineRef = useRef<SessionSnapshot | null>(null);
  const dirtyRef = useRef(false);
  /** 불러오면서 내용을 고쳤으면 true. 그 상태를 한 번 저장한다. */
  const resaveRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    latestRef.current = snapshot;
    onLoadedRef.current = onLoaded;
  });

  useEffect(() => {
    if (!persister) return;
    let cancelled = false;
    void persister.load().then((result) => {
      if (cancelled) return;
      resaveRef.current = onLoadedRef.current(result);
      if (result.status === "unavailable") {
        setStatus("unavailable");
        return;
      }
      setEnabled(result.persistenceEnabled);
      setRestoreOutcome(
        result.status === "ok"
          ? "restored"
          : result.status === "empty"
            ? "none"
            : result.status
      );
      setStatus("ready");
    });
    return () => {
      cancelled = true;
    };
  }, [persister]);

  const cancelPendingSave = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const flush = useCallback(() => {
    if (timerRef.current === null) return;
    cancelPendingSave();
    void persister?.save(latestRef.current);
  }, [cancelPendingSave, persister]);

  // 불러온 직후와 지운 직후의 상태를 기준으로 삼는다. 그 상태는 다시 쓰지 않는다.
  // 다만 불러오면서 고친 것(중단으로 마무리한 응답, 그 요청의 측정 행)이 있으면
  // 한 번 저장해, 다음에 불러올 때 같은 정리를 되풀이하지 않게 한다.
  useEffect(() => {
    baselineRef.current = latestRef.current;
    dirtyRef.current = resaveRef.current;
    resaveRef.current = false;
  }, [status, eraseCount]);

  useEffect(() => {
    if (!persister || status !== "ready" || !persistenceEnabled) return;
    if (!dirtyRef.current && sameParts(baselineRef.current, snapshot)) return;
    dirtyRef.current = true;
    // 이미 예약된 쓰기가 있으면 그때 최신 상태가 함께 나간다.
    timerRef.current ??= setTimeout(() => {
      timerRef.current = null;
      void persister.save(latestRef.current);
    }, SAVE_DELAY_MS);
  }, [persister, persistenceEnabled, snapshot, status]);

  // 탭을 닫거나 떠날 때 아직 쓰지 못한 변경을 내보낸다.
  useEffect(() => {
    if (!persister) return;
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush, persister]);

  /** 저장을 켜거나 끈다. 끄면 저장된 내용도 지운다(화면의 내용은 그대로다). */
  const setPersistenceEnabled = useCallback(
    (enabled: boolean) => {
      if (!persister || status !== "ready") return;
      cancelPendingSave();
      // 다시 켜면 지금 상태를 바로 저장한다.
      dirtyRef.current = enabled;
      setEnabled(enabled);
      void persister.setEnabled(enabled);
    },
    [cancelPendingSave, persister, status]
  );

  /** 저장된 내용을 모두 지운다. 화면의 내용을 비우는 일은 부르는 쪽이 한다. */
  const eraseSaved = useCallback(() => {
    cancelPendingSave();
    setEraseCount((n) => n + 1);
    void persister?.erase();
  }, [cancelPendingSave, persister]);

  return {
    status,
    restoreOutcome,
    persistenceEnabled: status === "ready" && persistenceEnabled,
    setPersistenceEnabled,
    eraseSaved,
  };
}
