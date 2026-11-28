import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { diagnose } from "./doctor.mjs";
import { crlfFiles, fixEol } from "./eol.mjs";
import { git as repoGit } from "./lib.mjs";
import {
  cleanup,
  commitFile,
  git,
  makeRepo,
  readText,
  REPO_ROOT,
  setForbidden,
  withIsolatedGit,
  write,
} from "./testkit.mjs";

let printed = "";
beforeEach(() => {
  printed = "";
  const capture = (...args) => {
    printed += `${args.join(" ")}\n`;
  };
  vi.spyOn(console, "log").mockImplementation(capture);
  vi.spyOn(console, "error").mockImplementation(capture);
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
});

// 줄 끝 자체를 보는 테스트라 여기서는 바이트를 그대로 읽는다.
const bytes = (repo, name) => readFileSync(join(repo, name), "utf8");

/** Windows 클론처럼, LF로 커밋된 파일이 작업 폴더에 CRLF로 받아진 저장소 */
function crlfClone() {
  const { repo } = makeRepo();
  commitFile(repo, ".gitattributes", "* text=auto eol=lf\n*.bin binary\n");
  commitFile(repo, "src/a.ts", "one\ntwo\n");
  commitFile(repo, "docs/글.md", "가\n나\n");
  commitFile(repo, "data.bin", Buffer.from([0, 13, 10, 1]));
  // 작업 폴더의 파일만 CRLF로 바꾸고 색인을 다시 맞춘다. git은 변경이 없다고 본다.
  writeFileSync(join(repo, "src/a.ts"), "one\r\ntwo\r\n");
  writeFileSync(join(repo, "docs/글.md"), "가\r\n나\r\n");
  git(repo, ["add", "--renormalize", "."]);
  git(repo, ["update-index", "--refresh"]);
  return repo;
}

describe("npm run eol", () => {
  it("CRLF로 받아진 글자 파일만 찾는다(이진 파일은 뺀다)", () => {
    const repo = crlfClone();

    const found = withIsolatedGit(() => crlfFiles(repo));

    expect(found.working.sort()).toEqual(["docs/글.md", "src/a.ts"].sort());
    expect(found.index).toEqual([]);
    expect(git(repo, ["status", "--porcelain"]).stdout).toBe("");
  });

  it("LF로 다시 받고, 커밋할 변경을 만들지 않는다", () => {
    const repo = crlfClone();

    const code = withIsolatedGit(() => fixEol({ cwd: repo }));

    expect(code).toBe(0);
    expect(bytes(repo, "src/a.ts")).toBe("one\ntwo\n");
    expect(bytes(repo, "docs/글.md")).toBe("가\n나\n");
    expect([...readFileSync(join(repo, "data.bin"))]).toEqual([0, 13, 10, 1]);
    expect(git(repo, ["status", "--porcelain"]).stdout).toBe("");
    expect(printed).toContain("파일 2개를 LF로 다시 받았습니다");
  });

  it("커밋하지 않은 변경이 있으면 아무것도 바꾸지 않고 멈춘다", () => {
    const repo = crlfClone();
    write(repo, "notes.txt", "작업 중\n");

    const code = withIsolatedGit(() => fixEol({ cwd: repo }));

    expect(code).toBe(1);
    expect(bytes(repo, "src/a.ts")).toBe("one\r\ntwo\r\n");
    expect(printed).toContain("커밋하지 않은 변경");
  });

  it("고칠 것이 없으면 그렇게 알리고 끝낸다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "a.txt", "ok\n");

    expect(withIsolatedGit(() => fixEol({ cwd: repo }))).toBe(0);
    expect(printed).toContain("CRLF로 남은 파일이 없습니다");
  });

  it("doctor가 CRLF로 남은 추적 파일을 문제로 알리고, 고친 뒤에는 정상이다", () => {
    const repo = crlfClone();
    setForbidden(repo, "x-secret-entry\n");
    const row = () =>
      withIsolatedGit(() => diagnose({ cwd: repo })).rows.find((r) => r[0] === "추적 파일의 줄 끝");

    expect(row()[1]).toBe("문제");
    expect(row()[2]).toContain("파일 2개");
    expect(row()[2]).toContain("npm run eol");

    withIsolatedGit(() => fixEol({ cwd: repo }));

    expect(row()).toEqual(["추적 파일의 줄 끝", "정상", "LF"]);
  });
});

describe("이 저장소의 줄 끝", () => {
  it("추적하는 글자 파일은 모두 LF로 받게 고정돼 있고, CRLF로 커밋된 것이 없다", () => {
    const listed = repoGit(["ls-files", "--eol"], { cwd: REPO_ROOT }).stdout.split("\n");
    const loose = listed.filter((line) => !/attr\/(-text|.*\beol=lf)/.test(line));

    expect(listed.length).toBeGreaterThan(100);
    expect(loose).toEqual([]);
    expect(listed.filter((line) => /^i\/(crlf|mixed)/.test(line))).toEqual([]);
  });

  it("테스트는 파일 내용을 줄 끝을 맞추는 도구로만 읽는다", () => {
    // 직접 읽어도 되는 곳: 줄 끝을 맞추는 도구 자신과, 줄 끝 자체를 보는 이 파일.
    const allowed = [
      "src/core/providers/anthropic.testkit.ts",
      "scripts/workflow/testkit.mjs",
      "scripts/workflow/eol.test.mjs",
    ];
    const tests = [];
    const walk = (dir) => {
      for (const name of readdirSync(dir)) {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) walk(path);
        else if (/\.(test|testkit)\.(ts|tsx|mjs|mts)$/.test(name)) tests.push(path);
      }
    };
    walk(join(REPO_ROOT, "src"));
    walk(join(REPO_ROOT, "scripts"));

    const direct = tests
      .map((path) => relative(REPO_ROOT, path).replace(/\\/g, "/"))
      .filter((path) => !allowed.includes(path))
      .filter((path) => /\breadFile(Sync)?\b|\?raw["']/.test(readText(join(REPO_ROOT, path))));

    expect(tests.length).toBeGreaterThan(30);
    expect(direct).toEqual([]);
  });
});
