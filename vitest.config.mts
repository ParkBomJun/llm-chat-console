import { defineConfig } from "vitest/config";

// src/core는 React와 무관하므로 브라우저 환경 없이 node에서 돌린다.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/core/**/*.test.ts"],
  },
});
