"use client";

import type { ProviderErrorCode } from "@/core";
import type { FakeErrorData } from "@/types/console";
import { IconAlertTriangle, IconRotateCcw } from "./Icons";

const ERROR_CATEGORY_LABEL: Record<ProviderErrorCode, string> = {
  auth: "인증·권한 오류",
  rate_limit: "요청 한도 초과",
  overloaded: "제공자 과부하",
  network: "네트워크 연결 오류",
  invalid_request: "잘못된 요청 형식",
  unknown: "미분류 오류",
};

/** errorCode 값(6종)마다 서로 다른 조치 안내 문구 */
export const ERROR_GUIDANCE_BY_CODE: Record<ProviderErrorCode, string> = {
  auth: "API 키가 유효하지 않거나 브라우저 직접 호출 권한이 거부되었습니다. 상단 설정 패널에서 제공자 API 키를 다시 확인하거나 교체해 주세요.",
  rate_limit:
    "단기간 허용된 요청 횟수 또는 토큰 한도에 도달했습니다. 잠시 대기한 뒤 다시 시도하거나 여유 있는 다른 모델로 전환해 주세요.",
  overloaded:
    "제공자 추론 서버 또는 스트림 슬롯에 일시적인 과부하가 발생했습니다. 잠시 후 다시 시도하거나 경량 모델을 선택해 보세요.",
  network:
    "연결을 수립하지 못했거나 스트림 수신 도중 연결이 끊겼습니다. 네트워크 상태를 점검한 뒤 같은 요청을 다시 시도해 주세요.",
  invalid_request:
    "요청 파라미터, 컨텍스트 길이 또는 메시지 형식이 제공자 규격에 맞지 않습니다. 입력 내용이나 시스템 프롬프트를 수정한 뒤 새로 전송해 주세요.",
  unknown:
    "예상하지 못한 제공자 오류가 발생했습니다. 일시적인 서버 장애일 수 있으니 오류 식별자와 상세 내용을 확인한 뒤 다시 시도해 주세요.",
};

interface ErrorNoticeCardProps {
  error: FakeErrorData;
  disabled?: boolean;
  onRetry: () => void;
}

/** 계약의 errorCode, providerCode, retryable 필드를 직접 사용하는 오류 안내 카드 */
export function ErrorNoticeCard({
  error,
  disabled,
  onRetry,
}: ErrorNoticeCardProps) {
  const code: ProviderErrorCode = error.errorCode ?? "unknown";
  const providerCode = error.providerCode;
  const retryable = error.retryable ?? false;
  const categoryLabel = ERROR_CATEGORY_LABEL[code];
  const guidance = ERROR_GUIDANCE_BY_CODE[code];

  return (
    <section
      role="alert"
      aria-label="응답 오류 안내"
      className="mt-3 rounded-md border border-[var(--danger-ink)] bg-[var(--danger-soft)] p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {/* 테두리 상태 배지: 오류 */}
          <span className="inline-flex items-center gap-1 rounded border border-[var(--danger-ink)] bg-[var(--bg-elevated)] px-2 py-0 font-semibold leading-5 text-[var(--danger-ink)]">
            <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
            오류 · {categoryLabel}
          </span>
          <span className="font-semibold text-[var(--fg-primary)]">
            {error.title}
          </span>
        </div>

        {providerCode ? (
          <span
            aria-label="제공자 오류 코드"
            className="rounded bg-[var(--bg-elevated)] px-2 py-0 font-mono text-[11px] font-medium leading-5 text-[var(--danger-ink)]"
          >
            {providerCode}
          </span>
        ) : null}
      </div>

      <p className="mt-2 text-xs font-medium leading-relaxed text-[var(--fg-primary)]">
        {guidance}
      </p>

      {error.detail ? (
        <p className="mt-2 rounded bg-[var(--bg-elevated)] px-3 py-2 text-xs leading-relaxed text-[var(--fg-secondary)]">
          {error.detail}
        </p>
      ) : null}

      {retryable ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onRetry}
            className="inline-flex items-center gap-2 rounded-md bg-[var(--accent-primary)] px-3 py-2 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
          >
            <IconRotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>{error.retried ? "다시 재시도" : "같은 요청 다시 시도"}</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
