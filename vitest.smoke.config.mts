import { defineConfig } from "vitest/config";

// 실제 제공자 API를 호출하는 수동 확인용 설정. `npm test`에는 포함되지 않는다.
// 실행할 파일은 npm 스크립트가 고른다(smoke:anthropic, smoke:gemini).
export default defineConfig({
  test: {
    environment: "node",
    include: ["scripts/*-smoke.ts"],
    testTimeout: 120_000,
    silent: false,
    reporters: ["verbose"],
  },
});
