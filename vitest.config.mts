import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// src/core는 React와 무관하므로 node에서 돌린다.
// scripts/workflow는 작업 흐름 명령과 차단 장치(.githooks)의 테스트다.
// src/hooks와 src/components 테스트는 파일 맨 위의
// `@vitest-environment jsdom` 주석으로 jsdom을 고른다.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    environment: "node",
    include: [
      "src/core/**/*.test.ts",
      "src/hooks/**/*.test.ts",
      "src/storage/**/*.test.ts",
      "scripts/workflow/**/*.test.mjs",
      "src/components/**/*.test.tsx",
    ],
  },
});
