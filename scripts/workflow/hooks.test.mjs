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

  it("걸린 항목이 목록의 몇 번째 줄인지 알려 주고, 항목의 내용은 보여 주지 않는다", () => {
    const { repo } = makeRepo();
    // 1: 주석, 2: 빈 줄, 3: 첫 항목, 4: 빈 줄, 5: 둘째 항목, 6: 셋째 항목
    setForbidden(repo, `# 개인 목록\r\n\r\n${FORBIDDEN}\r\n\r\n  second-secret \r\nthird secret\r\n`);

    const result = commitFile(
      repo,
      "docs/a.md",
      `clean line\nx second-secret y\nby ${FORBIDDEN} and third secret\n`
    );

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("개인 금지 목록에 있는 문자열(목록 5번째 줄): docs/a.md:2");
    expect(result.output).toContain("개인 금지 목록에 있는 문자열(목록 3번째 줄): docs/a.md:3");
    expect(result.output).toContain("개인 금지 목록에 있는 문자열(목록 6번째 줄): docs/a.md:3");
    expect(result.output).not.toContain("docs/a.md:1");
    for (const secret of [FORBIDDEN, "second-secret", "third secret"]) {
      expect(result.output.toLowerCase()).not.toContain(secret.toLowerCase());
    }
  });

  it("-로 시작하거나 역슬래시와 탭이 든 항목도 적은 그대로 찾는다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, "-e secret\nC:\\temp\\new\ninner\ttab\n");

    const result = commitFile(repo, "a.txt", "x -e secret\ny c:\\TEMP\\new\nz inner\ttab\nplain\n");

    expect(result.output).toContain("(목록 1번째 줄): a.txt:1");
    expect(result.output).toContain("(목록 2번째 줄): a.txt:2");
    expect(result.output).toContain("(목록 3번째 줄): a.txt:3");
    expect(result.output).not.toContain("a.txt:4");
  });

  it("메모장으로 만든 목록(BOM, CRLF, 빈 줄, 앞뒤 공백)의 모든 항목이 걸린다", () => {
    const { repo } = makeRepo();
    // 첫 항목 앞에 BOM, 줄 끝은 CRLF, 항목 앞뒤에 공백과 탭, 사이에 빈 줄과 공백뿐인 줄
    setForbidden(repo, `\uFEFF${FORBIDDEN}\r\n\r\n   \r\n  second-secret \t\r\n  # 설명\r\nthird secret\r\n`);

    for (const [name, text] of [
      ["first.txt", `a ${FORBIDDEN} b\n`],
      ["second.txt", "x second-secret y\n"],
      ["third.txt", "x third secret y\n"],
    ]) {
      const result = commitFile(repo, name, text);
      expect(result.status, name).not.toBe(0);
      expect(result.output).toContain(`${name}:1`);
      git(repo, ["reset", "--quiet"]);
    }
    // 빈 줄이나 공백뿐인 줄이 "모든 줄"에 걸리는 패턴이 되지 않는다.
    expect(commitFile(repo, "clean.txt", "nothing personal here\n").status).toBe(0);
  });

  it("BOM 뒤의 첫 줄이 주석이면 주석으로 읽는다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, `\uFEFF# 개인 목록\r\n${FORBIDDEN}\r\n`);

    expect(commitFile(repo, "a.txt", "# 개인 목록\n").status).toBe(0);
    expect(commitFile(repo, "b.txt", `${FORBIDDEN}\n`).status).not.toBe(0);
  });

  it("UTF-16으로 저장한 목록은 검사할 수 없으므로 커밋을 거부하고 이유를 알린다", () => {
    const { repo } = makeRepo();
    setForbidden(repo, Buffer.from(`\uFEFF${FORBIDDEN}\r\n`, "utf16le"));

    const result = commitFile(repo, "a.txt", "nothing personal\n");

    expect(result.status).not.toBe(0);
    expect(result.output).toContain("UTF-8로 다시 저장");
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
    expect(result.output).toContain("(목록 1번째 줄): 커밋 메시지 3번째 줄");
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
