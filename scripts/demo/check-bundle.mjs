// 데모 빌드 결과물(out/)에 실제 제공자로 가는 통로가 남아 있지 않은지 본다.
// 제공자 API 주소나 SDK의 표식이 든 파일이 있으면 그 파일 이름을 알리고 실패한다.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

/** 데모 번들에 있으면 안 되는 문자열 */
export const FORBIDDEN = [
  { label: "Anthropic API 주소", text: "api.anthropic.com" },
  { label: "Gemini API 주소", text: "generativelanguage.googleapis.com" },
  { label: "Anthropic SDK의 표식", text: "anthropic-dangerous-direct-browser-access" },
  { label: "Anthropic SDK의 표식", text: "anthropic-version" },
  { label: "Gemini SDK의 표식", text: "x-goog-api-client" },
];

/** 데모 번들에 있어야 하는 것. 없으면 다른 빌드를 검사하고 있는 것이다. */
const REQUIRED_FILE = "index.html";

function listFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? listFiles(path) : [path];
  });
}

/**
 * 폴더를 훑어 문제 목록을 돌려준다(비어 있으면 통과).
 * 각 항목은 { file, label }이며, 걸린 내용 자체는 담지 않는다.
 */
export function checkDemoBundle(outDir) {
  if (!existsSync(join(outDir, REQUIRED_FILE))) {
    return [{ file: REQUIRED_FILE, label: "정적 내보내기 결과물이 없음" }];
  }
  const problems = [];
  for (const path of listFiles(outDir)) {
    const text = readFileSync(path, "latin1");
    for (const { label, text: needle } of FORBIDDEN) {
      if (text.includes(needle)) {
        problems.push({ file: relative(outDir, path), label });
      }
    }
  }
  return problems;
}

export function main(outDir = resolve("out")) {
  const problems = checkDemoBundle(outDir);
  if (problems.length === 0) {
    console.log("데모 번들 검사 통과: 제공자 API 주소와 SDK 표식이 없습니다.");
    return 0;
  }
  console.error("데모 번들 검사 실패:");
  for (const { file, label } of problems) console.error(`  ${file}: ${label}`);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(main(process.argv[2] ? resolve(process.argv[2]) : undefined));
}
