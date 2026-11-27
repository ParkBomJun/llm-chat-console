import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// src/core는 React와 무관하므로 node에서 돌린다.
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
      "src/components/**/*.test.tsx",
    ],
  },
});
