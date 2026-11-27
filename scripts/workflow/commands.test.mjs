import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setup } from "./setup.mjs";
import { ship } from "./ship.mjs";
import { sync } from "./sync.mjs";
import {
  cleanup,
  cloneOf,
  commitFile,
  git,
  makeRepo,
  remoteHead,
  setForbidden,
  withIsolatedGit,
  write,
} from "./testkit.mjs";
import { describe as describeWhere } from "./where.mjs";

const pass = { name: "pass", command: process.execPath, args: ["-e", "process.exit(0)"] };
const fail = { name: "fail", command: process.execPath, args: ["-e", "process.exit(1)"] };
const head = (repo) => git(repo, ["rev-parse", "HEAD"]).stdout;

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

describe("npm run ship", () => {
  it("검사가 모두 통과하면 현재 브랜치를 올리고 표시를 지운다", () => {
    const { repo, origin } = makeRepo();
    commitFile(repo, "a.txt", "ok\n");

    const code = withIsolatedGit(() => ship({ cwd: repo, checks: [pass, pass] }));

    expect(code).toBe(0);
    expect(remoteHead(origin, "core")).toBe(head(repo));
    expect(existsSync(join(repo, ".git", "ship-ok"))).toBe(false);
  });

  it("검사가 하나라도 실패하면 올리지 않고, 뒤의 검사는 돌리지 않는다", () => {
    const { repo, origin } = makeRepo();
    const before = remoteHead(origin, "core");
    commitFile(repo, "a.txt", "ok\n");
    const never = {
      name: "never",
      command: process.execPath,
      args: ["-e", "require('fs').writeFileSync('ran.txt','x')"],
    };

    const code = withIsolatedGit(() => ship({ cwd: repo, checks: [pass, fail, never] }));

    expect(code).toBe(1);
    expect(remoteHead(origin, "core")).toBe(before);
    expect(existsSync(join(repo, "ran.txt"))).toBe(false);
    expect(printed).toContain("push하지 않았습니다");
  });

  it("커밋하지 않은 변경이 있으면 검사도 push도 하지 않는다", () => {
    const { repo, origin } = makeRepo();
    const before = remoteHead(origin, "core");
    commitFile(repo, "a.txt", "ok\n");
    write(repo, "a.txt", "changed\n");

    expect(withIsolatedGit(() => ship({ cwd: repo, checks: [pass] }))).toBe(1);
    expect(remoteHead(origin, "core")).toBe(before);
  });
});

describe("npm run sync", () => {
  function twoWorkers() {
    const { repo, origin } = makeRepo();
    const other = cloneOf(origin, "ui");
    return { repo, origin, other };
  }
  const pushUi = (other) => git(other, ["push", "--no-verify", "origin", "ui"]);

  it("core에서는 origin/ui를 병합한다", () => {
    const { repo, other } = twoWorkers();
    commitFile(other, "screen.txt", "ui work\n");
    pushUi(other);

    const code = withIsolatedGit(() => sync({ cwd: repo, install: false }));

    expect(code).toBe(0);
    expect(existsSync(join(repo, "screen.txt"))).toBe(true);
  });

  it("ui에서는 origin/core를 병합한다", () => {
    const { repo, other } = twoWorkers();
    commitFile(repo, "core.txt", "core work\n");
    git(repo, ["push", "--no-verify", "origin", "core"]);

    const code = withIsolatedGit(() => sync({ cwd: other, install: false }));

    expect(code).toBe(0);
    expect(existsSync(join(other, "core.txt"))).toBe(true);
  });

  it("작업 폴더가 깨끗하지 않으면 병합하지 않고 할 일을 알려 준다", () => {
    const { repo, other } = twoWorkers();
    commitFile(other, "screen.txt", "ui work\n");
    pushUi(other);
    write(repo, "draft.txt", "not committed\n");

    expect(withIsolatedGit(() => sync({ cwd: repo, install: false }))).toBe(1);
    expect(existsSync(join(repo, "screen.txt"))).toBe(false);
    expect(printed).toContain("커밋하지 않은 변경");
    expect(printed).toContain("git status");
  });

  it("충돌이 나면 멈추고 충돌한 파일과 할 일을 알려 준다", () => {
    const { repo, other } = twoWorkers();
    commitFile(other, "shared.txt", "from ui\n");
    pushUi(other);
    commitFile(repo, "shared.txt", "from core\n");

    expect(withIsolatedGit(() => sync({ cwd: repo, install: false }))).toBe(1);
    expect(printed).toContain("shared.txt");
    expect(printed).toContain("git merge --abort");
  });

  it("상대 브랜치가 원격에 없으면 멈추고 알려 준다", () => {
    const { repo } = makeRepo();

    expect(withIsolatedGit(() => sync({ cwd: repo, install: false }))).toBe(1);
    expect(printed).toContain("origin/ui가 원격에 없습니다");
  });

  it("core나 ui가 아닌 브랜치에서는 아무것도 하지 않는다", () => {
    const { repo } = makeRepo();
    git(repo, ["switch", "-c", "main"]);

    expect(withIsolatedGit(() => sync({ cwd: repo, install: false }))).toBe(1);
    expect(printed).toContain("core나 ui에서만");
  });
});

describe("npm run where", () => {
  it("올리지 않은 커밋이 있으면 눈에 띄게 알린다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "a.txt", "1\n");
    commitFile(repo, "b.txt", "2\n");

    const text = withIsolatedGit(() => describeWhere({ cwd: repo }));

    expect(text).toContain("현재 브랜치: core");
    expect(text).toContain("작업 폴더: 깨끗함");
    expect(text).toMatch(/!! core: 이 클론에 올리지 않은 커밋이 있습니다 \(2\)/);
    expect(text).toContain("차단 장치: 켜짐");
  });

  it("모두 올라가 있으면 경고가 없고, 두 브랜치의 차이를 보여 준다", () => {
    const { repo, origin } = makeRepo();
    const other = cloneOf(origin, "ui");
    commitFile(other, "screen.txt", "ui\n");
    git(other, ["push", "--no-verify", "origin", "ui"]);
    write(repo, "draft.txt", "x\n");

    const text = withIsolatedGit(() => describeWhere({ cwd: repo }));

    expect(text).not.toContain("!! core");
    expect(text).toContain("커밋하지 않은 변경 1건");
    expect(text).toContain("core에만 있는 커밋 0개, ui에만 있는 커밋 1개");
  });
});

describe("npm run setup", () => {
  it("hooks 경로를 설정하고, 금지 목록의 내용은 출력하지 않는다", () => {
    const { repo } = makeRepo();
    git(repo, ["config", "--unset", "core.hooksPath"]);
    setForbidden(repo, "Hong-Gildong\n");

    const code = withIsolatedGit(() => setup({ cwd: repo }));

    expect(code).toBe(0);
    expect(git(repo, ["config", "--get", "core.hooksPath"]).stdout).toBe(".githooks");
    expect(printed).toContain("forbidden-patterns");
    expect(printed).not.toContain("Hong-Gildong");
    expect(printed).not.toContain("users.noreply.github.com\n12345");
  });
});
