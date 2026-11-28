// 데모 결과물(out/)을 배포할 때와 같은 응답 헤더로 띄운다. 확인용이다.
// out/staticwebapp.config.json의 globalHeaders를 모든 응답에 붙이고, 없는 경로는
// responseOverrides의 404 페이지로 답한다. 자기 컴퓨터(127.0.0.1)에서만 듣는다.
import { existsSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { CONFIG_NAME } from "./headers.mjs";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** 요청 경로에 맞는 파일. 폴더 밖을 가리키거나 없으면 null */
function resolveFile(root, urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const target = normalize(join(root, decoded));
  if (target !== root && !target.startsWith(root + sep)) return null;
  for (const candidate of [target, `${target}.html`, join(target, "index.html")]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

export function createDemoServer(outDir = resolve("out")) {
  const root = resolve(outDir);
  const config = JSON.parse(readFileSync(join(root, CONFIG_NAME), "utf8"));
  const headers = config.globalHeaders ?? {};
  const notFound = config.responseOverrides?.["404"]?.rewrite;

  return createServer((request, response) => {
    let file = null;
    let status = 200;
    try {
      // 설정 파일은 배포 서비스가 읽고 내보내지 않는다.
      const path = request.url ?? "/";
      file = path.split("?")[0] === `/${CONFIG_NAME}` ? null : resolveFile(root, path);
    } catch {
      file = null;
    }
    if (!file) {
      status = 404;
      file = notFound ? resolveFile(root, notFound) : null;
    }
    response.writeHead(status, {
      ...headers,
      "Content-Type": file ? (TYPES[extname(file)] ?? "application/octet-stream") : "text/plain",
    });
    response.end(file ? readFileSync(file) : "Not Found");
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.env.PORT ?? 4173);
  createDemoServer().listen(port, "127.0.0.1", () => {
    console.log(`데모 결과물을 배포용 헤더로 띄웠습니다: http://127.0.0.1:${port}`);
  });
}
