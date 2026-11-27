import { afterEach, describe, expect, it } from "vitest";
import {
  cleanup,
  commitFile,
  git,
  makeRepo,
  remoteHead,
  setForbidden,
  write,
} from "./testkit.mjs";

// 키 형태의 문자열은 실행 중에 이어 붙여 만든다. 이 파일에는 그런 문자열이 없다.
const ANTHROPIC_LIKE = ["sk", "ant", "api03", "x".repeat(40)].join("-");
const GOOGLE_LIKE = `AI${"za"}${"B".repeat(35)}`;
const FORBIDDEN = "Hong-Gildong";

afterEach(cleanup);

describe("pre-commit: 작성자 이메일", () => {
  it("GitHub noreply 주소면 커밋된다", () => {
    const { repo } = makeRepo();

    expect(commitFile(repo, "notes.txt", "hello\n").status).toBe(0);
  });

  it("noreply 주소가 아니면 거부하고, 이메일을 출력하지 않는다", () => {
    const { repo } = makeRepo({ email: "someone@example.com" });

    const result = commitFile(repo, "notes.txt", "hello\n");

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("noreply");
    expect(result.output).not.toContain("someone@example.com");
    expect(git(repo, ["log", "--oneline"]).stdout.split("\n")).toHaveLength(1);
  });
});

describe("pre-commit: API 키 형태의 문자열", () => {
  it.each([
    ["Anthropic 형태", ANTHROPIC_LIKE],
    ["Google 형태", GOOGLE_LIKE],
  ])("%s가 추가되는 줄에 있으면 거부하고 파일과 줄 번호만 보여 준다", (_label, key) => {
    const { repo } = makeRepo();

    const result = commitFile(repo, "src/config.ts", `one\ntwo\nconst key = "${key}";\n`);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("src/config.ts:3");
    expect(result.output).not.toContain(key);
  });

  it("이미 있던 파일을 고칠 때도 추가된 줄의 번호를 맞게 보여 준다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "a.txt", "1\n2\n3\n4\n5\n");

    const result = commitFile(repo, "a.txt", `1\n2\n3\n4\n5\n6\n${GOOGLE_LIKE}\n`);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("a.txt:7");
  });

  it("키가 든 줄을 지우는 커밋은 통과한다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "a.txt", `keep\n${ANTHROPIC_LIKE}\n`, "leak", ["--no-verify"]);

    expect(commitFile(repo, "a.txt", "keep\n", "remove").status).toBe(0);
  });

  it("키와 닮지 않은 평범한 글자는 통과한다", () => {
    const { repo } = makeRepo();
    const text = 'const TEST_KEY = "test-key-not-a-real-credential";\nrisk-anthropic\n';

    expect(commitFile(repo, "a.ts", text).status).toBe(0);
  });
});

describe("pre-commit: 개인 금지 목록", () => {
  it("목록이 없으면 그 문자열이 있어도 통과한다", () => {
    const { repo } = makeRepo();

    expect(commitFile(repo, "a.txt", `by ${FORBIDDEN}\n`).status).toBe(0);
  });

  it("목록의 문자열이 대소문자만 달라도 거부하고, 문자열은 출력하지 않는다", () => {
    const { repo } = makeRepo();
    // 주석, 빈 줄, Windows 줄 끝이 섞인 목록
    setForbidden(repo, `# 개인 목록\r\n\r\n${FORBIDDEN}\r\nC:\\Users\\gildong\r\n`);

    const result = commitFile(repo, "docs/a.md", `first\nwritten by ${FORBIDDEN.toUpperCase()}\n`);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("docs/a.md:2");
    expect(result.output.toLowerCase()).not.toContain(FORBIDDEN.toLowerCase());
  });

  it("목록의 줄은 정규식이 아니라 적은 그대로 찾는다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, "C:\\Users\\gildong\n");

    expect(commitFile(repo, "a.txt", "path C:\\users\\GILDONG\\repo\n").status).not.toBe(0);
    git(repo, ["reset", "--quiet"]);
    expect(commitFile(repo, "b.txt", "C:.Users.gildong\n").status).toBe(0);
  });

  it("파일 이름에 있어도 거부한다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, `${FORBIDDEN}\n`);

    const result = commitFile(repo, `notes-${FORBIDDEN.toLowerCase()}.txt`, "ok\n");

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("파일 이름");
  });

  it("커밋 메시지에 있어도 거부한다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, `${FORBIDDEN}\n`);

    const result = commitFile(repo, "a.txt", "ok\n", `fix\n\nreported by ${FORBIDDEN}`);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("커밋 메시지 3번째 줄");
    expect(result.output).not.toContain(FORBIDDEN);
  });

  it("목록에 없는 내용은 통과한다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, `${FORBIDDEN}\n`);

    expect(commitFile(repo, "a.txt", "nothing personal\n").status).toBe(0);
  });
});

describe("pre-push", () => {
  it("git push를 직접 쓰면 거부하고 ship을 안내한다", () => {
    const { repo, origin } = makeRepo();
    const before = remoteHead(origin, "core");
    commitFile(repo, "a.txt", "ok\n");

    const result = git(repo, ["push", "origin", "core"]);

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("npm run ship");
    expect(remoteHead(origin, "core")).toBe(before);
  });

  it("다른 커밋의 표시가 남아 있어도 거부한다", () => {
    const { repo, origin } = makeRepo();
    const before = remoteHead(origin, "core");
    write(repo, ".git/ship-ok", `${before}\n`);
    commitFile(repo, "a.txt", "ok\n");

    expect(git(repo, ["push", "origin", "core"]).status).not.toBe(0);
    expect(remoteHead(origin, "core")).toBe(before);
  });
});
