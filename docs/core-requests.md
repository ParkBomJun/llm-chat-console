# 코어·훅 담당자에게 요청하는 변경 사항

화면(`src/components/**`, `src/app/**`) 작업 중 담당 경계를 지키기 위해 직접 수정하지 않고 남겨 두는 요청 목록입니다. 현재 화면은 기존 계약만으로도 정상 동작하도록 호환 처리해 두었습니다.

## 1. 오류 상태 타입에 `code`, `providerCode`, `retryable` 분리 보존 (`src/types/console.ts`, `src/hooks/conversationUpdates.ts`)

- **현황**: `applyProviderEvent`의 `error` 분기에서 `code: event.error.providerCode ?? event.error.code`로 합쳐 저장하고 있어, `ProviderError.code`(`auth`, `rate_limit`, `overloaded`, `network`, `invalid_request`, `unknown`)와 제공자 원본 식별자(`providerCode`), 재시도 가능 여부(`retryable`)가 단일 문자열 필드로 합쳐집니다.
- **요청**: `docs/ui-requests.md` 4절에서 제안해 주신 것처럼 `FakeErrorData`에 아래 필드를 분리해 실어 주시면 화면에서 문자열 역추론 없이 계약 필드만으로 분기할 수 있습니다.
  - `errorCode: ProviderErrorCode` (또는 `code: ProviderErrorCode`)
  - `providerCode?: string`
  - `retryable: boolean`

## 2. 전체 등록 모델 목록 공개 상수 (`src/core/models.ts`, `src/core/index.ts`)

- **현황**: 비활성 제공자 모델까지 드롭다운에서 제공자별로 묶어 비활성 사유와 함께 보여 주기 위해 화면에서 `MOCK_MODELS`와 `ANTHROPIC_MODELS`를 조합해 사용하고 있습니다.
- **요청**: 추후 제3의 제공자가 추가될 때 화면 코드를 고치지 않아도 되도록 `models.ts` 내부의 `ALL_MODELS`(및 제공자 표시 이름 메타데이터)를 `@/core`에서 공개 내보내기로 제공해 주시면 좋겠습니다.

## 3. 실제 제공자 모델 재시도 시 `overrideMode` 처리 (`src/hooks/useChatSession.ts`)

- **현황**: `retry()`가 내부에서 `send(retryPrompt, "code_reply")`를 호출합니다. 실제 제공자 어댑터는 `scenario` 옵션을 무시하므로 동작에는 문제가 없으나, 의미상 mock 전용 시나리오 상수 의존을 줄이려면 기본 `send(retryPrompt)` 또는 mock일 때만 `"code_reply"`를 넘기는 방식이 더 명확합니다.

## 4. 화면 컴포넌트 단위 테스트 경로 추가 (`vitest.config.mts`)

- **현황**: `vitest.config.mts`의 `test.include`가 `src/core/**/*.test.ts`와 `src/hooks/**/*.test.ts`만 포함하고 있어 새로 작성한 `src/components/ui-console.test.tsx`가 기본 `npm test` 대상에서 빠집니다.
- **요청**: `test.include`에 `"src/components/**/*.test.tsx"`를 추가해 주시면 화면 컴포넌트 회귀 테스트도 함께 실행됩니다. (아울러 Node 22.12 환경에서는 `jsdom@31` 하위 `undici`가 `zlib.createZstdDecompress`를 참조해 워커 오류가 날 수 있으니 Node `>=22.15` 명시 또는 `jsdom` 버전 조정을 권장합니다.)
