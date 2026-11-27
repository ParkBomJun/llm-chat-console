// npm run setup: 클론마다 한 번 실행한다. 차단 장치(.githooks)를 켠다.
import { fileURLToPath } from "node:url";
import { git, gitOrThrow, gitPath } from "./lib.mjs";

export const HOOKS_PATH = ".githooks";
const NOREPLY = /@users\.noreply\.github\.com$/;

/** 끝낼 때의 종료 코드를 돌려준다(0이면 성공). */
export function setup({ cwd = process.cwd() } = {}) {
  gitOrThrow(["config", "core.hooksPath", HOOKS_PATH], { cwd });
  console.log(`차단 장치를 켰습니다 (core.hooksPath = ${HOOKS_PATH}).`);
  console.log("  - 커밋할 때: 작성자 이메일, API 키 형태의 문자열, 개인 금지 목록을 검사합니다.");
  console.log("  - push할 때: npm run ship을 거치지 않은 push를 막습니다.");

  // 이메일 값은 출력하지 않는다. 맞는지만 알려 준다.
  const email = git(["config", "user.email"], { cwd }).stdout;
  console.log("");
  if (NOREPLY.test(email)) {
    console.log("작성자 이메일: GitHub noreply 주소로 설정돼 있습니다.");
  } else {
    console.log("!! 작성자 이메일이 GitHub noreply 주소가 아닙니다. 이대로는 커밋이 거부됩니다.");
    console.log('   git config user.email "<번호>+<계정>@users.noreply.github.com"');
  }

  // 금지 목록은 저장소에 올라가지 않는 개인 파일이다. 여기서는 읽지 않고 위치만 알린다.
  const patterns = gitPath("info/forbidden-patterns", cwd);
  console.log("");
  console.log("개인 금지 목록(선택):");
  console.log(`  ${patterns} 파일을 직접 만들어, 커밋에 들어가면 안 되는 문자열을`);
  console.log("  한 줄에 하나씩 적습니다(실명, PC 사용자 이름, 개인 이메일, 로컬 경로 등).");
  console.log("  - 적은 그대로의 문자열을 대소문자 구분 없이 찾습니다(정규식이 아닙니다).");
  console.log("  - 빈 줄과 #으로 시작하는 줄은 건너뜁니다.");
  console.log("  - 이 파일은 .git 안에 있어 커밋되거나 push되지 않습니다.");
  console.log("  - 메모장으로 만들어도 됩니다. 저장할 때 인코딩은 UTF-8로 둡니다.");
  console.log("  - 이 명령과 차단 장치는 파일의 내용을 화면에 출력하지 않습니다.");
  console.log("");
  console.log("만든 뒤 npm run doctor로 설정과 목록이 제대로 걸리는지 확인합니다.");
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = setup();
}
