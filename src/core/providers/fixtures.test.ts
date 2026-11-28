import { mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { fixture, normalizeEol, readFixtureFile } from "./anthropic.testkit";
import { geminiFixture } from "./gemini.testkit";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "__fixtures__");
const names = (provider: string) =>
  readdirSync(join(FIXTURES, provider)).filter((n) => /\.(sse|json)$/.test(n));

describe("고정 응답 읽기: 줄 끝", () => {
  it("CRLF와 CR만 있는 줄 끝을 LF로 바꾸고, LF는 그대로 둔다", () => {
    expect(normalizeEol("a\r\n\r\nb\rc\nd")).toBe("a\n\nb\nc\nd");
  });

  it("CRLF로 받아진 파일도 LF로 받아진 파일과 같은 글자로 읽힌다", () => {
    const dir = mkdtempSync(join(tmpdir(), "fixture-eol-"));
    try {
      const lf = fixture("text.sse");
      const path = join(dir, "text.sse");
      writeFileSync(path, lf.replace(/\n/g, "\r\n"));

      const read = readFixtureFile(path);

      expect(read).toBe(lf);
      // 빈 줄로 이벤트를 나눌 수 있다.
      expect(read.split("\n\n").length).toBeGreaterThan(4);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("읽어 온 고정 응답에는 CR이 없다", () => {
    for (const name of names("anthropic")) expect(fixture(name)).not.toContain("\r");
    for (const name of names("gemini")) expect(geminiFixture(name)).not.toContain("\r");
  });
});
