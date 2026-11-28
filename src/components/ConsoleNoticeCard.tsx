"use client";

import { getProviderInfo } from "@/core";
import type { ChatMessage } from "@/types/console";
import { IconAlertTriangle, IconKey } from "./Icons";

interface ConsoleNoticeCardProps {
  msg: ChatMessage;
  onOpenSettings?: () => void;
}

/**
 * 모델 답변이 아닌 콘솔 전용 안내 카드 (반복 한도 도달, 키 미설정으로 인한 승인 보류 안내).
 * 일반 말풍선과 분리된 1px 강조 카드로 표시한다.
 */
export function ConsoleNoticeCard({
  msg,
  onOpenSettings,
}: ConsoleNoticeCardProps) {
  if (msg.loopStop) {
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

  if (msg.keyRequired) {
    const providerName = getProviderInfo(msg.keyRequired.provider).name;
    return (
      <section
        role="status"
        aria-label="API 키 재입력 안내 카드"
        className="rounded-md border border-[var(--amber-ink)] bg-[var(--amber-soft)] p-3 text-xs"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 font-bold text-[var(--amber-ink)]">
            <IconKey className="h-4 w-4 shrink-0" />
            <span>{providerName} API 키 재입력 필요</span>
          </span>
          <span className="text-[11px] font-medium text-[var(--amber-ink)]">
            콘솔 안내
          </span>
        </div>
        <p className="mt-2 leading-relaxed text-[var(--fg-primary)]">
          이 승인 요청은 <strong>{providerName}</strong> 모델이 보낸 호출인데, 현재{" "}
          {providerName} API 키가 없어 결정을 처리하지 못했습니다. 설정에서 키를
          다시 넣은 뒤 승인 또는 거절을 선택해 주세요. 결정은 아직 기록되지
          않았습니다.
        </p>
        {onOpenSettings ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border-card)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-semibold text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
            >
              <IconKey className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
              <span>{providerName} 키 설정 열기</span>
            </button>
          </div>
        ) : null}
      </section>
    );
  }

  return null;
}
