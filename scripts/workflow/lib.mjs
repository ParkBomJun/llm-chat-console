// 작업 흐름 명령(sync, ship, where, setup)이 함께 쓰는 도구.
// Windows PowerShell과 WSL 양쪽에서 돌도록 셸 문법 없이 프로세스만 띄운다.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export const WORK_BRANCHES = ["core", "ui"];
const IS_WINDOWS = process.platform === "win32";

/** git을 돌리고 결과를 돌려준다. 실패해도 던지지 않는다. */
export function git(args, { cwd = process.cwd(), env } = {}) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: env ? { ...process.env, ...env } : process.env,
  });
  return {
    ok: result.status === 0,
    stdout: (result.stdout ?? "").trim(),
    stderr: (result.stderr ?? "").trim(),
  };
}

/** 성공해야 하는 git 명령. 실패하면 이유를 붙여 던진다. */
export function gitOrThrow(args, options) {
  const result = git(args, options);
  if (!result.ok) {
    throw new Error(`git ${args.join(" ")} 실패\n${result.stderr || result.stdout}`);
  }
  return result.stdout;
}

/** 출력을 그대로 보여 주며 명령을 돌린다. 성공하면 true. */
export function runVisible(command, args, { cwd = process.cwd(), env } = {}) {
  // Windows의 npm은 npm.cmd라서 셸을 거쳐야 실행된다.
  const viaShell = IS_WINDOWS && command === "npm";
  const result = spawnSync(command, args, {
    cwd,
    stdio: "inherit",
    shell: viaShell,
    env: env ? { ...process.env, ...env } : process.env,
  });
  return result.status === 0;
}

export function currentBranch(cwd) {
  return gitOrThrow(["rev-parse", "--abbrev-ref", "HEAD"], { cwd });
}

/** 줄 끝만 다른 것은 같다고 본다. 이진 파일(NUL이 든 것)은 바이트 그대로 견준다. */
function sameContent(a, b) {
  if (a.equals(b)) return true;
  if (a.includes(0) || b.includes(0)) return false;
  const lf = (bytes) => bytes.toString("latin1").replace(/\r\n?/g, "\n");
  return lf(a) === lf(b);
}

/**
 * 작업 폴더의 파일이 색인(다음 커밋에 들어갈 내용)과 같은 내용인지.
 * git이 "수정됨"이라고 해도 내용이 같을 수 있다: npm install이 같은 내용으로
 * package-lock.json을 다시 써서 수정 시각만 바뀌었거나, 줄 끝만 CRLF인 경우다
 * (줄 끝은 .gitattributes가 LF로 고정하므로 커밋될 변경이 아니다).
 */
function unchangedInWorktree(root, path) {
  const file = join(root, path);
  if (!existsSync(file)) return false;
  const staged = spawnSync("git", ["cat-file", "blob", `:${path}`], {
    cwd: root,
    maxBuffer: 256 * 1024 * 1024,
  });
  return staged.status === 0 && sameContent(staged.stdout, readFileSync(file));
}

/**
 * 커밋되지 않은 변경(추적하지 않는 파일 포함)의 목록. 각 항목은 git status의
 * 짧은 형식("XY 경로")이다. 스테이징하지 않은 수정으로 보이지만 내용이 색인과
 * 같은 파일은 변경으로 세지 않는다.
 */
export function dirtyFiles(cwd) {
  const root = gitOrThrow(["rev-parse", "--show-toplevel"], { cwd });
  // 수정 시각만 바뀐 파일을 git이 다시 확인하게 한다(실패해도 아래에서 거른다).
  git(["update-index", "-q", "--refresh"], { cwd: root });
  const out = spawnSync("git", ["status", "--porcelain", "-z"], { cwd: root, encoding: "utf8" });
  if (out.status !== 0) throw new Error(`git status 실패\n${out.stderr}`);
  const fields = out.stdout.split("\0");
  const dirty = [];
  for (let i = 0; i < fields.length; i += 1) {
    const entry = fields[i];
    if (entry.length < 4) continue;
    const state = entry.slice(0, 2);
    const path = entry.slice(3);
    // 이름을 바꾸거나 복사한 항목은 원래 경로가 한 칸 더 온다.
    if (/[RC]/.test(state)) i += 1;
    if (state === " M" && unchangedInWorktree(root, path)) continue;
    dirty.push(`${state} ${path}`);
  }
  return dirty;
}

/** ref가 가리키는 커밋. 없으면 null */
export function resolveRef(ref, cwd) {
  const result = git(["rev-parse", "--verify", "--quiet", `${ref}^{commit}`], { cwd });
  return result.ok ? result.stdout : null;
}

/** a에만 있는 커밋 수와 b에만 있는 커밋 수 */
export function aheadBehind(a, b, cwd) {
  const out = gitOrThrow(["rev-list", "--left-right", "--count", `${a}...${b}`], { cwd });
  const [ahead, behind] = out.split(/\s+/).map(Number);
  return { ahead, behind };
}

/** .git 안의 경로. 워크트리에서도 맞는 위치를 준다. */
export function gitPath(name, cwd) {
  return gitOrThrow(["rev-parse", "--git-path", name], { cwd });
}

/** 멈추는 이유와 다음에 할 일을 알리고 끝낸다. */
export function stop(reason, nextSteps = []) {
  console.error(`\n멈춤: ${reason}`);
  for (const step of nextSteps) console.error(`  - ${step}`);
  console.error("");
  return 1;
}
