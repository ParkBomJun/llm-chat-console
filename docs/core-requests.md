# 코어·훅 담당자에게 요청하는 변경 사항

이전 4건의 요청은 `docs/ui-requests.md`에 안내된 대로 모두 반영된 것을 확인하여 이 문서에서 지웠습니다. 이번 단계 화면 반영 후 남겨 두는 후속 안내 및 선택적 개선 사항입니다.

## 1. `FakeErrorData`의 `errorCode`, `retryable` 필수 전환 가능 (`src/types/console.ts`)

- `ErrorNoticeCard.tsx`에서 문자열 추론 로직을 모두 제거했고, `src/components/ui-console.test.tsx`의 모든 오류 픽스처에도 `errorCode`, `providerCode`, `retryable`을 명시했습니다. 이제 `FakeErrorData`에서 `errorCode`와 `retryable`을 필수 필드로 바꾸셔도 됩니다.

## 2. 모델 무료 등급 여부 메타데이터 (`src/core/types.ts`, `src/core/models.ts`)

- 현재 화면(`telemetryFormat.ts`)에서 `gemini-4-hydrogen`과 `gemini-3.5-flash-lite` 두 모델 ID를 기준으로 "유료 요금 기준" 배지를 붙이고 있습니다. `ModelPricing`에 `hasFreeTier?: boolean` 필드를 두어 모델 정의와 함께 관리하면 제공자·모델이 추가될 때도 화면 수정이 필요 없습니다.

## 3. 미실행 도구 호출(`skipped`) 사유 필드 (`src/types/console.ts`, `src/hooks/useToolTurns.ts`)

- 현재 `ToolCallState.status === "skipped"`일 때 화면은 같은 턴 뒤에 `loopStop`(`reason: "limit"`) 메시지가 있는지 또는 중단 문구가 있는지로 `실행 안 함(한도)`와 `실행 안 함(중단)`을 구분합니다. `ToolCallState`에 `skipReason?: "limit" | "aborted"`가 함께 기록되면 메시지 문맥 없이 호출 자체만으로 표시할 수 있습니다.
