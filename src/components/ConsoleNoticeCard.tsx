"use client";

import type { ChatMessage } from "@/types/console";
import { IconAlertTriangle } from "./Icons";

interface ConsoleNoticeCardProps {
  msg: ChatMessage;
}

/**
 * 모델 답변이 아닌 콘솔 전용 안내 카드 (도구 반복 한도 도달).
 * 키 재입력 안내는 중복을 피하기 위해 승인 카드 내부와 입력창 상단 한 줄에만 표시한다.
 */
export function ConsoleNoticeCard({ msg }: ConsoleNoticeCardProps) {
  if (!msg.loopStop) {
    return null;
  }

  return (
    <section
      role="status"
      aria-label="도구 반복 한도 안내 카드"
      className="rounded-md border border-[var(--amber-ink)] bg-[var(--amber-soft)] p-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 font-bold text-[var(--amber-ink)]">
          <IconAlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            도구 반복 한도 도달 (
            <span className="font-tabular">{msg.loopStop.requestCount}</span> /
            최대 <span className="font-tabular">{msg.loopStop.maxRequests}</span>
            회)
          </span>
        </span>
        <span className="text-[11px] font-medium text-[var(--amber-ink)]">
          콘솔 한도 안내
        </span>
      </div>
      <p className="mt-2 leading-relaxed text-[var(--fg-primary)]">
        메시지 하나당 허용된 최대 도구 루프 횟수(
        <span className="font-tabular">{msg.loopStop.maxRequests}</span>회)에
        도달해 자동 반복을 멈췄습니다. 마지막 응답에서 요청된 도구는{" "}
        <strong>실행 안 함(한도)</strong>으로 처리되었으며, 계속 진행하려면 새
        메시지를 보내 주세요.
      </p>
    </section>
  );
}
