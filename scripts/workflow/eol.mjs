// npm run eol: CRLF로 받아 둔 추적 파일을 LF로 다시 받는다.
// .gitattributes가 줄 끝을 LF로 고정해도, 그 전에 받아 둔 파일은 git이 다시
// 쓰기 전까지 CRLF로 남는다. 작업 폴더가 깨끗할 때만 동작한다(파일을 지우고
// 저장소의 내용으로 다시 받으므로, 커밋하지 않은 변경이 있으면 잃을 수 있다).
import { rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { dirtyFiles, git, gitOrThrow, stop } from "./lib.mjs";

const CRLF = /^(crlf|mixed)$/;

/**
 * 추적 파일 가운데 줄 끝이 LF가 아닌 것.
 * - working: 작업 폴더의 파일이 CRLF(또는 섞임)인 글자 파일. npm run eol로 고친다.
 * - index: 저장소에 CRLF로 커밋된 글자 파일. 다시 받아도 그대로이므로
 *   git add --renormalize 로 고쳐 커밋해야 한다.
 * .gitattributes에서 글자가 아니라고 한 파일(-text, binary)은 뺀다.
 */
export function crlfFiles(cwd = process.cwd()) {
  const working = [];
  const index = [];
  const listed = git(["ls-files", "--eol", "-z"], { cwd }).stdout;
  for (const record of listed.split("\0")) {
    const tab = record.indexOf("\t");
    if (tab < 0) continue;
    const path = record.slice(tab + 1);
    const info = record.slice(0, tab);
    const inIndex = /i\/(\S*)/.exec(info)?.[1] ?? "";
    const inWork = /w\/(\S*)/.exec(info)?.[1] ?? "";
    const attr = /attr\/(.*)$/.exec(info)?.[1].trim() ?? "";
    if (/(^|\s)-text(\s|$)/.test(attr)) continue;
    if (CRLF.test(inIndex)) index.push(path);
    else if (CRLF.test(inWork)) working.push(path);
  }
  return { working, index };
}

/** CRLF로 남은 작업 폴더의 파일을 LF로 다시 받는다. 종료 코드를 돌려준다. */
export function fixEol({ cwd = process.cwd() } = {}) {
  const root = gitOrThrow(["rev-parse", "--show-toplevel"], { cwd });
  const dirty = dirtyFiles(root);
  if (dirty.length > 0) {
    return stop("작업 폴더에 커밋하지 않은 변경이 있어 줄 끝을 바꾸지 않았습니다.", [
      `변경된 파일 ${dirty.length}개를 커밋하거나 되돌린 뒤 다시 실행합니다.`,
      "이 명령은 파일을 지우고 저장소의 내용으로 다시 받습니다.",
    ]);
  }
  const { working, index } = crlfFiles(root);
  if (index.length > 0) {
    console.log(
      `저장소에 CRLF로 커밋된 파일이 ${index.length}개 있습니다. 이 명령으로는 고쳐지지 않습니다.\n` +
        "  그 파일의 담당 작업자가 git add --renormalize . 뒤 커밋합니다."
    );
    for (const path of index) console.log(`  ${path}`);
  }
  if (working.length === 0) {
    console.log("CRLF로 남은 파일이 없습니다. 바꾼 것이 없습니다.");
    return 0;
  }
  // 지운 뒤 다시 받아야 git이 .gitattributes의 줄 끝으로 새로 쓴다.
  for (const path of working) rmSync(join(root, path), { force: true });
  for (let i = 0; i < working.length; i += 100) {
    gitOrThrow(["checkout", "--", ...working.slice(i, i + 100)], { cwd: root });
  }
  const left = crlfFiles(root).working;
  const changed = dirtyFiles(root);
  if (left.length > 0 || changed.length > 0) {
    return stop("다시 받은 뒤에도 줄 끝이 맞지 않습니다.", [
      ...left.map((path) => `CRLF로 남음: ${path}`),
      ...changed.map((line) => `변경으로 보임: ${line}`),
      ".gitattributes가 최신인지(npm run sync) 확인합니다.",
    ]);
  }
  console.log(`파일 ${working.length}개를 LF로 다시 받았습니다. 커밋할 것은 없습니다.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = fixEol();
}
