import type { ProviderError, ProviderErrorCode } from "../types";

const SUMMARY: Record<ProviderErrorCode, string> = {
  auth: "API 키 인증에 실패했습니다",
  rate_limit: "요청 한도를 초과했습니다",
  overloaded: "제공자가 과부하 상태입니다",
  network: "제공자와의 연결이 끊겼습니다",
  invalid_request: "요청이 거부되었습니다",
  unknown: "알 수 없는 오류가 발생했습니다",
};

/** 오류 본문의 code(snake_case)로 분류한다. 스트림 안의 오류에는 상태 코드가 없다. */
function codeFromApiCode(code: string | undefined): ProviderErrorCode | null {
  switch (code) {
    case "authentication":
    case "permission_denied":
      return "auth";
    case "rate_limit_exceeded":
    case "quota_exceeded":
    case "too_many_requests":
      return "rate_limit";
    case "service_unavailable":
      return "overloaded";
    case "invalid_request":
    case "failed_precondition":
    case "parameter_unknown":
    case "out_of_range":
    case "not_found":
    case "model_not_found":
      return "invalid_request";
    default:
      return null;
  }
}

function codeFromStatus(status: number | undefined): ProviderErrorCode {
  switch (status) {
    case 401:
    case 403:
      return "auth";
    case 429:
      return "rate_limit";
    case 503:
      return "overloaded";
    case 400:
    case 404:
    case 416:
      return "invalid_request";
    default:
      return "unknown";
  }
}

function build(
  code: ProviderErrorCode,
  retryable: boolean,
  providerCode?: string,
  detail?: string
): ProviderError {
  return {
    code,
    message: SUMMARY[code],
    retryable,
    ...(providerCode ? { providerCode } : {}),
    ...(detail ? { detail } : {}),
  };
}

/** 응답이 끝나기 전에 연결이 닫혔을 때 */
export function connectionLostError(): ProviderError {
  return build("network", true, "stream_incomplete");
}

/** 오류 본문 `{ code, message }`와 상태 코드를 계약의 오류로 바꾼다. */
export function fromApiError(
  body: { code?: unknown; message?: unknown } | undefined,
  status: number | undefined,
  apiKey: string
): ProviderError {
  const apiCode = typeof body?.code === "string" ? body.code : undefined;
  const message = typeof body?.message === "string" ? body.message : undefined;
  const code = codeFromApiCode(apiCode) ?? codeFromStatus(status);
  const retryable =
    code === "rate_limit" ||
    code === "overloaded" ||
    (code === "unknown" &&
      (apiCode === "api_error" ||
        apiCode === "deadline_exceeded" ||
        apiCode === "gateway_timeout" ||
        (status !== undefined && status >= 500)));
  const providerCode =
    apiCode ?? (status !== undefined ? `http_${status}` : undefined);
  // 혹시 설명에 키가 섞여 있으면 가린다.
  const detail = message?.split(apiKey).join("[redacted]");
  return build(code, retryable, providerCode, detail);
}

interface SdkHttpError {
  status?: unknown;
  error?: { error?: { code?: unknown; message?: unknown } };
  cause?: unknown;
  name?: unknown;
}

/**
 * SDK가 던진 오류를 계약의 오류로 바꾼다.
 * SDK가 오류 클래스를 내보내지 않으므로 모양으로 구분한다. 상태 코드가 있으면
 * API가 돌려준 오류고, 없으면 연결 실패나 응답 도중 끊김이다.
 */
export function toProviderError(error: unknown, apiKey: string): ProviderError {
  const e = (typeof error === "object" && error !== null ? error : {}) as SdkHttpError;
  if (typeof e.status === "number") {
    return fromApiError(e.error?.error, e.status, apiKey);
  }
  const isConnectionFailure =
    error instanceof TypeError ||
    e.cause instanceof TypeError ||
    (typeof e.name === "string" && /connection|timeout/i.test(e.name));
  return isConnectionFailure
    ? build("network", true, "connection_error")
    : build("unknown", false);
}
