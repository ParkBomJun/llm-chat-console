import type { NextConfig } from "next";

// 데모 빌드: 공개 사이트에 올리는 mock 전용 빌드. `npm run build:demo`가 이 값을
// 켠다. 켜면 정적 파일로 내보내고(out/), 실제 제공자의 어댑터와 SDK가 든
// 모듈을 빈 모듈로 바꿔 번들에 들어가지 않게 한다.
const isDemo = process.env.NEXT_PUBLIC_DEMO_MODE === "1";

const nextConfig: NextConfig = {
  devIndicators: false,
  // 정적 내보내기에는 서버가 없어 부분 사전 렌더링(Cache Components)을 켤 수
  // 없다. 켜 두면 빌드가 "PPR cannot be enabled in export mode"로 멈춘다.
  ...(isDemo
    ? { output: "export" as const }
    : { cacheComponents: true, partialPrefetching: true }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
    ...(isDemo
      ? { resolveAlias: { "@/core/real": "./src/core/real.demo.ts" } }
      : {}),
  },
};

export default nextConfig;
