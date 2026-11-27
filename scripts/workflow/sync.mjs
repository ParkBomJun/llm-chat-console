// npm run sync: 상대 브랜치의 최신 작업을 가져와 병합하고 의존성을 맞춘다.
import { fileURLToPath } from "node:url";
import {
  currentBranch,
  dirtyFiles,
  git,
  resolveRef,
  runVisible,
  stop,
  WORK_BRANCHES,
} from "./lib.mjs";

/** 끝낼 때의 종료 코드를 돌려준다(0이면 성공). */
export function sync({ cwd = process.cwd(), install = true } = {}) {
  const branch = currentBranch(cwd);
  if (!WORK_BRANCHES.includes(branch)) {
    return stop(`지금 브랜치는 ${branch}입니다. sync는 core나 ui에서만 씁니다.`, [
      "git switch core 또는 git switch ui로 옮긴 뒤 다시 실행합니다.",
    ]);
  }
  const other = branch === "core" ? "ui" : "core";

  const dirty = dirtyFiles(cwd);
  if (dirty.length > 0) {
    return stop(`작업 폴더에 커밋하지 않은 변경이 ${dirty.length}건 있습니다.`, [
      "git status로 무엇이 바뀌었는지 봅니다.",
      "남길 변경이면 커밋하고, 버릴 변경이면 되돌린 뒤 다시 실행합니다.",
    ]);
  }

  console.log("1/3 원격에서 가져오는 중 (git fetch origin)");
  const fetched = git(["fetch", "origin", "--prune"], { cwd });
  if (!fetched.ok) {
    return stop("git fetch origin이 실패했습니다.", [fetched.stderr || "네트워크와 원격 주소를 확인합니다."]);
  }

  const remote = `origin/${other}`;
  if (!resolveRef(remote, cwd)) {
    return stop(`${remote}가 원격에 없습니다.`, [
      `${other} 브랜치를 쓰는 클론에서 npm run ship으로 먼저 올립니다.`,
    ]);
  }

  console.log(`2/3 ${remote}를 ${branch}에 병합하는 중`);
  const merged = git(["merge", "--no-edit", remote], { cwd });
  if (!merged.ok) {
    const conflicts = git(["diff", "--name-only", "--diff-filter=U"], { cwd }).stdout;
    if (!conflicts) {
      return stop(`${remote} 병합이 실패했습니다.`, [merged.stderr || merged.stdout]);
    }
    return stop(`${remote}를 병합하다 충돌이 났습니다.`, [
      `충돌한 파일: ${conflicts.split("\n").join(", ")}`,
      "파일을 열어 충돌 표시(<<<<<<<, >>>>>>>)를 정리하고 git add 한 뒤 git commit 합니다.",
      "병합을 없던 일로 하려면 git merge --abort를 실행합니다.",
      "정리한 뒤 npm install을 직접 한 번 실행합니다.",
    ]);
  }
  console.log(merged.stdout.split("\n").slice(-1)[0] || "병합할 것이 없습니다.");

  if (install) {
    console.log("3/3 의존성을 맞추는 중 (npm install)");
    if (!runVisible("npm", ["install"], { cwd })) {
      return stop("npm install이 실패했습니다.", ["위 출력의 오류를 확인합니다."]);
    }
  }
  console.log(`\n완료: ${branch}에 ${remote}까지 들어왔습니다.`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = sync();
}
