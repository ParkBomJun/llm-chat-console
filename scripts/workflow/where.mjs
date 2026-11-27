// npm run where: 두 작업 브랜치가 지금 어디에 있는지 한눈에 보여 준다.
import { fileURLToPath } from "node:url";
import {
  aheadBehind,
  currentBranch,
  dirtyFiles,
  git,
  resolveRef,
  WORK_BRANCHES,
} from "./lib.mjs";

const short = (sha) => (sha ? sha.slice(0, 7) : "없음");

/** 터미널에서 차지하는 칸 수. 한글 같은 넓은 글자는 두 칸으로 센다. */
const width = (text) =>
  [...String(text)].reduce((n, ch) => n + (ch.codePointAt(0) >= 0x1100 ? 2 : 1), 0);

export function table(rows) {
  const widths = rows[0].map((_, i) => Math.max(...rows.map((r) => width(r[i]))));
  return rows
    .map((row) =>
      row
        .map((cell, i) => String(cell) + " ".repeat(widths[i] - width(cell)))
        .join("  ")
        .trimEnd()
    )
    .join("\n");
}

/** 보여 줄 글을 만든다. 테스트에서 그대로 검사한다. */
export function describe({ cwd = process.cwd(), fetch = true } = {}) {
  const lines = [];
  if (fetch && !git(["fetch", "origin", "--prune"], { cwd }).ok) {
    lines.push("!! git fetch origin이 실패했습니다. 아래 원격 정보는 예전 것일 수 있습니다.", "");
  }

  const dirty = dirtyFiles(cwd);
  lines.push(`현재 브랜치: ${currentBranch(cwd)}`);
  lines.push(
    `작업 폴더: ${dirty.length === 0 ? "깨끗함" : `커밋하지 않은 변경 ${dirty.length}건`}`
  );
  const hooks = git(["config", "--get", "core.hooksPath"], { cwd }).stdout;
  lines.push(`차단 장치: ${hooks === ".githooks" ? "켜짐" : "꺼짐 (npm run setup을 실행하세요)"}`, "");

  const rows = [["브랜치", "로컬", "원격(origin)", "올리지 않은 커밋", "받지 않은 커밋"]];
  const warnings = [];
  for (const branch of WORK_BRANCHES) {
    const local = resolveRef(`refs/heads/${branch}`, cwd);
    const remote = resolveRef(`refs/remotes/origin/${branch}`, cwd);
    let unpushed = "-";
    let unpulled = "-";
    if (local && remote) {
      const diff = aheadBehind(local, remote, cwd);
      unpushed = diff.ahead;
      unpulled = diff.behind;
    } else if (local) {
      unpushed = "전부(원격에 없음)";
    }
    if (local && unpushed !== 0 && unpushed !== "-") {
      warnings.push(
        `!! ${branch}: 이 클론에 올리지 않은 커밋이 있습니다 (${unpushed}). npm run ship으로 올리세요.`
      );
    }
    rows.push([branch, short(local), short(remote), unpushed, unpulled]);
  }
  lines.push(table(rows), "");

  const [core, ui] = WORK_BRANCHES.map((b) => resolveRef(`refs/remotes/origin/${b}`, cwd));
  if (core && ui) {
    const diff = aheadBehind(core, ui, cwd);
    lines.push(
      `원격 기준: core에만 있는 커밋 ${diff.ahead}개, ui에만 있는 커밋 ${diff.behind}개`
    );
    if (diff.ahead + diff.behind > 0) {
      lines.push("  서로의 작업을 받으려면 각 클론에서 npm run sync를 실행합니다.");
    }
    lines.push("");
  }

  lines.push(...warnings);
  if (warnings.length > 0) lines.push("");
  lines.push(
    "참고: 다른 클론에만 있고 아직 올리지 않은 커밋은 여기서 보이지 않습니다.",
    "      그 클론에서도 npm run where를 실행해 확인하세요."
  );
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  console.log(describe());
}
