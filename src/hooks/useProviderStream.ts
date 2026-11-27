"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 이벤트 스트림 하나를 돌리고 이벤트를 구독자에게 넘긴다.
 * 한 번에 하나만 처리하며, cancel 이후에 도착한 이벤트는 버린다.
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
    <T,>(
      run: (signal: AbortSignal) => AsyncIterable<T>,
      onEvent: (event: T) => void
    ) => {
      abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsStreaming(true);

      void (async () => {
        try {
          for await (const event of run(controller.signal)) {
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
