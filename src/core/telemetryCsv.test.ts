import { describe, expect, it } from "vitest";
import { csvTextCell, telemetryToCsv, type TelemetryCsvRow } from "./telemetryCsv";

const row = (overrides: Partial<TelemetryCsvRow> = {}): TelemetryCsvRow => ({
  time: "2026-11-28T06:29:40.000Z",
  conversationTitle: "워커 상태 조회",
  provider: "anthropic",
  model: "claude-opus-5-5",
  inputTokens: 1104,
  outputTokens: 55,
  cacheReadTokens: 4096,
  cacheWriteTokens: 0,
  currency: "USD",
  cost: 0.006335,
  ttftMs: 412,
  outcome: "ok",
  usage: "complete",
  ...overrides,
});

/** BOM을 떼고 줄 단위로 나눈다. */
const lines = (csv: string) => csv.slice(1).split("\r\n");

describe("측정 CSV: 형식", () => {
  it("BOM으로 시작하고 CRLF로 줄을 나누며 마지막 줄도 CRLF로 끝난다", () => {
    const csv = telemetryToCsv([row()]);

    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.endsWith("\r\n")).toBe(true);
    expect(csv.slice(1).replace(/\r\n/g, "")).not.toMatch(/[\r\n]/);
  });

  it("머리글은 정해진 열세 개 열이고, 행이 없어도 나온다", () => {
    expect(lines(telemetryToCsv([]))[0]).toBe(
      "시각,대화 제목,제공자,모델,새 입력,출력,캐시 읽기,캐시 쓰기,통화,비용,첫 글자 시간(ms),결과,사용량"
    );
    expect(lines(telemetryToCsv([]))).toHaveLength(2);
  });

  it("한 행을 열 순서대로 쓴다", () => {
    expect(lines(telemetryToCsv([row()]))[1]).toBe(
      "2026-11-28T06:29:40.000Z,워커 상태 조회,anthropic,claude-opus-5-5,1104,55,4096,0,USD,0.006335,412,정상,전체"
    );
  });

  it("오류 행은 결과에 오류라고 쓴다", () => {
    expect(lines(telemetryToCsv([row({ outcome: "error" })]))[1]).toMatch(/,오류,전체$/);
  });

  it("사용량을 알 수 없는 중단 행은 토큰과 비용을 0이 아닌 빈칸으로 둔다", () => {
    const unknown = row({
      outcome: "aborted",
      usage: "unknown",
      inputTokens: null,
      outputTokens: null,
      cacheReadTokens: null,
      cacheWriteTokens: null,
      cost: null,
      ttftMs: null,
    });

    expect(lines(telemetryToCsv([unknown]))[1]).toBe(
      "2026-11-28T06:29:40.000Z,워커 상태 조회,anthropic,claude-opus-5-5,,,,,USD,,,중단,알 수 없음"
    );
  });

  it("알 수 없는 행에 숫자가 실려 와도 내보내지 않는다", () => {
    const line = lines(telemetryToCsv([row({ outcome: "aborted", usage: "unknown" })]))[1];

    expect(line).toContain(",claude-opus-5-5,,,,,USD,,412,중단,알 수 없음");
  });

  it("일부만 받은 중단 행은 받은 값을 쓰고 일부라고 적는다", () => {
    const partial = row({ outcome: "aborted", usage: "partial", outputTokens: 1 });

    expect(lines(telemetryToCsv([partial]))[1]).toMatch(
      /,1104,1,4096,0,USD,0\.006335,412,중단,일부$/
    );
  });

  it("작은 비용도 지수 표기 없이 쓴다", () => {
    const cells = lines(telemetryToCsv([row({ cost: 0.000001 }), row({ cost: 4.5 })]));

    expect(cells[1]).toContain(",USD,0.000001,");
    expect(cells[2]).toContain(",USD,4.5,");
  });
});

describe("측정 CSV: 제목에 든 특수 문자", () => {
  it("따옴표, 쉼표, 줄바꿈이 든 제목은 감싸고 따옴표를 두 번 쓴다", () => {
    const title = '비교 "A, B"\n둘째 줄';
    const csv = telemetryToCsv([row({ conversationTitle: title })]);

    expect(csv).toContain(',"비교 ""A, B""\n둘째 줄",anthropic,');
  });

  it("감싼 셀을 풀면 원래 제목이 그대로 나온다", () => {
    const title = '쉼표, "따옴표"\r\n줄바꿈';
    const cell = csvTextCell(title);

    expect(cell.slice(1, -1).replace(/""/g, '"')).toBe(title);
  });

  it.each(["=SUM(A1:A9)", "+1+1", "-2+3", "@cmd", "\t=1", "\r=1", "  =HYPERLINK(\"x\")"])(
    "수식으로 읽힐 수 있는 제목 %j 앞에 작은따옴표를 붙인다",
    (title) => {
      const cell = csvTextCell(title);
      const unwrapped = cell.startsWith('"') ? cell.slice(1, -1) : cell;

      expect(unwrapped.startsWith("'")).toBe(true);
    }
  );

  it("수식 문자와 쉼표가 함께 있으면 둘 다 처리한다", () => {
    expect(csvTextCell("=1,2")).toBe("\"'=1,2\"");
  });

  it("평범한 제목은 바꾸지 않는다", () => {
    expect(csvTextCell("워커 상태 조회")).toBe("워커 상태 조회");
    expect(csvTextCell("a-b = c")).toBe("a-b = c");
  });
});
