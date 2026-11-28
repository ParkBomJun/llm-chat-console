// 데모 결과물(out/)에 넣을 staticwebapp.config.json을 만든다.
// 저장소의 staticwebapp.config.json은 틀이다. 콘텐츠 보안 정책(CSP)의 자리 표시
// 두 곳을, 결과물의 HTML에 실제로 든 인라인 스크립트와 스타일의 해시로 채운다.
// 인라인 내용은 빌드마다 달라지므로(청크 이름이 들어 있다) 빌드할 때마다 만든다.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const CONFIG_NAME = "staticwebapp.config.json";
export const SCRIPT_SLOT = "__INLINE_SCRIPT_HASHES__";
export const STYLE_SLOT = "__INLINE_STYLE_HASHES__";

const sha256 = (text) =>
  `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

/** 속성값에 쓰인 문자 참조를 브라우저가 읽는 글자로 되돌린다. */
function decodeAttribute(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function listHtml(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return listHtml(path);
    return name.endsWith(".html") ? [path] : [];
  });
}

/**
 * HTML 하나에서 인라인 스크립트, 인라인 스타일 태그, style 속성의 해시를 모은다.
 * 해시는 브라우저가 CSP와 견줄 때 쓰는 값과 같다(내용의 SHA-256, base64).
 */
export function inlineHashes(html) {
  const scripts = new Set();
  const styles = new Set();
  const styleAttributes = new Set();
  for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    if (!/\bsrc\s*=/.test(attrs) && body !== "") scripts.add(sha256(body));
  }
  for (const [, body] of html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
    if (body !== "") styles.add(sha256(body));
  }
  for (const [, value] of html.matchAll(/<[a-z][^>]*?\sstyle="([^"]*)"/gi)) {
    styleAttributes.add(sha256(decodeAttribute(value)));
  }
  return { scripts, styles, styleAttributes };
}

/** 폴더의 모든 HTML에서 해시를 모아 정렬해 돌려준다. */
export function collectInlineHashes(outDir) {
  const all = { scripts: new Set(), styles: new Set(), styleAttributes: new Set() };
  for (const path of listHtml(outDir)) {
    const found = inlineHashes(readFileSync(path, "utf8"));
    for (const key of Object.keys(all)) found[key].forEach((hash) => all[key].add(hash));
  }
  return Object.fromEntries(Object.entries(all).map(([key, set]) => [key, [...set].sort()]));
}

/**
 * 틀의 CSP에 해시를 채운 설정을 만든다.
 * style 속성은 해시만으로는 허용되지 않아 'unsafe-hashes'가 함께 필요하다. 그런
 * 속성이 있을 때만 넣는다. 'unsafe-inline'과 'unsafe-eval'은 쓰지 않는다.
 */
export function fillConfig(template, hashes) {
  const config = structuredClone(template);
  const csp = config.globalHeaders?.["Content-Security-Policy"];
  if (typeof csp !== "string" || !csp.includes(SCRIPT_SLOT) || !csp.includes(STYLE_SLOT)) {
    throw new Error(`${CONFIG_NAME}의 Content-Security-Policy에 자리 표시가 없습니다.`);
  }
  const styleSources = [
    ...hashes.styles,
    ...(hashes.styleAttributes.length > 0 ? ["'unsafe-hashes'", ...hashes.styleAttributes] : []),
  ];
  config.globalHeaders["Content-Security-Policy"] = csp
    .replace(SCRIPT_SLOT, hashes.scripts.join(" "))
    .replace(STYLE_SLOT, styleSources.join(" "))
    .replace(/ +/g, " ")
    .replace(/ ;/g, ";");
  return config;
}

/** 틀을 읽어 결과물 폴더에 채운 설정을 쓴다. 쓴 설정을 돌려준다. */
export function writeConfig(templatePath, outDir) {
  const template = JSON.parse(readFileSync(templatePath, "utf8"));
  const config = fillConfig(template, collectInlineHashes(outDir));
  writeFileSync(join(outDir, CONFIG_NAME), `${JSON.stringify(config, null, 2)}\n`);
  return config;
}
