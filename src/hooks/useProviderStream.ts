"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * 이벤트 스트림 하나를 돌리고 이벤트를 구독자에게 넘긴다.
 * 한 번에 하나만 처리한다. cancel 이후에 도착한 이벤트는 onEvent로 가지 않고,
 * onLateEvent가 있으면 그쪽으로만 간다(끊긴 요청이 마지막에 알려 주는 사용량을
 * 받기 위한 것이다).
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
      onEvent: (event: T) => void,
      onLateEvent?: (event: T) => void
    ) => {
      abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setIsStreaming(true);

      void (async () => {
        try {
          for await (const event of run(controller.signal)) {
            if (!controller.signal.aborted) onEvent(event);
            else if (onLateEvent) onLateEvent(event);
            else break;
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
