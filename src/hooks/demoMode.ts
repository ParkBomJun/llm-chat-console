/**
 * 데모 빌드인지. 공개 사이트에 올리는 mock 전용 빌드에서 true다.
 *
 * 빌드할 때 환경 변수 NEXT_PUBLIC_DEMO_MODE=1로 켠다(`npm run build:demo`).
 * Next.js가 이 값을 번들에 상수로 박아 넣으므로, 빌드한 뒤에는 바꿀 수 없다.
 * 켜면 키를 받지 않고, 실제 제공자의 어댑터를 만들지 않는다.
 */
export function isDemoMode(): boolean {
  return process.env.NEXT_PUBLIC_DEMO_MODE === "1";
}

/**
 * 화면에 보여 줄 저장소 주소. 빌드할 때 NEXT_PUBLIC_REPOSITORY_URL로 준다.
 * 주지 않았거나 https 주소가 아니면 null이다.
 */
export function repositoryUrl(): string | null {
  const value = process.env.NEXT_PUBLIC_REPOSITORY_URL?.trim() ?? "";
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}
