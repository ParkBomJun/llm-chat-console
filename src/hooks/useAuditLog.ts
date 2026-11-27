"use client";

import { useCallback, useState } from "react";
import type { AuditLogEntry } from "@/types/console";

/** 도구 승인·거절 감사 로그. 최신 항목이 앞에 온다. */
export function useAuditLog() {
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  const add = useCallback((entry: AuditLogEntry) => {
    setLogs((prev) => [entry, ...prev]);
  }, []);

  const clear = useCallback(() => setLogs([]), []);

  return { logs, add, clear };
}
