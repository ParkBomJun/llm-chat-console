// npm run doctor: 이 클론의 차단 장치가 제대로 걸려 있는지 점검한다.
// 개인 금지 목록의 내용은 어디에도 출력하지 않는다.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crlfFiles } from "./eol.mjs";
import { git, gitPath } from "./lib.mjs";
import { HOOKS_PATH } from "./setup.mjs";
import { table } from "./where.mjs";

const NOREPLY = /@users\.noreply\.github\.com$/;
const HOOK_FILES = ["pre-commit", "commit-msg", "pre-push", "scan.sh"];
const slashes = (path) => path.replace(/\\/g, "/");

/**
 * 금지 목록을 차단 장치와 같은 규칙으로 읽는다: 맨 앞의 BOM, 줄 끝의 CR, 앞뒤
 * 공백을 떼고 빈 줄과 # 줄을 뺀다. UTF-16처럼 읽을 수 없는 파일이면 null.
 */
export function readForbiddenList(bytes) {
  return readForbiddenEntries(bytes)?.map((entry) => entry.text) ?? null;
}

/**
 * 위와 같되, 항목마다 목록에서의 줄 번호를 함께 준다. 줄 번호는 빈 줄과 주석을
 * 포함해 센, 편집기에서 보이는 번호다(차단 장치가 알려 주는 번호와 같다).
 */
export function readForbiddenEntries(bytes) {
  if (bytes.includes(0)) return null;
  return bytes
    .toString("utf8")
    .replace(/^﻿/, "")
    .split("\n")
    .map((line, index) => ({ line: index + 1, text: line.replace(/\r/g, "").trim() }))
    .filter((entry) => entry.text !== "" && !entry.text.startsWith("#"));
}

/**
 * 지나치게 짧아 평범한 글에도 걸릴 항목인지. 영문자, 숫자, 기호로만 된 항목은
 * 네 글자 미만, 한글처럼 그 밖의 글자가 든 항목은 두 글자 미만이면 짧다고 본다
 * (세 글자 이름은 흔하지만 영문 세 글자는 낱말 속에 쉽게 들어 있다).
 */
export function isTooShort(text) {
  const length = [...text].length;
  return /^[\x00-\x7f]*$/.test(text) ? length < 4 : length < 2;
}

const lineNumbers = (entries) => entries.map((entry) => `${entry.line}번째`).join(", ");

/**
 * 지금 저장소의 파일에 이미 걸리는 항목. 그런 항목이 있으면 그 문자열이 든
 * 줄을 고칠 때마다 커밋이 거부된다. 명령어나 흔한 낱말이 목록에 잘못 들어갔거나,
 * 개인 문자열이 이미 저장소에 들어 있다는 뜻이다. 내용은 돌려주지 않는다.
 */
function alreadyMatching(entries, cwd) {
  return entries.filter((entry) => {
    const found = git(["grep", "-I", "-i", "-F", "-l", "-e", entry.text], { cwd });
    return found.stdout !== "";
  });
}

/**
 * 항목마다 그 문자열이 든 줄을 만들어 실제 검사기(.githooks/scan.sh)에 넣고,
 * 걸린 줄의 수를 센다. 임시 파일은 저장소 밖에 만들고 끝나면 지운다.
 * 검사기는 git이 쓰는 sh로 돌린다(Windows에서도 git에 든 sh가 쓰인다).
 */
function countCaught(entries, cwd) {
  const dir = mkdtempSync(join(tmpdir(), "doctor-"));
  try {
    writeFileSync(join(dir, "text"), entries.map((e) => `${e}\n`).join(""));
    writeFileSync(join(dir, "where"), entries.map((_, i) => `entry-${i + 1}\n`).join(""));
    const script = `!f() { . "./${HOOKS_PATH}/scan.sh"; scan_text "$1/text" "$1/where" "$1"; }; f`;
    const result = git(["-c", `alias.doctor-scan=${script}`, "doctor-scan", slashes(dir)], { cwd });
    // 검사기는 걸린 위치(entry-N)만 알려 준다. 내용은 돌아오지 않는다.
    const hits = new Set(result.stderr.match(/entry-\d+/g) ?? []);
    return hits.size;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** 점검 결과. rows는 [항목, 상태, 설명]이고 ok는 모두 정상인지다. */
export function diagnose({ cwd = process.cwd() } = {}) {
  const rows = [];
  const add = (name, ok, detail) => rows.push([name, ok ? "정상" : "문제", detail]);
  const root = git(["rev-parse", "--show-toplevel"], { cwd }).stdout || cwd;

  const hooksPath = git(["config", "--get", "core.hooksPath"], { cwd }).stdout;
  add(
    "hooks 경로",
    hooksPath === HOOKS_PATH,
    hooksPath === HOOKS_PATH ? HOOKS_PATH : "설정되지 않음. npm run setup을 실행합니다."
  );

  const hooksDir = join(root, HOOKS_PATH);
  const present = existsSync(hooksDir) ? readdirSync(hooksDir) : [];
  const missing = HOOK_FILES.filter((name) => !present.includes(name));
  const crlf = present.filter((name) => readFileSync(join(hooksDir, name)).includes(13));
  add(
    "훅 파일의 줄 끝",
    missing.length === 0 && crlf.length === 0,
    missing.length > 0
      ? `없는 파일: ${missing.join(", ")}`
      : crlf.length > 0
        ? `CRLF인 파일: ${crlf.join(", ")}. npm run eol을 실행합니다.`
        : `LF (${present.length}개 파일)`
  );

  // 추적 파일의 줄 끝. .gitattributes가 LF로 고정하지만 그 전에 받은 파일은 남는다.
  const eol = crlfFiles(root);
  const sample = (paths) => `${paths.slice(0, 3).join(", ")}${paths.length > 3 ? " 등" : ""}`;
  add(
    "추적 파일의 줄 끝",
    eol.working.length === 0 && eol.index.length === 0,
    eol.index.length > 0
      ? `저장소에 CRLF로 커밋된 파일 ${eol.index.length}개(${sample(eol.index)}). git add --renormalize . 뒤 커밋합니다.`
      : eol.working.length > 0
        ? `CRLF로 받아진 파일 ${eol.working.length}개(${sample(eol.working)}). npm run eol을 실행합니다.`
        : "LF"
  );

  // 이메일 값은 출력하지 않는다.
  const noreply = NOREPLY.test(git(["config", "user.email"], { cwd }).stdout);
  add(
    "작성자 이메일",
    noreply,
    noreply ? "GitHub noreply 주소" : "noreply 주소가 아님. git config user.email로 고칩니다."
  );

  const listPath = resolve(root, gitPath("info/forbidden-patterns", root));
  if (!existsSync(listPath)) {
    add("개인 금지 목록", false, "파일이 없음. .git/info/forbidden-patterns를 만듭니다.");
    return { rows, ok: false };
  }
  const numbered = readForbiddenEntries(readFileSync(listPath));
  const entries = numbered?.map((entry) => entry.text) ?? null;
  if (entries === null || numbered === null) {
    add("개인 금지 목록", false, "읽을 수 없는 형식(UTF-16 등). UTF-8로 다시 저장합니다.");
    return { rows, ok: false };
  }
  add("개인 금지 목록", entries.length > 0, `유효한 줄 ${entries.length}개`);
  if (entries.length > 0) {
    const caught = countCaught(entries, root);
    add(
      "목록 항목의 동작",
      caught === entries.length,
      `${entries.length}개 중 ${caught}개 동작`
    );
    // 아래 둘은 경고다. 목록을 다시 보라는 뜻이며 종료 코드를 바꾸지 않는다.
    const short = numbered.filter((entry) => isTooShort(entry.text));
    if (short.length > 0) {
      rows.push([
        "짧은 항목",
        "주의",
        `목록의 ${lineNumbers(short)} 줄이 너무 짧습니다. 평범한 글에도 걸릴 수 있습니다.`,
      ]);
    }
    const matching = alreadyMatching(numbered, root);
    if (matching.length > 0) {
      rows.push([
        "이미 걸리는 항목",
        "주의",
        `목록의 ${lineNumbers(matching)} 줄이 저장소의 파일에 이미 걸립니다. 잘못 넣은 항목인지 확인합니다.`,
      ]);
    }
  }
  return { rows, ok: rows.every((row) => row[1] !== "문제") };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { rows, ok } = diagnose();
  console.log(table([["항목", "상태", "설명"], ...rows]));
  const warned = rows.some((row) => row[1] === "주의");
  console.log(
    !ok
      ? "\n문제가 있는 항목을 고친 뒤 다시 실행하세요."
      : warned
        ? "\n문제는 없지만 주의할 항목이 있습니다. 목록 파일의 그 줄을 확인하세요."
        : "\n모두 정상입니다."
  );
  process.exitCode = ok ? 0 : 1;
}
