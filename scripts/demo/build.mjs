// 데모 빌드: mock 전용 정적 사이트를 out/에 만들고 결과물을 검사한다.
// 환경 변수를 여기서 켜므로 Windows와 WSL에서 같은 명령으로 돈다.
import { spawnSync } from "node:child_process";
import { rmSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { main as checkBundle } from "./check-bundle.mjs";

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

process.exit(checkBundle(outDir));
