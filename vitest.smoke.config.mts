import { defineConfig } from "vitest/config";

// 실제 Anthropic API를 호출하는 수동 확인용 설정. `npm test`에는 포함되지 않는다.
export default defineConfig({
  test: {
    environment: "node",
    include: ["scripts/anthropic-smoke.ts"],
    testTimeout: 120_000,
    silent: false,
    reporters: ["verbose"],
  },
});
