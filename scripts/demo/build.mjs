// 데모 빌드: mock 전용 정적 사이트를 out/에 만들고, 배포용 응답 헤더 설정을
// 결과물에 넣은 뒤 결과물을 검사한다.
// 환경 변수를 여기서 켜므로 Windows와 WSL에서 같은 명령으로 돈다.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { main as checkBundle } from "./check-bundle.mjs";
import { CONFIG_NAME, writeConfig } from "./headers.mjs";

const require = createRequire(import.meta.url);
const outDir = resolve("out");

// 지난 결과물이 남아 검사를 통과시키는 일이 없게 먼저 지운다.
rmSync(outDir, { recursive: true, force: true });

const built = spawnSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build"],
  { stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_DEMO_MODE: "1" } }
);
if (built.status !== 0) process.exit(built.status ?? 1);

// 인라인 스크립트의 해시를 채운 응답 헤더 설정을 결과물의 루트에 둔다.
writeConfig(resolve(CONFIG_NAME), outDir);
console.log(`응답 헤더 설정을 만들었습니다: out/${CONFIG_NAME}`);

process.exit(checkBundle(outDir));
