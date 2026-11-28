// npm run audit:history: 공개 전에 저장소의 기록 전체를 훑는다.
// 모든 브랜치와 태그의 커밋(작성자, 메시지)과 그 안의 모든 파일 내용(지워진
// 파일과 예전 판 포함)에서 키 형태, 개인 이메일, 로컬 경로, 개인 금지 목록의
// 문자열을 찾는다. 걸린 문자열은 출력하지 않고 종류와 위치만 알린다.
// 그림 파일은 메타데이터가 들어갈 수 있는 부분만 본다(image-metadata.mjs).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { git, gitPath } from "../workflow/lib.mjs";
import { readForbiddenEntries } from "../workflow/doctor.mjs";
import { imageMetadata } from "./image-metadata.mjs";

/** .githooks/scan.sh의 KEY_SHAPES와 같은 모양이다(테스트가 둘을 견준다). */
export const KEY_SHAPES =
  /sk-ant-[A-Za-z0-9_-]{20,}|sk-(proj-)?[A-Za-z0-9]{32,}|AIza[0-9A-Za-z_-]{35}|gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----/;

/**
 * 커밋 작성자로 괜찮은 주소: GitHub noreply, 또는 실제로 쓰이지 않는 예약 도메인
 * (RFC 2606의 .invalid, .example, .test, example.com 등).
 */
const NOREPLY =
  /@(users\.noreply\.github\.com|[a-z0-9.-]+\.(invalid|example|test)|example\.(com|org|net))$/i;
/** 사람의 주소가 아닌 것으로 보는 이메일 도메인(예시, 도구의 고정 주소) */
const SAFE_EMAIL =
  /@(users\.noreply\.github\.com|noreply\.github\.com|anthropic\.com|example\.(com|org|net)|[a-z0-9.-]+\.example)$/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
/** 사용자 이름이 든 홈 폴더 경로. 자리 표시나 예시 이름으로 적은 것은 뺀다. */
const HOME_PATH =
  /(?:\/home\/|\/Users\/|[A-Za-z]:\\Users\\)(?!runner\b|user\b|username\b|gildong\b)[A-Za-z0-9._-]{2,}/;

/**
 * 글 한 덩이에서 걸리는 종류를 찾는다. 돌려주는 값은 종류의 이름들이며,
 * 걸린 문자열은 들어 있지 않다. forbidden은 [{ line, text }]다.
 */
export function findKinds(text, forbidden = []) {
  const kinds = [];
  if (KEY_SHAPES.test(text)) kinds.push("API 키 형태");
  if ((text.match(EMAIL) ?? []).some((address) => !SAFE_EMAIL.test(address))) {
    kinds.push("이메일 주소");
  }
  if (HOME_PATH.test(text)) kinds.push("홈 폴더 경로");
  const lower = text.toLowerCase();
  for (const entry of forbidden) {
    if (lower.includes(entry.text.toLowerCase())) {
      kinds.push(`개인 금지 목록(목록 ${entry.line}번째 줄)`);
    }
  }
  return kinds;
}

/** 모든 브랜치와 태그에서 닿는 파일 내용(blob)을 한 번씩 읽는다. */
function* allBlobs(cwd) {
  const listed = git(["rev-list", "--all", "--objects"], { cwd }).stdout.split("\n");
  const paths = new Map();
  for (const line of listed) {
    const space = line.indexOf(" ");
    if (space > 0) paths.set(line.slice(0, space), line.slice(space + 1));
  }
  const batch = spawnSync("git", ["cat-file", "--batch"], {
    cwd,
    input: `${[...paths.keys()].join("\n")}\n`,
    maxBuffer: 1024 * 1024 * 1024,
  });
  const out = batch.stdout;
  let offset = 0;
  while (offset < out.length) {
    const end = out.indexOf(10, offset);
    const [sha, type, size] = out.toString("latin1", offset, end).split(" ");
    const start = end + 1;
    const length = Number(size);
    if (!Number.isFinite(length)) break;
    if (type === "blob") {
      yield { path: paths.get(sha) ?? sha, bytes: out.subarray(start, start + length) };
    }
    offset = start + length + 1;
  }
}

/**
 * 파일 하나의 내용을 검사한다.
 * - 그림(PNG, JPEG, GIF, WebP, ICO)은 압축된 화소 데이터를 글자로 훑지 않는다.
 *   아무 바이트나 나올 수 있어 우연히 이메일 같은 모양이 걸리기 때문이다.
 *   메타데이터가 들어갈 수 있는 부분만 보고, 그런 부분이 있으면 종류를 알리고
 *   그 안의 글자를 같은 기준으로 검사한다.
 * - 그 밖의 파일은 전체를 글자로 읽어 검사한다.
 */
export function scanContent(path, bytes, forbidden = [], stats = { images: 0 }) {
  const metadata = imageMetadata(bytes);
  if (metadata === null) {
    return findKinds(bytes.toString("latin1"), forbidden).map((kind) => ({ where: path, kind }));
  }
  stats.images += 1;
  const problems = [];
  for (const kind of new Set(metadata.map((part) => part.kind))) {
    problems.push({ where: path, kind: `그림에 메타데이터(${kind})가 들어 있음` });
  }
  for (const part of metadata) {
    for (const kind of findKinds(part.text, forbidden)) {
      problems.push({ where: path, kind: `${kind} (그림의 ${part.kind} 안)` });
    }
  }
  return problems;
}

/** 기록을 훑어 문제 목록을 돌려준다. 각 항목은 { where, kind }다. */
export function scanHistory({ cwd = process.cwd() } = {}) {
  const listPath = resolve(cwd, gitPath("info/forbidden-patterns", cwd));
  const forbidden = existsSync(listPath)
    ? (readForbiddenEntries(readFileSync(listPath)) ?? [])
    : [];
  const problems = [];
  const stats = { commits: 0, blobs: 0, images: 0, identities: 0, forbidden: forbidden.length };

  // 커밋: 작성자와 커미터의 이메일, 이름, 메시지
  const SEP = "\u001f";
  const END = "\u001e";
  const format = `--format=%h${SEP}%an${SEP}%ae${SEP}%cn${SEP}%ce${SEP}%B${END}`;
  const identities = new Set();
  for (const record of git(["log", "--all", format], { cwd }).stdout.split(END)) {
    const [sha, authorName, authorEmail, committerName, committerEmail, message] = record
      .trim()
      .split(SEP);
    if (!sha) continue;
    stats.commits += 1;
    identities.add(authorName).add(committerName);
    for (const [who, email] of [
      ["작성자", authorEmail],
      ["커미터", committerEmail],
    ]) {
      if (!NOREPLY.test(email)) {
        problems.push({ where: `커밋 ${sha}`, kind: `${who} 이메일이 noreply나 예약 주소가 아님` });
      }
    }
    const text = `${authorName}\n${committerName}\n${message ?? ""}`;
    for (const kind of findKinds(text, forbidden)) {
      problems.push({ where: `커밋 ${sha}의 작성자 이름 또는 메시지`, kind });
    }
  }
  stats.identities = identities.size;

  // 파일 내용: 지금 없는 파일과 예전 판까지
  for (const { path, bytes } of allBlobs(cwd)) {
    stats.blobs += 1;
    for (const kind of findKinds(path, forbidden)) {
      problems.push({ where: `파일 이름 ${path}`, kind });
    }
    problems.push(...scanContent(path, bytes, forbidden, stats));
  }
  return { problems, stats };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { problems, stats } = scanHistory();
  console.log(
    `커밋 ${stats.commits}개, 파일 내용 ${stats.blobs}개(그림 ${stats.images}개), ` +
      `작성자·커미터 이름 ${stats.identities}가지, 개인 금지 목록 항목 ${stats.forbidden}개로 검사했습니다.`
  );
  if (stats.forbidden === 0) {
    console.log("개인 금지 목록이 없어 그 검사는 하지 못했습니다.");
  }
  if (problems.length === 0) {
    console.log("걸린 것이 없습니다.");
  } else {
    const lines = [...new Set(problems.map(({ where, kind }) => `  ${kind}: ${where}`))];
    for (const line of lines) console.log(line);
    console.log(`\n${lines.length}건이 걸렸습니다(걸린 문자열은 보여 주지 않습니다).`);
  }
  console.log(
    "작성자 이름은 그대로 공개됩니다. git log --all --format=%an | sort -u 로 직접 확인하세요."
  );
  process.exitCode = problems.length === 0 ? 0 : 1;
}
