import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readTextFile } from "./providers/anthropic.testkit";
import * as real from "./real";
import * as demo from "./real.demo";

const here = dirname(fileURLToPath(import.meta.url));
const KEY = "test-key-not-a-real-credential";

describe("실제 제공자 어댑터 모듈", () => {
  it("로컬 빌드용 모듈은 두 제공자의 어댑터를 만든다", () => {
    expect(real.REAL_PROVIDERS_BUNDLED).toBe(true);
    expect(real.realAdapterFactory("anthropic")?.(KEY).id).toBe("anthropic");
    expect(real.realAdapterFactory("gemini")?.(KEY).id).toBe("gemini");
    expect(real.realAdapterFactory("mock")).toBeNull();
  });

  it("데모용 모듈은 어떤 제공자에도 어댑터를 만들지 않는다", () => {
    expect(demo.REAL_PROVIDERS_BUNDLED).toBe(false);
    for (const provider of ["anthropic", "gemini", "mock", "other"]) {
      expect(demo.realAdapterFactory(provider)).toBeNull();
    }
  });

  it("두 모듈은 같은 이름을 내보낸다(바꿔 끼워도 가져오는 쪽이 깨지지 않는다)", () => {
    expect(Object.keys(demo).sort()).toEqual(Object.keys(real).sort());
  });

  it("데모용 모듈은 형 말고는 아무것도 가져오지 않는다", () => {
    const source = readTextFile(join(here, "real.demo.ts"));
    const imports = source.split("\n").filter((line) => /^\s*import\b/.test(line));

    expect(imports).toEqual(['import type { ProviderAdapter } from "./types";']);
    expect(source).not.toMatch(/require\(|import\(/);
  });

  it("빌드 설정이 데모에서 바꿔 끼우는 대상이 이 파일들이다", () => {
    const config = readTextFile(join(here, "../../next.config.ts"));

    expect(config).toContain('"@/core/real": "./src/core/real.demo.ts"');
    expect(config).toContain('process.env.NEXT_PUBLIC_DEMO_MODE === "1"');
  });

  it("@/core는 실제 어댑터를 내보내지 않는다(SDK가 딸려 오지 않게)", async () => {
    const core = await import("./index");

    expect(Object.keys(core).filter((name) => /Anthropic|Gemini/i.test(name))).toEqual([
      "ANTHROPIC_MODELS",
      "GEMINI_MODELS",
    ]);
  });
});
