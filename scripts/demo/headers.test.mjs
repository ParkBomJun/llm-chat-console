import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { checkHeadersConfig } from "./check-bundle.mjs";
import {
  collectInlineHashes,
  CONFIG_NAME,
  fillConfig,
  inlineHashes,
  SCRIPT_SLOT,
  STYLE_SLOT,
  writeConfig,
} from "./headers.mjs";
import { createDemoServer } from "./serve.mjs";
import { readText } from "../workflow/testkit.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const TEMPLATE = JSON.parse(readText(join(ROOT, CONFIG_NAME)));
const hash = (text) => `'sha256-${createHash("sha256").update(text, "utf8").digest("base64")}'`;

const dirs = [];
function site(files) {
  const dir = mkdtempSync(join(tmpdir(), "demo-headers-"));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, name)), { recursive: true });
    writeFileSync(join(dir, name), content);
  }
  return dir;
}
const PAGE = `<html><head><script>var a = 1;</script><script src="/_next/x.js"></script></head><body><script>self.f=[];\nself.f.push("한글")</script></body></html>`;
const cspOf = (config) => config.globalHeaders["Content-Security-Policy"];
const directive = (csp, name) =>
  csp.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name} `)) ?? "";

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("저장소의 응답 헤더 틀", () => {
  const headers = TEMPLATE.globalHeaders;
  const csp = headers["Content-Security-Policy"];

  it("스크립트와 연결의 출처를 자기 자신으로 제한한다", () => {
    expect(directive(csp, "default-src")).toBe("default-src 'none'");
    expect(directive(csp, "script-src")).toBe(`script-src 'self' ${SCRIPT_SLOT}`);
    expect(directive(csp, "connect-src")).toBe("connect-src 'self'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
  });

  it("다른 사이트에 끼워 넣을 수 없게 한다", () => {
    expect(directive(csp, "frame-ancestors")).toBe("frame-ancestors 'none'");
    expect(headers["X-Frame-Options"]).toBe("DENY");
  });

  it("그 밖의 표준 보안 헤더가 있다", () => {
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Referrer-Policy"]).toBe("no-referrer");
    expect(headers["Strict-Transport-Security"]).toMatch(/^max-age=\d{8,}$/);
    expect(headers["Cross-Origin-Opener-Policy"]).toBe("same-origin");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    for (const name of ["object-src 'none'", "base-uri 'none'", "form-action 'none'"]) {
      expect(csp).toContain(name);
    }
  });

  it("틀을 그대로 올리면 인라인 스크립트가 허용되지 않는다(자리 표시는 출처가 아니다)", () => {
    expect(csp).toContain(SCRIPT_SLOT);
    expect(csp).toContain(STYLE_SLOT);
    expect(JSON.stringify(TEMPLATE).length).toBeLessThan(20_000);
  });
});

describe("인라인 해시 모으기", () => {
  it("인라인 스크립트만 해시하고, 내용을 한 글자도 바꾸지 않는다", () => {
    const { scripts } = inlineHashes(PAGE);

    expect([...scripts].sort()).toEqual(
      [hash("var a = 1;"), hash('self.f=[];\nself.f.push("한글")')].sort()
    );
  });

  it("스타일 태그와 style 속성은 따로 모으고, 속성값의 문자 참조를 푼다", () => {
    const html = `<style>body{margin:0}</style><div style="font-family:&quot;A&quot;,sans-serif">x</div>`;
    const found = inlineHashes(html);

    expect([...found.styles]).toEqual([hash("body{margin:0}")]);
    expect([...found.styleAttributes]).toEqual([hash('font-family:"A",sans-serif')]);
  });

  it("폴더의 모든 HTML을 훑고 겹치는 해시는 한 번만 둔다", () => {
    const dir = site({ "index.html": PAGE, "404.html": PAGE, "sub/page.html": "<script>other()</script>" });

    expect(collectInlineHashes(dir).scripts).toHaveLength(3);
  });
});

describe("응답 헤더 설정 만들기", () => {
  it("자리 표시를 해시로 채우고 나머지 헤더는 그대로 둔다", () => {
    const dir = site({ "index.html": PAGE });

    const config = writeConfig(join(ROOT, CONFIG_NAME), dir);
    const csp = cspOf(config);

    expect(csp).not.toContain("__");
    expect(directive(csp, "script-src")).toBe(
      `script-src 'self' ${[hash("var a = 1;"), hash('self.f=[];\nself.f.push("한글")')].sort().join(" ")}`
    );
    expect(directive(csp, "style-src")).toBe("style-src 'self'");
    expect(config.globalHeaders["X-Frame-Options"]).toBe("DENY");
    expect(JSON.parse(readText(join(dir, CONFIG_NAME)))).toEqual(config);
    expect(checkHeadersConfig(dir)).toEqual([]);
  });

  it("style 속성이 있을 때만 'unsafe-hashes'를 넣고, 'unsafe-inline'은 넣지 않는다", () => {
    const filled = fillConfig(TEMPLATE, { scripts: ["'sha256-a'"], styles: ["'sha256-b'"], styleAttributes: ["'sha256-c'"] });

    expect(directive(cspOf(filled), "style-src")).toBe("style-src 'self' 'sha256-b' 'unsafe-hashes' 'sha256-c'");
    expect(cspOf(filled)).not.toContain("unsafe-inline");
  });

  it("자리 표시가 없는 틀은 거부한다", () => {
    expect(() => fillConfig({ globalHeaders: { "Content-Security-Policy": "default-src 'self'" } }, { scripts: [], styles: [], styleAttributes: [] })).toThrow();
  });
});

describe("결과물의 응답 헤더 검사", () => {
  const write = (dir, csp) =>
    writeFileSync(join(dir, CONFIG_NAME), JSON.stringify({ globalHeaders: { "Content-Security-Policy": csp } }));
  const good = `default-src 'none'; script-src 'self' ${hash("var a = 1;")} ${hash('self.f=[];\nself.f.push("한글")')}; connect-src 'self'; frame-ancestors 'none'`;
  const labels = (dir) => checkHeadersConfig(dir).map((p) => p.label);

  it("설정이 없으면 실패한다", () => {
    expect(labels(site({ "index.html": PAGE }))).toEqual(["응답 헤더 설정이 없음"]);
  });

  it("맞는 설정은 통과한다", () => {
    const dir = site({ "index.html": PAGE });
    write(dir, good);

    expect(labels(dir)).toEqual([]);
  });

  it.each([
    ["자리 표시가 남음", good.replace("'self' ", `'self' ${SCRIPT_SLOT} `), "CSP의 자리 표시가 채워지지 않음"],
    ["unsafe-inline", good.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"), "script-src에 'unsafe-inline'가 있음"],
    ["unsafe-eval", good.replace("script-src 'self'", "script-src 'self' 'unsafe-eval'"), "script-src에 'unsafe-eval'가 있음"],
    ["연결을 밖으로 엶", good.replace("connect-src 'self'", "connect-src 'self' https://api.example.com"), "connect-src가 'self'로 제한되지 않음"],
    ["끼워 넣기 허용", good.replace("frame-ancestors 'none'", "frame-ancestors 'self'"), "frame-ancestors가 'none'로 제한되지 않음"],
  ])("%s → 실패", (_name, csp, label) => {
    const dir = site({ "index.html": PAGE });
    write(dir, csp);

    expect(labels(dir)).toContain(label);
  });

  it("해시가 없는 인라인 스크립트가 결과물에 있으면 실패한다", () => {
    const dir = site({ "index.html": `${PAGE}<script>added()</script>` });
    write(dir, good);

    expect(labels(dir)).toEqual(["해시가 없는 인라인 스크립트 1개"]);
  });
});

describe("확인용 서버", () => {
  async function serve(dir, run) {
    const server = createDemoServer(dir);
    await new Promise((done) => server.listen(0, "127.0.0.1", done));
    try {
      return await run(`http://127.0.0.1:${server.address().port}`);
    } finally {
      await new Promise((done) => server.close(done));
    }
  }

  it("모든 응답에 설정의 헤더를 붙이고, 없는 주소는 404 페이지로 답하며, 폴더 밖과 설정 파일은 주지 않는다", async () => {
    const dir = site({ "index.html": PAGE, "404.html": "<p>none</p>", "_next/a.js": "1" });
    writeConfig(join(ROOT, CONFIG_NAME), dir);

    await serve(dir, async (origin) => {
      const home = await fetch(`${origin}/`);
      expect(home.status).toBe(200);
      expect(home.headers.get("content-security-policy")).toContain("script-src 'self' 'sha256-");
      expect(home.headers.get("x-frame-options")).toBe("DENY");
      const asset = await fetch(`${origin}/_next/a.js`);
      expect(asset.headers.get("x-content-type-options")).toBe("nosniff");
      const missing = await fetch(`${origin}/nope`);
      expect(missing.status).toBe(404);
      expect(await missing.text()).toBe("<p>none</p>");
      expect(missing.headers.get("x-frame-options")).toBe("DENY");
      expect((await fetch(`${origin}/${CONFIG_NAME}`)).status).toBe(404);
      expect((await fetch(`${origin}/..%2f..%2fpackage.json`)).status).toBe(404);
    });
  });
});
