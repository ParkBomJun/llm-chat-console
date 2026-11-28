import type { ProviderAdapter } from "./types";

/**
 * 데모 빌드에서 real.ts 자리에 들어가는 파일. 제공자 SDK를 가져오지 않으며,
 * 어떤 제공자에도 어댑터를 만드는 함수를 주지 않는다.
 */
export function realAdapterFactory(
  provider: string
): ((apiKey: string) => ProviderAdapter) | null {
  void provider;
  return null;
}

/** 이 빌드에 실제 제공자 어댑터가 들어 있는지 */
export const REAL_PROVIDERS_BUNDLED = false;
