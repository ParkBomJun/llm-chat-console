"use client";

import type { ProviderErrorCode } from "@/core";
import type { FakeErrorData } from "@/types/console";
import { IconAlertTriangle, IconRotateCcw } from "./Icons";

interface ExtendedErrorFields {
  errorCode?: ProviderErrorCode;
  providerCode?: string;
  retryable?: boolean;
}

const KNOWN_CODES: ReadonlySet<string> = new Set<ProviderErrorCode>([
  "auth",
  "rate_limit",
  "overloaded",
  "network",
  "invalid_request",
  "unknown",
]);

const ERROR_CATEGORY_LABEL: Record<ProviderErrorCode, string> = {
  auth: "인증·권한 오류",
  rate_limit: "요청 한도 초과",
  overloaded: "제공자 과부하",
  network: "네트워크 연결 오류",
  invalid_request: "잘못된 요청 형식",
  unknown: "미분류 오류",
};

/** code 값(6종)마다 서로 다른 조치 안내 문구 */
export const ERROR_GUIDANCE_BY_CODE: Record<ProviderErrorCode, string> = {
  auth: "API 키가 유효하지 않거나 브라우저 직접 호출(CORS) 권한이 거부되었습니다. 상단 설정 패널에서 제공자 API 키를 다시 확인하거나 교체해 주세요.",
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

export interface ClassifiedError {
  code: ProviderErrorCode;
  providerCode?: string;
  retryable: boolean;
}

/**
 * 현재 FakeErrorData(code에 providerCode ?? code 저장) 및 향후 확장 필드를 모두 지원하여
 * 정규화된 ProviderErrorCode, providerCode 배지 값, 재시도 가능 여부를 판별한다.
 */
export function classifyErrorData(err: FakeErrorData): ClassifiedError {
  const ext = err as FakeErrorData & ExtendedErrorFields;
  const raw = err.code.trim();
  const lower = raw.toLowerCase();

  let code: ProviderErrorCode;
  if (ext.errorCode && KNOWN_CODES.has(ext.errorCode)) {
    code = ext.errorCode;
  } else if (KNOWN_CODES.has(raw)) {
    code = raw as ProviderErrorCode;
  } else if (
    lower === "authentication_error" ||
    lower === "permission_error" ||
    lower === "http_401" ||
    lower === "http_403" ||
    err.title.includes("인증")
  ) {
    code = "auth";
  } else if (
    lower === "rate_limit_error" ||
    lower === "http_429" ||
    err.title.includes("한도를 초과")
  ) {
    code = "rate_limit";
  } else if (
    lower === "overloaded_error" ||
    lower === "http_529" ||
    raw === "ERR_MOCK_STREAM_INTERRUPTED" ||
    err.title.includes("과부하") ||
    err.title.includes("지연 한도 초과")
  ) {
    code = "overloaded";
  } else if (
    lower === "connection_error" ||
    lower === "stream_incomplete" ||
    err.title.includes("연결이 끊겼")
  ) {
    code = "network";
  } else if (
    lower === "invalid_request_error" ||
    lower === "not_found_error" ||
    lower === "http_400" ||
    lower === "http_404" ||
    lower === "http_413" ||
    lower === "http_422" ||
    err.title.includes("요청이 거부")
  ) {
    code = "invalid_request";
  } else {
    code = "unknown";
  }

  const providerCode =
    ext.providerCode ?? (!KNOWN_CODES.has(raw) && raw.length > 0 ? raw : undefined);

  const defaultRetryable =
    code === "rate_limit" ||
    code === "overloaded" ||
    code === "network" ||
    (code === "unknown" && !/^http_4\d\d$/i.test(providerCode ?? ""));

  return {
    code,
    providerCode,
    retryable: ext.retryable ?? defaultRetryable,
  };
}

interface ErrorNoticeCardProps {
  error: FakeErrorData;
  disabled?: boolean;
  onRetry: () => void;
}

/** 제공자 오류 및 시뮬레이션 오류 표시 카드 */
export function ErrorNoticeCard({
  error,
  disabled,
  onRetry,
}: ErrorNoticeCardProps) {
  const { code, providerCode, retryable } = classifyErrorData(error);
  const categoryLabel = ERROR_CATEGORY_LABEL[code];
  const guidance = ERROR_GUIDANCE_BY_CODE[code];

  return (
    <section
      role="alert"
      aria-label="응답 오류 안내"
      className="mt-2 rounded-md border-2 border-double border-[var(--danger-ink)] bg-[var(--danger-soft)] p-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--danger-ink)]">
          <IconAlertTriangle className="h-4 w-4 shrink-0" />
          <span>
            {categoryLabel} ({code}) · {error.title}
          </span>
        </span>

        {providerCode ? (
          <span
            aria-label="제공자 오류 코드"
            className="rounded-[3px] border border-[var(--danger-ink)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--danger-ink)]"
          >
            {providerCode}
          </span>
        ) : null}
      </div>

      <p className="mt-2 text-xs font-medium leading-relaxed text-[var(--fg-primary)]">
        {guidance}
      </p>

      {error.detail ? (
        <p className="mt-1.5 rounded-[4px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[11px] leading-relaxed text-[var(--fg-secondary)]">
          {error.detail}
        </p>
      ) : null}

      {retryable ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] disabled:opacity-50 cursor-pointer"
          >
            <IconRotateCcw className="h-3.5 w-3.5 shrink-0" />
            <span>{error.retried ? "다시 재시도" : "같은 요청 다시 시도"}</span>
          </button>
        </div>
      ) : null}
    </section>
  );
}
