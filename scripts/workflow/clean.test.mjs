import { existsSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fixEol } from "./eol.mjs";
import { dirtyFiles } from "./lib.mjs";
import { ship } from "./ship.mjs";
import { sync } from "./sync.mjs";
import { cleanup, cloneOf, commitFile, git, makeRepo, remoteHead, withIsolatedGit, write } from "./testkit.mjs";
import { describe as describeWhere } from "./where.mjs";

const LOCK = "package-lock.json";
const LOCK_TEXT = '{\n  "name": "x",\n  "lockfileVersion": 3\n}\n';
const pass = { name: "pass", command: process.execPath, args: ["-e", "process.exit(0)"] };
const dirty = (repo) => withIsolatedGit(() => dirtyFiles(repo));
const status = (repo) => git(repo, ["status", "--porcelain"]).stdout;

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

/** 잠금 파일이 커밋돼 올라가 있는 저장소 */
function repoWithLock() {
  const made = makeRepo();
  commitFile(made.repo, LOCK, LOCK_TEXT);
  git(made.repo, ["push", "--no-verify", "origin", "core"]);
  return made;
}

/** npm install이 한 것처럼, 같은 내용으로 다시 쓰고 수정 시각만 바꾼다. */
function rewriteSame(repo) {
  writeFileSync(join(repo, LOCK), LOCK_TEXT);
  const later = new Date(Date.now() + 60_000);
  utimesSync(join(repo, LOCK), later, later);
}

/**
 * git이 "수정됨"이라고 하지만 커밋될 내용은 같은 상태: 줄 끝만 CRLF로 다시 썼다.
 * (임시 저장소에는 줄 끝 설정이 없어 git status가 이 파일을 변경으로 본다.)
 */
function rewriteAsCrlf(repo) {
  writeFileSync(join(repo, LOCK), LOCK_TEXT.replace(/\n/g, "\r\n"));
  expect(status(repo)).toContain(`M ${LOCK}`);
}

describe("작업 폴더가 깨끗한지: 내용이 같은 파일은 변경이 아니다", () => {
  it("같은 내용으로 다시 써서 수정 시각만 바뀐 파일은 변경으로 세지 않는다", () => {
    const { repo } = repoWithLock();
    rewriteSame(repo);

    expect(dirty(repo)).toEqual([]);
  });

  it("git이 수정됨으로 보더라도 줄 끝만 다른 파일은 변경으로 세지 않는다", () => {
    const { repo } = repoWithLock();
    rewriteAsCrlf(repo);

    expect(dirty(repo)).toEqual([]);
  });

  it("내용이 실제로 바뀐 파일, 새 파일, 스테이징한 변경, 지운 파일은 변경이다", () => {
    const { repo } = repoWithLock();
    commitFile(repo, "b.txt", "b\n");
    commitFile(repo, "gone.txt", "x\n");

    writeFileSync(join(repo, LOCK), LOCK_TEXT.replace("3", "4"));
    write(repo, "새 파일.txt", "new\n");
    write(repo, "b.txt", "b\r\n");
    git(repo, ["add", "b.txt"]);
    git(repo, ["rm", "-q", "--cached", "gone.txt"]);

    const found = dirty(repo).map((line) => line.slice(3)).sort();
    expect(found).toEqual(["b.txt", "gone.txt", "gone.txt", LOCK, "새 파일.txt"].sort());
  });

  it("이진 파일은 바이트가 하나라도 다르면 변경이다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "img.bin", Buffer.from([0, 1, 10, 2]));
    writeFileSync(join(repo, "img.bin"), Buffer.from([0, 1, 13, 10, 2]));

    expect(dirty(repo)).toEqual([" M img.bin"]);
  });

  it("이름을 바꿔 스테이징한 파일 뒤에 오는 항목도 제대로 읽는다", () => {
    const { repo } = repoWithLock();
    commitFile(repo, "a-old.txt", "same content that is long enough to match\n");
    git(repo, ["mv", "a-old.txt", "a-new.txt"]);
    rewriteAsCrlf(repo);

    expect(dirty(repo)).toEqual(["R  a-new.txt"]);
  });
});

describe("내용이 같은 파일이 수정됨으로 보일 때의 명령", () => {
  it("npm run where는 깨끗함으로 보여 준다", () => {
    const { repo } = repoWithLock();
    rewriteAsCrlf(repo);

    expect(withIsolatedGit(() => describeWhere({ cwd: repo }))).toContain("작업 폴더: 깨끗함");
  });

  it("npm run sync는 멈추지 않고 상대 브랜치를 병합한다", () => {
    const { repo, origin } = repoWithLock();
    const other = cloneOf(origin, "ui");
    commitFile(other, "screen.txt", "ui work\n");
    git(other, ["push", "--no-verify", "origin", "ui"]);
    rewriteAsCrlf(repo);

    const code = withIsolatedGit(() => sync({ cwd: repo, install: false }));

    expect(code).toBe(0);
    expect(existsSync(join(repo, "screen.txt"))).toBe(true);
  });

  it("npm run ship은 멈추지 않고 올린다", () => {
    const { repo, origin } = repoWithLock();
    commitFile(repo, "a.txt", "ok\n");
    rewriteAsCrlf(repo);

    const code = withIsolatedGit(() => ship({ cwd: repo, checks: [pass] }));

    expect(code).toBe(0);
    expect(remoteHead(origin, "core")).toBe(git(repo, ["rev-parse", "HEAD"]).stdout);
  });

  it("npm run eol은 멈추지 않고 그 파일을 LF로 다시 받는다", () => {
    const { repo } = makeRepo();
    commitFile(repo, ".gitattributes", "* text=auto eol=lf\n");
    commitFile(repo, LOCK, LOCK_TEXT);
    rewriteSame(repo);

    expect(withIsolatedGit(() => fixEol({ cwd: repo }))).toBe(0);
    expect(printed).not.toContain("커밋하지 않은 변경");
  });

  it("내용이 실제로 바뀌었으면 sync, ship, eol 모두 전처럼 멈춘다", () => {
    const { repo } = repoWithLock();
    writeFileSync(join(repo, LOCK), LOCK_TEXT.replace("3", "4"));

    expect(withIsolatedGit(() => sync({ cwd: repo, install: false }))).toBe(1);
    expect(withIsolatedGit(() => ship({ cwd: repo, checks: [pass] }))).toBe(1);
    expect(withIsolatedGit(() => fixEol({ cwd: repo }))).toBe(1);
  });
});
