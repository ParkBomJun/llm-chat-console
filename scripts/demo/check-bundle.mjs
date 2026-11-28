// 데모 빌드 결과물(out/)에 실제 제공자로 가는 통로가 남아 있지 않은지 본다.
// 제공자 API 주소나 SDK의 표식이 든 파일이 있으면 그 파일 이름을 알리고 실패한다.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { collectInlineHashes, CONFIG_NAME, SCRIPT_SLOT, STYLE_SLOT } from "./headers.mjs";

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

/**
 * 결과물의 응답 헤더 설정을 본다: 파일이 있는지, CSP의 자리 표시가 모두
 * 채워졌는지, 스크립트를 느슨하게 여는 값이 없는지, 결과물의 인라인 스크립트가
 * 모두 해시로 허용돼 있는지.
 */
export function checkHeadersConfig(outDir) {
  const file = CONFIG_NAME;
  const path = join(outDir, file);
  if (!existsSync(path)) return [{ file, label: "응답 헤더 설정이 없음" }];
  const problems = [];
  const csp = JSON.parse(readFileSync(path, "utf8")).globalHeaders?.["Content-Security-Policy"];
  if (typeof csp !== "string") return [{ file, label: "Content-Security-Policy가 없음" }];
  if (csp.includes(SCRIPT_SLOT) || csp.includes(STYLE_SLOT)) {
    problems.push({ file, label: "CSP의 자리 표시가 채워지지 않음" });
  }
  const directive = (name) =>
    csp.split(";").map((part) => part.trim().split(/\s+/)).find((p) => p[0] === name) ?? [];
  for (const loose of ["'unsafe-inline'", "'unsafe-eval'", "*", "https:", "http:", "data:", "blob:"]) {
    if (directive("script-src").includes(loose)) {
      problems.push({ file, label: `script-src에 ${loose}가 있음` });
    }
  }
  for (const [name, expected] of [["script-src", "'self'"], ["connect-src", "'self'"], ["frame-ancestors", "'none'"]]) {
    const sources = directive(name).slice(1);
    const ok = name === "script-src" ? sources.includes(expected) : sources.join(" ") === expected;
    if (!ok) problems.push({ file, label: `${name}가 ${expected}로 제한되지 않음` });
  }
  const allowed = new Set(directive("script-src"));
  const missing = collectInlineHashes(outDir).scripts.filter((hash) => !allowed.has(hash));
  if (missing.length > 0) {
    problems.push({ file, label: `해시가 없는 인라인 스크립트 ${missing.length}개` });
  }
  return problems;
}

export function main(outDir = resolve("out")) {
  const problems = [...checkDemoBundle(outDir), ...checkHeadersConfig(outDir)];
  if (problems.length === 0) {
    console.log("데모 번들 검사 통과: 제공자 API 주소와 SDK 표식이 없고, 응답 헤더 설정이 맞습니다.");
    return 0;
  }
  console.error("데모 번들 검사 실패:");
  for (const { file, label } of problems) console.error(`  ${file}: ${label}`);
  return 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exit(main(process.argv[2] ? resolve(process.argv[2]) : undefined));
}
