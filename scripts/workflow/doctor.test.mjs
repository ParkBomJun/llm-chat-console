import { readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { diagnose, readForbiddenList } from "./doctor.mjs";
import { cleanup, git, makeRepo, setForbidden, withIsolatedGit, write } from "./testkit.mjs";

const NOTEPAD_LIST = "﻿Hong-Gildong\r\n\r\n  second-secret \t\r\n# 설명\r\nthird secret\r\n";
const leftovers = () => readdirSync(tmpdir()).filter((name) => name.startsWith("doctor-"));

function run(repo) {
  const { rows, ok } = withIsolatedGit(() => diagnose({ cwd: repo }));
  const byName = Object.fromEntries(rows.map(([name, state, detail]) => [name, { state, detail }]));
  return { ok, byName, text: JSON.stringify(rows) };
}

afterEach(cleanup);

describe("npm run doctor", () => {
  it("설정이 모두 맞으면 정상이고, 목록의 항목 수와 동작 수를 보여 준다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, NOTEPAD_LIST);
    const before = leftovers();

    const { ok, byName } = run(repo);

    expect(ok).toBe(true);
    expect(byName["hooks 경로"].state).toBe("정상");
    expect(byName["훅 파일의 줄 끝"].detail).toContain("LF");
    expect(byName["작성자 이메일"].state).toBe("정상");
    expect(byName["개인 금지 목록"].detail).toBe("유효한 줄 3개");
    expect(byName["목록 항목의 동작"].detail).toBe("3개 중 3개 동작");
    // 확인용 임시 파일을 남기지 않는다.
    expect(leftovers()).toEqual(before);
  });

  it("목록의 내용과 이메일을 결과에 넣지 않는다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, NOTEPAD_LIST);

    const { text } = run(repo);

    for (const secret of ["Hong-Gildong", "second-secret", "third secret", "tester@", "12345+"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("검사기가 걸러 내지 못하는 항목이 있으면 동작 수가 모자라게 나온다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, NOTEPAD_LIST);
    // BOM을 떼지 않던 예전 검사기로 되돌려 본다. 첫 항목이 걸리지 않게 된다.
    const scan = join(repo, ".githooks", "scan.sh");
    write(repo, ".githooks/scan.sh", readFileSync(scan, "utf8").replace('-e "1s/^$_bom//" ', ""));

    const { ok, byName } = run(repo);

    expect(ok).toBe(false);
    expect(byName["목록 항목의 동작"]).toEqual({ state: "문제", detail: "3개 중 2개 동작" });
  });

  it("hooks 경로가 없거나 이메일이 noreply가 아니면 문제로 보여 준다", () => {
    const { repo } = makeRepo({ email: "someone@example.com" });
    git(repo, ["config", "--unset", "core.hooksPath"]);
    setForbidden(repo, "x-secret\n");

    const { ok, byName } = run(repo);

    expect(ok).toBe(false);
    expect(byName["hooks 경로"].state).toBe("문제");
    expect(byName["작성자 이메일"].state).toBe("문제");
    expect(byName["작성자 이메일"].detail).not.toContain("someone@example.com");
  });

  it("훅 파일의 줄 끝이 CRLF면 어느 파일인지 알려 준다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, "x-secret\n");
    write(repo, ".githooks/pre-push", "#!/bin/sh\r\nexit 0\r\n");

    const { ok, byName } = run(repo);

    expect(ok).toBe(false);
    expect(byName["훅 파일의 줄 끝"].detail).toContain("CRLF인 파일: pre-push");
  });

  it("목록이 없거나, 비었거나, UTF-16이면 문제로 보여 준다", () => {
    const { repo } = makeRepo();
    expect(run(repo).byName["개인 금지 목록"].detail).toContain("파일이 없음");

    setForbidden(repo, "﻿\r\n# 주석만\r\n   \r\n");
    expect(run(repo).byName["개인 금지 목록"]).toEqual({ state: "문제", detail: "유효한 줄 0개" });

    setForbidden(repo, Buffer.from("﻿Hong-Gildong\r\n", "utf16le"));
    expect(run(repo).byName["개인 금지 목록"].detail).toContain("UTF-8로 다시 저장");
  });
});

describe("금지 목록 읽기", () => {
  it("BOM, CRLF, 앞뒤 공백, 빈 줄, 주석을 걸러 낸다", () => {
    expect(readForbiddenList(Buffer.from(NOTEPAD_LIST))).toEqual([
      "Hong-Gildong",
      "second-secret",
      "third secret",
    ]);
  });
});
