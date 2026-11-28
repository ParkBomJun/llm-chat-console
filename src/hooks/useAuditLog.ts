"use client";

import { useCallback, useState } from "react";
import type { AuditLogEntry, KeyAuditEntry } from "@/types/console";

/**
 * 감사 로그. 최신 항목이 앞에 온다.
 * - logs: 도구 승인·거절과 자동 실행
 * - keyLogs: 키 기억 방식과 보관함에 한 일(키와 암호는 남기지 않는다)
 */
export function useAuditLog() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [keyLogs, setKeyLogs] = useState<KeyAuditEntry[]>([]);

  const add = useCallback((entry: AuditLogEntry) => {
    setLogs((prev) => [entry, ...prev]);
  }, []);

  const addKey = useCallback((entry: KeyAuditEntry) => {
    setKeyLogs((prev) => [entry, ...prev]);
  }, []);

  const clear = useCallback(() => {
    setLogs([]);
    setKeyLogs([]);
  }, []);

  /** 저장된 기록으로 통째로 바꾼다. */
  const replace = useCallback(
    (next: AuditLogEntry[], nextKeyLogs: KeyAuditEntry[] = []) => {
      setLogs(next);
      setKeyLogs(nextKeyLogs);
    },
    []
  );

  return { logs, keyLogs, add, addKey, clear, replace };
}
