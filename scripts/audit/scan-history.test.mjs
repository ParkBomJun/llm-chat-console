import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import { imageMetadata } from "./image-metadata.mjs";
import { findKinds, KEY_SHAPES, scanContent, scanHistory } from "./scan-history.mjs";
import {
  cleanup,
  commitFile,
  git,
  makeRepo,
  readText,
  setForbidden,
  withIsolatedGit,
} from "../workflow/testkit.mjs";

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
    const hook = /KEY_SHAPES='([^']+)'/.exec(readText(join(ROOT, ".githooks/scan.sh")))?.[1];

    expect(KEY_SHAPES.source.replace(/\\\//g, "/")).toBe(hook);
  });
});

const chunk = (type, data) => {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, "latin1");
  return Buffer.concat([head, Buffer.from(data), Buffer.alloc(4)]);
};
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
/** IHDR, 주어진 조각들, IEND로 된 PNG. 화소 데이터(IDAT)는 주는 대로 넣는다. */
const pngOf = (...chunks) =>
  Buffer.concat([PNG_SIGNATURE, chunk("IHDR", Buffer.alloc(13)), ...chunks, chunk("IEND", "")]);
const segment = (marker, data) => {
  const head = Buffer.from([0xff, marker, 0, 0]);
  head.writeUInt16BE(data.length + 2, 2);
  return Buffer.concat([head, Buffer.from(data, "latin1")]);
};
/** 주어진 구간들 뒤에 화소 데이터가 오는 JPEG */
const jpegOf = (segments, pixels) =>
  Buffer.concat([Buffer.from([0xff, 0xd8]), ...segments, segment(0xda, "\0\0"), Buffer.from(pixels, "latin1"), Buffer.from([0xff, 0xd9])]);
const kindsOf = (bytes, forbidden) => scanContent("docs/screens/a.png", bytes, forbidden).map((p) => p.kind);

describe("기록 검사: 그림 파일", () => {
  // 압축된 화소 데이터 안에 우연히 생긴 이메일 모양의 바이트
  const noisyPixels = `\x01\xfe${MAIL}\x00\x9c ${HOME}/x \xff`;

  it("압축 데이터에 이메일 모양의 바이트가 있어도 메타데이터가 없는 그림은 통과한다", () => {
    expect(findKinds(noisyPixels)).toEqual(["이메일 주소", "홈 폴더 경로"]);

    expect(kindsOf(pngOf(chunk("IDAT", Buffer.from(noisyPixels, "latin1"))))).toEqual([]);
    expect(kindsOf(jpegOf([segment(0xe0, "JFIF\0")], noisyPixels))).toEqual([]);
  });

  it("메타데이터에 이메일이 든 그림은 걸리고, 어떤 종류의 메타데이터인지 알린다", () => {
    const withText = pngOf(chunk("tEXt", `Author\0${MAIL}`), chunk("IDAT", "pixels"));

    expect(kindsOf(withText)).toEqual([
      "그림에 메타데이터(PNG tEXt)가 들어 있음",
      "이메일 주소 (그림의 PNG tEXt 안)",
    ]);
    expect(JSON.stringify(scanContent("a.png", withText))).not.toContain("personal-mail");
  });

  it("개인 정보가 없어도 메타데이터가 있으면 종류를 알린다", () => {
    expect(kindsOf(pngOf(chunk("tEXt", "Software\0tool")))).toEqual([
      "그림에 메타데이터(PNG tEXt)가 들어 있음",
    ]);
  });

  it("압축해 넣은 글자 조각(zTXt, iTXt)도 풀어서 검사한다", () => {
    const packed = deflateSync(Buffer.from(`made at ${HOME}/pictures`));
    const ztxt = pngOf(chunk("zTXt", Buffer.concat([Buffer.from("Comment\0\0"), packed])));
    const itxt = pngOf(chunk("iTXt", Buffer.concat([Buffer.from("Comment\0\x01\0ko\0\0", "latin1"), packed])));
    const plain = pngOf(chunk("iTXt", Buffer.from(`Comment\0\0\0\0\0by ${MAIL}`)));

    expect(kindsOf(ztxt)).toContain("홈 폴더 경로 (그림의 PNG zTXt 안)");
    expect(kindsOf(itxt)).toContain("홈 폴더 경로 (그림의 PNG iTXt 안)");
    expect(kindsOf(plain)).toContain("이메일 주소 (그림의 PNG iTXt 안)");
  });

  it("EXIF는 PNG와 JPEG 모두에서 찾고, 금지 목록의 문자열도 그 안에서 찾는다", () => {
    const exif = `Exif\0\0MM\0*Artist\0Hong-Gildong\0${MAIL}`;
    const list = [{ line: 2, text: "hong-gildong" }];

    expect(kindsOf(pngOf(chunk("eXIf", Buffer.from(exif, "latin1"))), list)).toEqual([
      "그림에 메타데이터(PNG eXIf)가 들어 있음",
      "이메일 주소 (그림의 PNG eXIf 안)",
      "개인 금지 목록(목록 2번째 줄) (그림의 PNG eXIf 안)",
    ]);
    expect(kindsOf(jpegOf([segment(0xe1, exif), segment(0xfe, "shot on my pc")], "pixels"))).toEqual([
      "그림에 메타데이터(JPEG EXIF)가 들어 있음",
      "그림에 메타데이터(JPEG 주석)가 들어 있음",
      "이메일 주소 (그림의 JPEG EXIF 안)",
    ]);
  });

  it("그림이 아닌 파일은 전체를 글자로 검사하고, 깨진 그림을 읽다가 멈추지 않는다", () => {
    expect(imageMetadata(Buffer.from("plain text"))).toBeNull();
    expect(scanContent("a.txt", Buffer.from(`mail ${MAIL}`)).map((p) => p.kind)).toEqual(["이메일 주소"]);
    expect(imageMetadata(Buffer.concat([PNG_SIGNATURE, Buffer.from([0xff, 0xff, 0xff, 0xff, 1, 2])]))).toEqual([]);
  });

  it("커밋된 그림도 같은 기준으로 검사한다", () => {
    const { repo } = makeRepo();
    commitFile(repo, "docs/clean.png", pngOf(chunk("IDAT", Buffer.from(noisyPixels, "latin1"))));
    commitFile(repo, "docs/tagged.png", pngOf(chunk("tEXt", `Author\0${MAIL}`)));

    const { problems, stats } = scan(repo);

    expect(stats.images).toBe(2);
    expect(problems.filter((p) => p.where === "docs/clean.png")).toEqual([]);
    expect(problems.filter((p) => p.where === "docs/tagged.png").map((p) => p.kind)).toEqual([
      "그림에 메타데이터(PNG tEXt)가 들어 있음",
      "이메일 주소 (그림의 PNG tEXt 안)",
    ]);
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
