// 작업 흐름 명령(sync, ship, where, setup)이 함께 쓰는 도구.
// Windows PowerShell과 WSL 양쪽에서 돌도록 셸 문법 없이 프로세스만 띄운다.
import { spawnSync } from "node:child_process";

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

/** 커밋되지 않은 변경(추적하지 않는 파일 포함)의 목록 */
export function dirtyFiles(cwd) {
  const out = gitOrThrow(["status", "--porcelain"], { cwd });
  return out ? out.split("\n") : [];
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
