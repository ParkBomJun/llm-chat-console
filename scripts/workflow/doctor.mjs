// npm run doctor: 이 클론의 차단 장치가 제대로 걸려 있는지 점검한다.
// 개인 금지 목록의 내용은 어디에도 출력하지 않는다.
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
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
  if (bytes.includes(0)) return null;
  return bytes
    .toString("utf8")
    .replace(/^﻿/, "")
    .split("\n")
    .map((line) => line.replace(/\r/g, "").trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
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
        ? `CRLF인 파일: ${crlf.join(", ")}. git add --renormalize .githooks 후 다시 받습니다.`
        : `LF (${present.length}개 파일)`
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
  const entries = readForbiddenList(readFileSync(listPath));
  if (entries === null) {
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
  }
  return { rows, ok: rows.every((row) => row[1] === "정상") };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { rows, ok } = diagnose();
  console.log(table([["항목", "상태", "설명"], ...rows]));
  console.log(ok ? "\n모두 정상입니다." : "\n문제가 있는 항목을 고친 뒤 다시 실행하세요.");
  process.exitCode = ok ? 0 : 1;
}
