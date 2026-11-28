"use client";

import { useCallback } from "react";
import type { InterruptReason } from "@/types/console";
import { providerOf } from "./sessionNotices";
import type { useProviderAccess } from "./useProviderAccess";
import type { useToolTurns } from "./useToolTurns";

/**
 * 키를 넣거나 바꾸거나 지우는 함수를 만든다(null이나 빈 문자열이면 지운다).
 *
 * 키가 달라지면 예전 키로는 더 요청이 나가지 않게 한다. 턴은 시작할 때 만든
 * 어댑터(그때의 키)를 끝까지 쓰므로, 그대로 두면 지운 키로 다음 요청이 나간다.
 * - 그 제공자의 모델로 받던 응답은 중단으로 마무리한다(요청도 끊는다).
 * - 메모리에 있던 그 제공자의 턴을 버린다. 승인 대기 중이던 호출은 대기 상태로
 *   남고, 결정할 때 대화 기록에서 턴을 되살린다. 새 키가 있으면 그 키로 이어
 *   가고, 없으면 "키 다시 입력" 안내로 넘어간다.
 * 같은 키를 다시 넣거나 다른 제공자의 키를 바꾸는 것은 영향을 주지 않는다.
 */
export function useProviderKeyGuard(
  access: ReturnType<typeof useProviderAccess>,
  turns: ReturnType<typeof useToolTurns>,
  cancelActiveStream: (reason: InterruptReason) => void
) {
  return useCallback(
    (provider: string, key: string | null) => {
      if (access.wouldChangeKey(provider, key)) {
        const usesProvider = (modelId: string) =>
          providerOf(modelId) === provider;
        const active = turns.activeModelId();
        if (active && usesProvider(active)) cancelActiveStream("key_change");
        turns.forgetModels(usesProvider);
      }
      access.setProviderKey(provider, key);
    },
    [access, cancelActiveStream, turns]
  );
}
