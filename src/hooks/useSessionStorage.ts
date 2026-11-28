"use client";

import { useCallback, useMemo } from "react";
import type { KeyValueStore, LoadResult, SessionSnapshot } from "@/storage";
import { highestUid, settleRestoredConversations } from "./settleRestored";
import { abortedEntriesForReload } from "./telemetryEntries";
import { formatNowTime } from "./time";
import type { useAuditLog } from "./useAuditLog";
import type { useConversations } from "./useConversations";
import type { useProviderAccess } from "./useProviderAccess";
import { useSessionPersistence } from "./useSessionPersistence";
import type { useTelemetry } from "./useTelemetry";

interface SessionStorageDeps {
  store?: KeyValueStore;
  conv: ReturnType<typeof useConversations>;
  telemetry: ReturnType<typeof useTelemetry>;
  audit: ReturnType<typeof useAuditLog>;
  access: ReturnType<typeof useProviderAccess>;
  ensureUidAbove: (n: number) => void;
  /** 진행 중인 스트림과 도구 루프를 버린다. */
  resetRuntime: () => void;
}

/**
 * 대화, 측정, 감사 로그, 시스템 프롬프트를 저장소와 잇는다.
 * API 키는 스냅숏에 넣지 않는다. 키는 useProviderAccess의 상태에만 있다.
 */
export function useSessionStorage(deps: SessionStorageDeps) {
  const { store, conv, telemetry, audit, access, ensureUidAbove, resetRuntime } =
    deps;

  const snapshot = useMemo<SessionSnapshot>(
    () => ({
      conversations: conv.conversations,
      activeConversationId: conv.activeConversationId,
      selectedModelId: conv.selectedModelId,
      system: access.system,
      telemetry: telemetry.entries,
      auditLogs: audit.logs,
      keyAuditLogs: audit.keyLogs,
    }),
    [
      access.system,
      audit.keyLogs,
      audit.logs,
      conv.activeConversationId,
      conv.conversations,
      conv.selectedModelId,
      telemetry.entries,
    ]
  );

  /** 불러온 내용을 화면 상태로 옮긴다. 옮기면서 고친 것이 있으면 true */
  const onLoaded = (result: LoadResult): boolean => {
    if (result.status === "version_mismatch" || result.status === "corrupt") {
      // 읽을 수 없는 내용. 빈 상태 그대로 시작한다.
      return false;
    }
    if (result.status !== "ok" || !result.persistenceEnabled) {
      // 저장된 것이 없다. 처음 방문했을 때처럼 예시 대화로 시작한다.
      conv.restoreDefaults();
      telemetry.restoreDefaults();
      return false;
    }
    const saved = result.snapshot;
    // 새로 고치던 시점에 진행 중이던 응답과 도구 호출을 정리한다.
    const conversations = settleRestoredConversations(
      saved.conversations,
      formatNowTime()
    );
    ensureUidAbove(
      highestUid([
        ...conversations.flatMap((c) => [c.id, ...c.messages.map((m) => m.id)]),
        ...saved.telemetry.map((t) => t.id),
        ...saved.auditLogs.map((a) => a.id),
        ...saved.keyAuditLogs.map((a) => a.id),
      ])
    );
    conv.hydrate({
      conversations,
      activeConversationId: saved.activeConversationId,
      selectedModelId: saved.selectedModelId,
    });
    // 받던 중에 끊긴 요청도 측정 행을 남긴다. 사용량은 알 수 없다.
    const abortedRows = abortedEntriesForReload(
      saved.conversations,
      saved.telemetry,
      formatNowTime(),
      new Date().toISOString()
    );
    telemetry.replace([...saved.telemetry, ...abortedRows]);
    audit.replace(saved.auditLogs, saved.keyAuditLogs);
    access.setSystem(saved.system);
    return (
      abortedRows.length > 0 ||
      conversations.some((c, i) => c !== saved.conversations[i])
    );
  };

  const persistence = useSessionPersistence({ store, snapshot, onLoaded });
  const { eraseSaved } = persistence;

  /**
   * 전체 삭제. 저장소에 있는 내용을 모두 지우고, 화면의 대화, 측정, 감사 로그,
   * 시스템 프롬프트도 비운다. 키와 저장 설정은 그대로 둔다.
   */
  const eraseAll = useCallback(() => {
    resetRuntime();
    conv.clearAll();
    telemetry.clear();
    audit.clear();
    access.setSystem("");
    eraseSaved();
  }, [access, audit, conv, eraseSaved, resetRuntime, telemetry]);

  return {
    status: persistence.status,
    restoreOutcome: persistence.restoreOutcome,
    persistenceEnabled: persistence.persistenceEnabled,
    setPersistenceEnabled: persistence.setPersistenceEnabled,
    eraseAll,
  };
}
