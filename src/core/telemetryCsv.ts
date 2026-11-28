/** 내보낼 측정 한 행. 키와 메시지 본문은 들어갈 자리가 없다. */
export interface TelemetryCsvRow {
  /** 시각 */
  time: string;
  conversationTitle: string;
  provider: string;
  model: string;
  /** 새 입력(캐시 읽기와 쓰기를 뺀 값). 알 수 없으면 null */
  inputTokens: number | null;
  outputTokens: number | null;
  cacheReadTokens: number | null;
  cacheWriteTokens: number | null;
  currency: string;
  cost: number | null;
  /** 첫 글자 도달 시간(ms). 첫 글자가 오지 않았으면 null */
  ttftMs: number | null;
  /** aborted: 끝나기 전에 끊긴 요청 */
  outcome: "ok" | "error" | "aborted";
  /**
   * 사용량을 얼마나 받았는지.
   * - complete: 제공자가 준 값 그대로
   * - partial: 끊기기 전에 받은 데까지(실제는 더 많을 수 있다)
   * - unknown: 받지 못했다. 토큰과 비용은 null이어야 하고 빈칸으로 나간다.
   */
  usage: "complete" | "partial" | "unknown";
}

export const TELEMETRY_CSV_HEADER = [
  "시각",
  "대화 제목",
  "제공자",
  "모델",
  "새 입력",
  "출력",
  "캐시 읽기",
  "캐시 쓰기",
  "통화",
  "비용",
  "첫 글자 시간(ms)",
  "결과",
  "사용량",
] as const;

const OUTCOME_LABEL = { ok: "정상", error: "오류", aborted: "중단" } as const;
const USAGE_LABEL = {
  complete: "전체",
  partial: "일부",
  unknown: "알 수 없음",
} as const;

/** 엑셀이 UTF-8로 읽게 하는 표시(BOM). 없으면 한글이 깨진다. */
const BOM = "﻿";
/** 스프레드시트가 수식으로 해석하는 첫 글자 */
const FORMULA_START = /^[=+\-@\t\r]/;

/**
 * 글자 셀 하나를 CSV에 넣을 수 있게 바꾼다.
 * - 수식으로 해석될 수 있는 글자(=, +, -, @, 탭, CR)로 시작하면 앞에 작은따옴표를
 *   붙여 글자로 읽히게 한다. 앞쪽 공백 뒤에 그런 글자가 와도 같다.
 * - 따옴표, 쉼표, 줄바꿈이 있으면 따옴표로 감싸고 안의 따옴표는 두 번 쓴다.
 */
export function csvTextCell(value: string): string {
  const safe = FORMULA_START.test(value.trimStart()) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * 숫자 셀. 지수 표기 없이 쓴다. 알 수 없는 값(null)이나 유한하지 않은 수는
 * 0이 아니라 빈칸으로 둔다. 스프레드시트의 합계는 빈칸을 건너뛴다.
 */
function csvNumberCell(value: number | null, fractionDigits = 0): string {
  if (value === null || !Number.isFinite(value)) return "";
  const fixed = value.toFixed(fractionDigits);
  return fractionDigits > 0 ? fixed.replace(/\.?0+$/, "") : fixed;
}

/**
 * 측정 행을 CSV 문자열로 만든다(RFC 4180: 쉼표 구분, CRLF 줄바꿈).
 * 맨 앞에 BOM을 두어 엑셀에서 한글이 깨지지 않게 한다. 행이 없어도 머리글은 나온다.
 * 사용량을 알 수 없는 행은 토큰과 비용이 빈칸이고 "사용량" 열이 "알 수 없음"이다.
 */
export function telemetryToCsv(rows: readonly TelemetryCsvRow[]): string {
  const lines = [TELEMETRY_CSV_HEADER.join(",")];
  for (const row of rows) {
    // 알 수 없는 행에 숫자가 실려 와도 내보내지 않는다.
    const known = row.usage !== "unknown";
    const tokens = (value: number | null) => csvNumberCell(known ? value : null);
    lines.push(
      [
        csvTextCell(row.time),
        csvTextCell(row.conversationTitle),
        csvTextCell(row.provider),
        csvTextCell(row.model),
        tokens(row.inputTokens),
        tokens(row.outputTokens),
        tokens(row.cacheReadTokens),
        tokens(row.cacheWriteTokens),
        csvTextCell(row.currency),
        csvNumberCell(known ? row.cost : null, 6),
        csvNumberCell(row.ttftMs),
        OUTCOME_LABEL[row.outcome],
        USAGE_LABEL[row.usage],
      ].join(",")
    );
  }
  return BOM + lines.join("\r\n") + "\r\n";
}
