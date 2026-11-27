import Anthropic from "@anthropic-ai/sdk";
import type { ProviderError, ProviderErrorCode } from "../types";

const SUMMARY: Record<ProviderErrorCode, string> = {
  auth: "API 키 인증에 실패했습니다",
  rate_limit: "요청 한도를 초과했습니다",
  overloaded: "제공자가 과부하 상태입니다",
  network: "제공자와의 연결이 끊겼습니다",
  invalid_request: "요청이 거부되었습니다",
  unknown: "알 수 없는 오류가 발생했습니다",
};

/** 응답 본문의 error.type으로 분류한다. 스트림 도중 오류에는 상태 코드가 없다. */
function codeFromType(type: string | null): ProviderErrorCode | null {
  switch (type) {
    case "authentication_error":
    case "permission_error":
      return "auth";
    case "rate_limit_error":
      return "rate_limit";
    case "overloaded_error":
      return "overloaded";
    case "invalid_request_error":
    case "not_found_error":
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
    case 529:
      return "overloaded";
    case 400:
    case 404:
    case 413:
    case 422:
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

/**
 * SDK가 던진 오류를 계약의 오류로 바꾼다.
 * detail에는 API가 돌려준 설명만 담고, 혹시 키가 섞여 있으면 가린다.
 */
export function toProviderError(error: unknown, apiKey: string): ProviderError {
  const scrub = (text: string | null | undefined) =>
    text ? text.split(apiKey).join("[redacted]") : undefined;

  // 연결 실패와 시간 초과. APIError의 하위 클래스라 먼저 검사한다.
  if (error instanceof Anthropic.APIConnectionError) {
    return build("network", true, "connection_error");
  }

  if (error instanceof Anthropic.APIError) {
    const status: number | undefined = error.status;
    const code = codeFromType(error.type) ?? codeFromStatus(status);
    const retryable =
      code === "rate_limit" ||
      code === "overloaded" ||
      (code === "unknown" && status !== undefined && status >= 500);
    const providerCode =
      error.type ?? (status !== undefined ? `http_${status}` : undefined);
    return build(code, retryable, providerCode, scrub(error.apiMessage));
  }

  // 응답 본문을 읽는 도중 연결이 끊기면 fetch가 TypeError를 내고,
  // SDK는 이를 cause에 담은 AnthropicError로 감싸서 던진다.
  const cause = error instanceof Anthropic.AnthropicError ? error.cause : error;
  if (cause instanceof TypeError) {
    return build("network", true, "connection_error");
  }

  return build("unknown", false);
}
