import { createAnthropicAdapter } from "./providers/anthropic";
import { createGeminiAdapter } from "./providers/gemini";
import type { ProviderAdapter } from "./types";

/**
 * 실제 제공자의 어댑터를 만드는 함수를 준다. 모르는 제공자면 null.
 *
 * 제공자 SDK를 끌어오는 곳은 이 파일뿐이다. 데모 빌드에서는 번들러가 이 파일
 * 대신 real.demo.ts를 싣는다(next.config.ts). 그래서 `@/core`의 다른 내보내기와
 * 섞지 않고 `@/core/real`로 따로 가져온다.
 */
export function realAdapterFactory(
  provider: string
): ((apiKey: string) => ProviderAdapter) | null {
  if (provider === "anthropic") {
    return (apiKey) => createAnthropicAdapter({ apiKey });
  }
  if (provider === "gemini") {
    return (apiKey) => createGeminiAdapter({ apiKey });
  }
  return null;
}

/** 이 빌드에 실제 제공자 어댑터가 들어 있는지 */
export const REAL_PROVIDERS_BUNDLED = true;
