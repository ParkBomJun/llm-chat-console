import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkDemoBundle, FORBIDDEN } from "./check-bundle.mjs";

const dirs = [];
function bundle(files) {
  const dir = mkdtempSync(join(tmpdir(), "demo-bundle-"));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("데모 번들 검사", () => {
  it("제공자 주소와 SDK 표식이 없는 결과물은 통과한다", () => {
    const dir = bundle({
      "index.html": "<html>mock only</html>",
      "_next/static/chunks/a.js": "console.log('mock')",
    });

    expect(checkDemoBundle(dir)).toEqual([]);
  });

  it.each(FORBIDDEN)("$label($text)이 든 파일을 찾아 파일 이름을 알린다", ({ label, text }) => {
    const dir = bundle({
      "index.html": "<html></html>",
      "_next/static/chunks/deep/b.js": `fetch("https://${text}/v1")`,
    });

    const problems = checkDemoBundle(dir);

    expect(problems).toHaveLength(1);
    expect(problems[0].label).toBe(label);
    expect(problems[0].file.replace(/\\/g, "/")).toBe("_next/static/chunks/deep/b.js");
  });

  it("정적 내보내기 결과물이 없으면(다른 빌드이거나 빌드 전) 실패한다", () => {
    const dir = bundle({ "_next/static/chunks/a.js": "ok" });

    expect(checkDemoBundle(dir)).toEqual([
      { file: "index.html", label: "정적 내보내기 결과물이 없음" },
    ]);
    expect(checkDemoBundle(join(dir, "missing"))).toHaveLength(1);
  });
});
