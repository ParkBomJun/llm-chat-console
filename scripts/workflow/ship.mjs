// npm run ship: lint, test, build가 모두 통과한 커밋만 원격에 올린다.
// 공개 사이트용 데모 빌드(build:demo)도 함께 통과해야 한다.
import { rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  currentBranch,
  dirtyFiles,
  gitOrThrow,
  gitPath,
  runVisible,
  stop,
} from "./lib.mjs";

/** pre-push 훅이 확인하는 표시 파일. ship이 검사한 커밋의 해시를 적는다. */
export const SHIP_MARKER = "ship-ok";

export const DEFAULT_CHECKS = [
  { name: "lint", command: "npm", args: ["run", "lint"] },
  { name: "test", command: "npm", args: ["test"] },
  { name: "build", command: "npm", args: ["run", "build"] },
  // 공개 사이트에 올리는 mock 전용 빌드. 결과물에 제공자 API 주소가 없는지도 본다.
  { name: "build:demo", command: "npm", args: ["run", "build:demo"] },
];

/** 끝낼 때의 종료 코드를 돌려준다(0이면 성공). */
export function ship({ cwd = process.cwd(), checks = DEFAULT_CHECKS } = {}) {
  const branch = currentBranch(cwd);
  if (branch === "HEAD") {
    return stop("브랜치 위에 있지 않습니다(detached HEAD).", ["올릴 브랜치로 옮긴 뒤 다시 실행합니다."]);
  }
  // 검사는 작업 폴더의 파일로 돌므로, 커밋과 내용이 같아야 검사한 것을 올리게 된다.
  const dirty = dirtyFiles(cwd);
  if (dirty.length > 0) {
    return stop(`작업 폴더에 커밋하지 않은 변경이 ${dirty.length}건 있습니다.`, [
      "검사한 내용과 올리는 내용이 같도록, 커밋하거나 되돌린 뒤 다시 실행합니다.",
    ]);
  }

  for (const [i, check] of checks.entries()) {
    console.log(`\n${i + 1}/${checks.length} ${check.name}`);
    if (!runVisible(check.command, check.args, { cwd })) {
      return stop(`${check.name}가 실패해 push하지 않았습니다.`, [
        "위 출력의 오류를 고쳐 커밋한 뒤 다시 실행합니다.",
      ]);
    }
  }
  if (dirtyFiles(cwd).length > 0) {
    return stop("검사를 돌리는 동안 파일이 바뀌어 push하지 않았습니다.", [
      "git status로 바뀐 파일을 확인하고, 커밋하거나 되돌린 뒤 다시 실행합니다.",
    ]);
  }

  const head = gitOrThrow(["rev-parse", "HEAD"], { cwd });
  const marker = resolve(cwd, gitPath(SHIP_MARKER, cwd));
  writeFileSync(marker, `${head}\n`);
  try {
    console.log(`\n검사를 모두 통과했습니다. ${branch}를 origin에 올립니다.`);
    const pushed = runVisible(
      "git",
      ["push", "origin", `HEAD:refs/heads/${branch}`],
      { cwd }
    );
    if (!pushed) {
      return stop("git push가 실패했습니다.", [
        "원격이 앞서 있으면 npm run sync(또는 git pull)로 맞춘 뒤 다시 실행합니다.",
      ]);
    }
  } finally {
    rmSync(marker, { force: true });
  }
  console.log(`\n완료: ${branch} (${head.slice(0, 7)})를 올렸습니다.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = ship();
}
