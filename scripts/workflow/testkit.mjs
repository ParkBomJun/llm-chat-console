// 임시 저장소를 만들어 차단 장치와 명령을 시험하는 도구.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/**
 * 저장소의 글자 파일을 줄 끝을 LF로 맞춰 읽는다. Windows 클론에서 CRLF로
 * 받아졌어도 테스트가 같은 글자를 보게 한다. scripts의 테스트는 파일 내용을
 * 읽을 때 readFileSync 대신 이것을 쓴다(eol.test.mjs가 지킨다).
 */
export function readText(path) {
  return readFileSync(path, "utf8").replace(/\r\n?/g, "\n");
}
export const GOOD_EMAIL = "12345+tester@users.noreply.github.com";

const created = [];

/** 이 테스트가 만든 임시 폴더를 모두 지운다. */
export function cleanup() {
  for (const dir of created.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
  }
}

function tempDir(prefix) {
  const dir = mkdtempSync(join(tmpdir(), `${prefix}-`));
  created.push(dir);
  return dir;
}

/** 사용자의 전역 git 설정과 바깥 훅의 환경 변수가 섞이지 않게 한 환경 */
function isolatedEnv(extra = {}) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_"))
  );
  return {
    ...env,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: join(tmpdir(), "no-such-gitconfig"),
    GIT_TERMINAL_PROMPT: "0",
    ...extra,
  };
}

/** git을 돌려 종료 코드와 출력(표준 출력 + 오류 출력)을 돌려준다. */
export function git(cwd, args, env) {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    env: isolatedEnv(env),
  });
  return {
    status: result.status,
    output: `${result.stdout ?? ""}${result.stderr ?? ""}`,
    stdout: (result.stdout ?? "").trim(),
  };
}

export function write(cwd, name, content) {
  mkdirSync(dirname(join(cwd, name)), { recursive: true });
  writeFileSync(join(cwd, name), content);
}

/** 파일을 쓰고 커밋을 시도한다. */
export function commitFile(cwd, name, content, message = "add file", extraArgs = []) {
  write(cwd, name, content);
  git(cwd, ["add", "--", name]);
  return git(cwd, ["commit", "-m", message, ...extraArgs]);
}

/**
 * 차단 장치를 켠 임시 저장소. 원격 역할의 bare 저장소(origin)가 붙어 있고
 * core 브랜치에 첫 커밋이 올라가 있다.
 */
export function makeRepo({ email = GOOD_EMAIL } = {}) {
  const origin = tempDir("wf-origin");
  git(origin, ["init", "--bare", "--initial-branch=core"]);
  const repo = tempDir("wf-repo");
  git(repo, ["init", "--initial-branch=core"]);
  git(repo, ["config", "user.name", "Tester"]);
  git(repo, ["config", "user.email", GOOD_EMAIL]);
  git(repo, ["config", "core.autocrlf", "false"]);
  git(repo, ["remote", "add", "origin", origin]);
  // 훅을 옮긴 뒤 줄 끝을 LF로 맞춘다(실행 권한은 복사한 그대로 남는다). 이
  // 클론에 CRLF로 받아져 있어도 임시 저장소에서는 배포되는 모양(LF)으로 돈다.
  cpSync(join(REPO_ROOT, ".githooks"), join(repo, ".githooks"), { recursive: true });
  for (const name of readdirSync(join(repo, ".githooks"))) {
    const path = join(repo, ".githooks", name);
    writeFileSync(path, readText(path));
  }
  git(repo, ["config", "core.hooksPath", ".githooks"]);
  git(repo, ["add", "."]);
  git(repo, ["commit", "-m", "init"]);
  git(repo, ["push", "--no-verify", "origin", "core"]);
  git(repo, ["config", "user.email", email]);
  return { repo, origin };
}

/** origin을 받아 온 두 번째 클론(다른 작업자 역할) */
export function cloneOf(origin, branch) {
  const dir = tempDir("wf-clone");
  git(dir, ["clone", origin, "."]);
  git(dir, ["config", "user.name", "Tester"]);
  git(dir, ["config", "user.email", GOOD_EMAIL]);
  git(dir, ["switch", "-c", branch]);
  return dir;
}

/** 개인 금지 목록을 만든다(.git/info/forbidden-patterns). */
export function setForbidden(repo, text) {
  write(repo, ".git/info/forbidden-patterns", text);
}

export const remoteHead = (origin, branch) =>
  git(origin, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`]).stdout;

/** 테스트 안에서 명령 함수를 돌릴 때, 그 저장소만 보도록 환경을 잠깐 바꾼다. */
export function withIsolatedGit(run) {
  const saved = { ...process.env };
  for (const key of Object.keys(process.env)) {
    if (key.startsWith("GIT_")) delete process.env[key];
  }
  Object.assign(process.env, isolatedEnv());
  try {
    return run();
  } finally {
    for (const key of Object.keys(process.env)) delete process.env[key];
    Object.assign(process.env, saved);
  }
}
