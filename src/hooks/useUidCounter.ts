"use client";

import { useCallback, useRef } from "react";

/** 대화, 메시지, 측정, 감사 기록이 함께 쓰는 일련번호 */
export function useUidCounter(start = 500) {
  const counterRef = useRef<number>(start);

  const nextUid = useCallback((prefix: string) => {
    counterRef.current += 1;
    return `${prefix}-${counterRef.current}`;
  }, []);

  /** 번호를 올리지 않고 마지막으로 발급한 값을 본다. */
  const peekUid = useCallback(() => counterRef.current, []);

  return { nextUid, peekUid };
}
