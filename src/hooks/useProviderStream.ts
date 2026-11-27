"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { ChatRequest, ProviderAdapter, ProviderEvent } from "@/core";

/**
 * 어댑터 스트림 하나를 돌리고 이벤트를 구독자에게 넘긴다.
 * 한 번에 한 요청만 처리하며, cancel 이후에 도착한 이벤트는 버린다.
 */
export function useProviderStream() {
  const [isStreaming, setIsStreaming] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);

  const abort = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
  }, []);

  useEffect(() => abort, [abort]);

  const cancel = useCallback(() => {
    abort();
    setIsStreaming(false);
  }, [abort]);

  const start = useCallback(
    (
      adapter: ProviderAdapter,
      request: Omit<ChatRequest, "signal">,
      onEvent: (event: ProviderEvent) => void
    ) => {
      abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsStreaming(true);

      void (async () => {
        try {
          const events = adapter.stream({ ...request, signal: controller.signal });
          for await (const event of events) {
            if (controller.signal.aborted) break;
            onEvent(event);
          }
        } finally {
          if (controllerRef.current === controller) {
            controllerRef.current = null;
            setIsStreaming(false);
          }
        }
      })();
    },
    [abort]
  );

  return { isStreaming, start, cancel };
}
