/** 내보낼 측정 한 행. 키와 메시지 본문은 들어갈 자리가 없다. */
export interface TelemetryCsvRow {
  /** 시각 */
  time: string;
  conversationTitle: string;
  provider: string;
  model: string;
  /** 새 입력(캐시 읽기와 쓰기를 뺀 값) */
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  currency: string;
  cost: number;
  /** 첫 글자 도달 시간(ms) */
  ttftMs: number;
  outcome: "ok" | "error";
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
] as const;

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

/** 숫자 셀. 지수 표기 없이 쓰고, 유한한 수가 아니면 빈칸으로 둔다. */
function csvNumberCell(value: number, fractionDigits = 0): string {
  if (!Number.isFinite(value)) return "";
  const fixed = value.toFixed(fractionDigits);
  return fractionDigits > 0 ? fixed.replace(/\.?0+$/, "") : fixed;
}

/**
 * 측정 행을 CSV 문자열로 만든다(RFC 4180: 쉼표 구분, CRLF 줄바꿈).
 * 맨 앞에 BOM을 두어 엑셀에서 한글이 깨지지 않게 한다. 행이 없어도 머리글은 나온다.
 */
export function telemetryToCsv(rows: readonly TelemetryCsvRow[]): string {
  const lines = [TELEMETRY_CSV_HEADER.join(",")];
  for (const row of rows) {
    lines.push(
      [
        csvTextCell(row.time),
        csvTextCell(row.conversationTitle),
        csvTextCell(row.provider),
        csvTextCell(row.model),
        csvNumberCell(row.inputTokens),
        csvNumberCell(row.outputTokens),
        csvNumberCell(row.cacheReadTokens),
        csvNumberCell(row.cacheWriteTokens),
        csvTextCell(row.currency),
        csvNumberCell(row.cost, 6),
        csvNumberCell(row.ttftMs),
        row.outcome === "ok" ? "정상" : "오류",
      ].join(",")
    );
  }
  return BOM + lines.join("\r\n") + "\r\n";
}
