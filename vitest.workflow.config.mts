import { defineConfig } from "vitest/config";

// 작업 흐름 명령과 차단 장치(.githooks), 데모 빌드의 검사와 응답 헤더, 공개 전
// 기록 검사의 테스트. `npm test`가 제품 테스트를
// 끝낸 뒤에 따로 돌린다.
// - 테스트마다 임시 git 저장소를 만들어 커밋과 push를 해 본다. Windows에서는
//   git 프로세스를 띄우는 데 건당 몇 초씩 걸리므로 제한 시간을 넉넉히 둔다.
// - 파일을 하나씩 차례로 돌려, 서로의 git 프로세스 때문에 느려지지 않게 한다.
export default defineConfig({
  test: {
    environment: "node",
    include: [
      "scripts/workflow/**/*.test.mjs",
      "scripts/demo/**/*.test.mjs",
      "scripts/audit/**/*.test.mjs",
    ],
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
