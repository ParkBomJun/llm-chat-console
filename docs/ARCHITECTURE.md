# 구조와 규칙

가짜 데이터로만 도는 다중 LLM 채팅 콘솔이다. 실제 API를 붙이기 전에, 제공자와
화면 사이의 경계를 먼저 고정해 둔다. 화면은 제공자가 누구인지 모르고
**어댑터 계약**만 본다.

## 폴더와 담당

| 경로 | 내용 | 담당 |
| --- | --- | --- |
| `src/core/**` | 계약, 모델 정보, 비용 계산, 도구 정의, 제공자 어댑터. React와 무관 | Claude |
| `src/core/types.ts` | 어댑터 계약 | Claude만 수정 |
| `src/components/**` | 화면 컴포넌트 | 다른 작업자 |
| `src/app/**` | Next.js 라우트, 레이아웃, 전역 스타일 | 다른 작업자 |
| `src/hooks/**` | core의 이벤트를 React 상태로 옮기는 접합부 | 미정 (아래 참고) |
| `src/types/console.ts` | 화면 상태 타입 | 미정 (아래 참고) |
| `src/mock/**` | 초기 화면용 가짜 대화와 측정 데이터 | 미정 (아래 참고) |

규칙

1. `src/core/**`는 `react`, `next`, DOM, `@/components`, `@/hooks`, `@/app`을
   가져오지 않는다. core 안에서는 상대 경로로만 가져온다.
2. 화면 쪽은 core를 `@/core`로만 가져온다. `@/core/providers/...` 같은 내부
   경로에 직접 기대지 않는다.
3. 계약(`src/core/types.ts`)을 바꿔야 하면 화면 작업자가 직접 고치지 않고
   필요한 변경을 요청한다. 계약이 바뀌면 이 문서와 테스트도 같은 커밋에서 고친다.
4. 소스 파일 하나는 300줄을 넘기지 않는다.
5. 실제 통화 단가나 키를 저장소에 넣지 않는다.

`src/hooks`, `src/types`, `src/mock`은 양쪽이 모두 닿는 곳이라 담당이 정해지지
않았다. 정해지기 전까지는 고치기 전에 서로 알린다.

## 어댑터 계약

정의는 `src/core/types.ts`에 있고, 이 절은 요약이다. 둘이 다르면 코드가 맞다.

```ts
interface ProviderAdapter {
  readonly id: ProviderId;
  stream(request: ChatRequest): AsyncIterable<ProviderEvent>;
}
```

요청(`ChatRequest`)

| 항목 | 뜻 |
| --- | --- |
| `model` | `ModelInfo.id` |
| `messages` | 시간순 대화 기록. 마지막이 이번에 답할 사용자 메시지 |
| `tools` | 도구 정의 목록 (`name`, `description`, `inputSchema`, `requiresApproval`) |
| `signal` | 중단 신호 |

이벤트(`ProviderEvent`)

| `type` | 내용 | 뜻 |
| --- | --- | --- |
| `first_token` | `ttftMs` | 첫 글자 도착 |
| `text_delta` | `text` | 글자 조각 |
| `tool_call` | `call` (`id`, `name`, `input`) | 도구 호출 요청 |
| `usage` | `usage` (입력, 출력, 캐시 읽기, 캐시 쓰기 토큰) | 사용량 |
| `done` | `stopReason` (`end_turn`, `tool_use`, `aborted`) | 종료 |
| `error` | `error` (`code`, `message`, `detail`, `retryable`), `elapsedMs` | 오류 |

순서 규칙

1. `first_token`은 최대 한 번이며 `text_delta`, `tool_call`보다 먼저 온다.
2. `usage`는 최대 한 번이며, 오면 종료 이벤트 바로 앞에 온다.
3. 스트림은 `done` 또는 `error` 중 정확히 하나로 끝난다.
4. 중단되면 `done`(`aborted`)으로 끝난다. 이때 `usage`는 없을 수 있다.
5. 첫 글자 전에 실패하면 `first_token` 없이 `error`가 올 수 있다.
6. 어댑터는 예외를 던지지 않는다. 실패는 `error` 이벤트로 알린다.

그 밖의 약속

- `TokenUsage`의 네 항목은 서로 겹치지 않는다. 전체 입력은
  `inputTokens + cacheReadTokens + cacheWriteTokens`다. 제공자가 다르게 집계하면
  어댑터가 맞춘다.
- 단가는 100만 토큰당 값이다(`ModelPricing`). `computeCost`는 반올림하지 않은
  값을 돌려주고, 표시 자릿수는 화면이 정한다.
- 어댑터는 도구를 실행하지 않는다. `tool_call`로 요청만 내보내고, 승인과 실행은
  어댑터 밖에서 한다. `requiresApproval`이 true인 도구는 승인 없이 실행하지 않는다.

## core 구성

| 파일 | 내용 |
| --- | --- |
| `types.ts` | 계약 |
| `models.ts` | 모델 목록과 `getModelById` |
| `pricing.ts` | `computeCost`, `totalInputTokens` |
| `tools.ts` | 도구 정의 (`restart_service`) |
| `providers/mock.ts` | 키 없이 도는 가짜 제공자 |
| `index.ts` | 화면 쪽에 내보내는 공개 창구 |

mock 어댑터는 네트워크를 쓰지 않고 정해진 대본을 타이머로 흘려보낸다.
`createMockAdapter({ scenario, seed })`로 만들며, `scenario`는 응답 유형을,
`seed`는 재기동 대상 번호와 캐시 재사용 여부를 정한다. 같은 요청과 같은
`seed`면 같은 이벤트가 나온다.

## 화면 쪽 흐름

```
ChatConsole ── useChatSession ─┬─ useConversations   대화 상태
     │                         ├─ useTelemetry       요청별 측정
     │                         ├─ useAuditLog        도구 감사 로그
     │                         └─ useProviderStream  어댑터 실행, 중단
     └─ onProviderEvent로 어댑터 이벤트를 구독 (스크롤 따라가기)
```

- `useProviderStream`이 어댑터의 `stream()`을 돌리고 이벤트를 넘긴다. 중단하면
  신호를 abort하고 그 뒤에 온 이벤트는 버린다.
- `useChatSession`이 이벤트를 받아 대화와 측정 상태에 반영한다. 이벤트를 대화
  목록에 반영하는 규칙은 `conversationUpdates.ts`의 순수 함수에 모여 있다.
- 컴포넌트는 상태를 그리고 동작만 호출한다. 타이머나 제공자 세부 사항을 직접
  다루지 않는다.

## 제공자를 추가할 때

1. `src/core/providers/<이름>.ts`에 `ProviderAdapter`를 구현한다.
2. 제공자의 스트림을 위 이벤트와 순서 규칙에 맞게 바꾼다.
3. `models.ts`에 모델과 단가를 추가한다.
4. 순서 규칙(정상, 도구 요청, 오류, 중단)을 테스트로 고정한다.
   `providers/mock.testkit.ts`의 `expectContractOrder`를 그대로 쓸 수 있다.

## 확인 명령

```bash
npm run lint
npm test        # vitest, src/core/**/*.test.ts
npm run build
```
