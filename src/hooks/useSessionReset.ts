"use client";

import { useCallback } from "react";
import type { useAuditLog } from "./useAuditLog";
import type { useConversations } from "./useConversations";
import type { useTelemetry } from "./useTelemetry";

interface SessionResetDeps {
  conv: ReturnType<typeof useConversations>;
  telemetry: ReturnType<typeof useTelemetry>;
  audit: ReturnType<typeof useAuditLog>;
  /** 진행 중인 스트림과 도구 루프를 버린다. */
  resetRuntime: () => void;
}

/**
 * 화면의 내용을 통째로 바꾸는 두 동작.
 * 둘 다 진행 중이던 요청을 끊고 측정 기록을 새로 놓으므로, 그때 끊긴 요청의
 * 측정 행은 남지 않는다.
 */
export function useSessionReset(deps: SessionResetDeps) {
  const { conv, telemetry, audit, resetRuntime } = deps;

  /** 대화, 측정, 감사 로그를 모두 비운다. */
  const clearAll = useCallback(() => {
    resetRuntime();
    conv.clearAll();
    telemetry.clear();
    audit.clear();
  }, [audit, conv, resetRuntime, telemetry]);

  /** 초기 예시 대화와 측정 기록으로 되돌린다. */
  const restoreDefaults = useCallback(() => {
    resetRuntime();
    conv.restoreDefaults();
    telemetry.restoreDefaults();
    audit.clear();
  }, [audit, conv, resetRuntime, telemetry]);

  return { clearAll, restoreDefaults };
}
