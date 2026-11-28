import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { findKinds, KEY_SHAPES, pngTextChunks, scanHistory } from "./scan-history.mjs";
import { cleanup, commitFile, git, makeRepo, setForbidden, withIsolatedGit } from "../workflow/testkit.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
// 진짜처럼 보이지 않게 조각을 이어 만든 키 형태
const FAKE_KEY = ["sk", "ant", "x".repeat(24)].join("-");
// 검사기 자신에게 걸리지 않게, 걸릴 모양의 예시도 조각을 이어 만든다.
const MAIL = ["someone", "personal-mail.net"].join("@");
const HOME = ["", "home", "somebody"].join("/");
const WIN_HOME = ["C:", "Users", "somebody", "x"].join("\\");
const scan = (repo) => withIsolatedGit(() => scanHistory({ cwd: repo }));

afterEach(cleanup);

describe("기록 검사: 글에서 찾는 것", () => {
  it("키 형태, 사람의 이메일, 홈 폴더 경로를 종류로만 알린다", () => {
    expect(findKinds(`token ${FAKE_KEY}`)).toEqual(["API 키 형태"]);
    expect(findKinds(`mail ${MAIL}`)).toEqual(["이메일 주소"]);
    expect(findKinds(`at ${HOME}/project`)).toEqual(["홈 폴더 경로"]);
    expect(findKinds(WIN_HOME)).toEqual(["홈 폴더 경로"]);
  });

  it("예시 주소, noreply 주소, 자리 표시 경로, 패키지 표기는 걸리지 않는다", () => {
    for (const text of [
      "noreply@anthropic.com",
      "12345+tester@users.noreply.github.com",
      "a@example.com b@demo.example",
      "/home/runner/work",
      "@anthropic-ai/sdk @google/genai @types/node",
      "plain text",
    ]) {
      expect(findKinds(text), text).toEqual([]);
    }
  });

  it("금지 목록은 대소문자 구분 없이 찾고 목록의 줄 번호만 알린다", () => {
    const kinds = findKinds("written by HONG-gildong", [{ line: 4, text: "Hong-Gildong" }]);

    expect(kinds).toEqual(["개인 금지 목록(목록 4번째 줄)"]);
  });

  it("키 형태의 기준이 차단 장치(.githooks/scan.sh)와 같다", () => {
    const hook = /KEY_SHAPES='([^']+)'/.exec(readFileSync(join(ROOT, ".githooks/scan.sh"), "utf8"))?.[1];

    expect(KEY_SHAPES.source.replace(/\\\//g, "/")).toBe(hook);
  });

  it("PNG의 글자 조각을 찾는다", () => {
    const chunk = (type, data) => {
      const head = Buffer.alloc(8);
      head.writeUInt32BE(data.length, 0);
      head.write(type, 4, "latin1");
      return Buffer.concat([head, Buffer.from(data, "latin1"), Buffer.alloc(4)]);
    };
    const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

    expect(pngTextChunks(Buffer.concat([signature, chunk("IHDR", "x".repeat(13)), chunk("IEND", "")]))).toEqual([]);
    expect(
      pngTextChunks(Buffer.concat([signature, chunk("IHDR", "x".repeat(13)), chunk("tEXt", "Author\0me"), chunk("IEND", "")]))
    ).toEqual(["tEXt"]);
  });
});

describe("기록 검사: 저장소 전체", () => {
  it("깨끗한 기록은 걸리는 것이 없고, 훑은 양을 알려 준다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "docs/a.md", "nothing personal\n");

    const { problems, stats } = scan(repo);

    expect(problems).toEqual([]);
    expect(stats.commits).toBeGreaterThanOrEqual(2);
    expect(stats.blobs).toBeGreaterThan(0);
  });

  it("지금은 지워진 파일에 있던 문자열과 커밋 메시지의 문자열도 찾고, 내용은 돌려주지 않는다", () => {
    const { repo } = makeRepo();
    // 차단 장치가 켜지기 전에 들어간 커밋을 흉내 낸다.
    git(repo, ["config", "core.hooksPath", "/dev/null"]);
    commitFile(repo, "notes/old.txt", `path ${HOME}/secret\n`, "add notes by Hong-Gildong");
    git(repo, ["rm", "-q", "notes/old.txt"]);
    git(repo, ["commit", "-q", "-m", "remove notes"]);
    setForbidden(repo, "# list\nHong-Gildong\n");

    const { problems } = scan(repo);
    const text = JSON.stringify(problems);

    expect(problems).toContainEqual({ where: "notes/old.txt", kind: "홈 폴더 경로" });
    expect(problems.some((p) => p.kind === "개인 금지 목록(목록 2번째 줄)" && p.where.includes("메시지"))).toBe(true);
    expect(text).not.toContain("somebody");
    expect(text.toLowerCase()).not.toContain("hong-gildong");
  });

  it("작성자 이메일이 noreply나 예약 주소가 아닌 커밋을 찾는다", () => {
    const { repo } = makeRepo();
    git(repo, ["config", "core.hooksPath", "/dev/null"]);
    git(repo, ["config", "user.email", MAIL]);
    commitFile(repo, "a.txt", "ok\n");

    const kinds = scan(repo).problems.map((p) => p.kind);

    expect(kinds).toContain("작성자 이메일이 noreply나 예약 주소가 아님");
    expect(JSON.stringify(scan(repo).problems)).not.toContain("personal-mail");
  });
});
