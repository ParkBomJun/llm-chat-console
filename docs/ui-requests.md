# 화면 작업자에게 요청하는 변경

Claude가 맡지 않는 파일(`src/components/**` 중 `ChatConsole.tsx` 제외,
`src/app/**`)에 필요한 변경을 적는다. 훅과 타입 쪽은 이미 준비돼 있고, 아래가
반영되기 전에도 화면은 동작한다. 각 항목에 "지금은 이렇게 보인다"를 적었다.

`docs/core-requests.md`의 네 건은 모두 처리했다(1, 2절과 맨 아래 참고).
이전 요청(키 입력, 모델 목록, 측정 패널, 오류 카드, 시스템 프롬프트)은 `ui`
브랜치에서 반영된 것을 확인했다.

## 1. 오류 카드: 이제 분리된 필드를 쓴다 (`ErrorNoticeCard.tsx`)

`FakeErrorData`에 아래 필드가 생겼고, 훅이 만드는 오류에는 항상 들어 있다.

| 필드 | 뜻 |
| --- | --- |
| `errorCode` | 계약의 분류. `auth`, `rate_limit`, `overloaded`, `network`, `invalid_request`, `unknown` |
| `providerCode` | 제공자가 준 원래 식별자 (예: `authentication_error`) |
| `retryable` | 같은 요청을 다시 보내 볼 만한지 |
| `code` | 예전과 같다(`providerCode ?? errorCode`). 호환용으로만 남겼다 |

- `classifyErrorData`에서 `code` 문자열과 `title` 문구로 분류를 되짚는 부분
  (`http_401`, `title.includes("인증")` 등)은 이제 필요 없다. `errorCode`,
  `providerCode`, `retryable`을 그대로 쓰면 된다.
- 지금은 세 필드가 선택 항목(`?`)이다. `ui-console.test.tsx`가 이 필드 없이
  `FakeErrorData`를 만들고 있어서다. 테스트 값에 필드를 넣어 주면 필수로 바꾼다.

## 2. 모델 목록과 제공자 이름: `@/core`에서 가져온다

| 내보낸 것 | 뜻 |
| --- | --- |
| `ALL_MODELS` | 등록된 모든 모델. 키가 없어 못 쓰는 모델도 들어 있다 |
| `PROVIDERS` | 제공자 목록 (`id`, `name`, `needsKey`). 모델 목록의 순서와 같다 |
| `getProviderInfo(id)` | 제공자 하나의 정보. 모르는 id면 id를 이름으로 돌려준다 |

- `ChatComposer.tsx`: `[...MOCK_MODELS, ...ANTHROPIC_MODELS]` 조합은
  `ALL_MODELS`로, `PROVIDER_TITLES`는 `getProviderInfo(id).name`으로 바꾼다.
- `SettingsPanel.tsx`: `KEYED_PROVIDERS`를 `PROVIDERS.filter((p) => p.needsKey)`
  에서 만들면 제공자가 늘어도 고칠 곳이 없다.

## 3. 도구 호출 표시 (`MessageBubble.tsx`, `ToolApprovalCard.tsx`)

모델 응답 메시지에 `toolCalls: ToolCallState[]`가 생겼다. 그 응답이 요청한
모든 호출이 순서대로 들어 있다.

| 필드 | 뜻 |
| --- | --- |
| `callId`, `toolName`, `input` | 호출 내용 |
| `requiresApproval` | 승인이 필요한 도구인지 |
| `status` | `pending` 승인 대기, `auto` 승인 없이 실행, `approved`, `rejected`, `skipped` 실행하지 않음 |
| `result` | 모델에게 돌려보낸 결과 (`content` 문자열, `isError`). 처리 전이나 `skipped`면 없다 |
| `decidedAt` | 처리 시각 |

필요한 것

- **승인이 필요 없는 도구의 표시.** 지금은 `toolApproval`(승인 카드)만 그려서,
  조회 도구(`get_worker_status`, `list_recent_alerts`)가 호출돼도 말풍선에는
  아무것도 보이지 않는다. 대신 "감사 기록 · 도구 이름 (승인 실행됨)" 안내
  메시지가 한 줄 붙는다. 승인 버튼이 없는 카드나 줄로 "자동 실행됨"을 보여
  줘야 한다.
- **도구 결과 표시.** `result.content`는 JSON 문자열이다(예:
  `{"serviceId":"worker-relay-01","state":"degraded",...}`). 지금은 화면
  어디에도 나오지 않는다. 접었다 펼 수 있는 형태가 좋겠고, `isError`가 true면
  실패나 거절로 구분해 보여 줘야 한다.
- **실행하지 않은 호출.** 한도나 중단으로 `skipped`가 된 호출은 승인 카드에서
  "거절됨 · 실행 차단"으로 보인다(카드의 결정값이 셋뿐이라 그렇게 넣었다).
  `toolCalls[].status === "skipped"`로 구분해 "실행하지 않음"으로 보여 줘야
  한다.
- **한 응답에 승인 대상이 여러 개일 때.** 지금은 카드가 하나라서, 하나를
  결정하면 그 자리에 다음 대기 호출이 뜬다. `toolCalls`로 카드를 호출마다
  그리고 `onDecide`에서 `callId`를 넘겨 주면 된다.
  `decideTool(conversationId, messageId, decision, callId)`의 넷째 인자다.
- **승인 대기 중에는 스트림이 돌지 않는다**(`isGenerating`이 false). 입력창이
  열려 있고 새 메시지도 보낼 수 있다. 대기 중인 카드는 나중에 결정해도 그
  턴이 이어진다. 카드의 안내 문구에 "결정하면 모델이 이어서 답합니다"가
  있으면 좋다.

## 4. 감사 표시에 자동 실행 구분 (`MessageBubble.tsx`, `AuditLogList.tsx`)

`auditResult`와 `AuditLogEntry`에 `resolution: "auto" | "approved" | "rejected"`
가 생겼다. `decision`은 호환용으로 남겼고 자동 실행은 `approved`로 들어간다.

- 지금은 자동 실행도 "승인 실행됨" / "승인됨"으로 보인다. 사용자가 승인한
  것처럼 읽히므로 `resolution === "auto"`일 때 "자동 실행"으로 구분해야 한다.
- 감사 로그의 빈 상태 문구가 `restart_service` 카드만 언급한다. 조회 도구의
  자동 실행도 기록된다.

## 5. 반복 한도 안내 (`MessageBubble.tsx`)

사용자 메시지 하나에서 요청은 최대 5회다. 다섯 번째 응답도 도구를 부르면
거기서 멈추고, 대화 끝에 안내 메시지를 붙인다.

- 이 메시지에는 `loopStop: { reason: "limit", requestCount, maxRequests }`와
  `localOnly: true`가 있다.
- 지금은 일반 모델 말풍선에 기울임 글자로 보인다. `loopStop`이 있으면 모델
  답변이 아니라 콘솔의 안내로 구분해 그려야 한다(경고 색, 아이콘 등).
- 문구는 `content`에 들어 있는 것을 써도 되고 `loopStop` 값으로 새로 만들어도
  된다.

## 6. mock에서 조회 도구를 써 보는 방법

- mock은 메시지에 "조회", "점검", "status"가 있으면 `get_worker_status`를,
  "경보", "알림", "alert"가 있으면 `list_recent_alerts`를 부른다("재기동"
  류와 "오류" 류 키워드가 먼저다).
- 응답 유형 선택과 빠른 시나리오 버튼에는 조회 항목이 없다. 빠른 시나리오에
  "조회 도구 자동 실행"을 하나 더하면 키 없이도 바로 볼 수 있다(프롬프트 예:
  "워커 상태를 조회해 주세요.", 모드는 `auto`).

## 7. 그 밖에 확인된 화면 문제

- **380px에서 시스템 프롬프트 칸은 기본으로 접혀 있어야 한다.**
  `SystemPromptBar.tsx`가 `useState(true)`로 시작해서, 좁은 화면에서 첫 화면의
  대화 영역을 크게 가린다.
- **1440px에서 시스템 프롬프트 칸 아래로 본문이 잘려 보인다.** 칸을 펼친
  상태에서 그 아래 메시지 영역의 위쪽이 가려진다.
- **모델 선택의 단가 단위를 계약과 맞춘다.** 계약의 단가는 100만 토큰당
  값인데, `telemetryFormat.ts`가 CU 모델만 1,000으로 나눠 `CU/1k`로 보여 준다
  (`1.2/3.6 CU/1k`). USD 모델은 `USD/MTok`라 한 목록에 단위가 둘이다.
  CU도 `1200/3600 CU/MTok`처럼 100만 토큰당으로 통일한다.

## 처리한 것 (`docs/core-requests.md`)

| 요청 | 처리 |
| --- | --- |
| 1. 오류 필드 분리 | 위 1절 |
| 2. 전체 모델 목록과 제공자 이름 | 위 2절 |
| 3. `retry`의 mock 시나리오 의존 | mock 모델일 때만 `"code_reply"`를 넘긴다. 실제 제공자에는 넘기지 않는다 |
| 4. 테스트 경로 | `vitest.config.mts`의 include에 `src/components/**/*.test.tsx`를 넣었다. `ui-console.test.tsx`의 8건이 `npm test`에서 모두 통과한다. `package.json`의 `engines.node`는 `^22.15.0 \|\| ^24.0.0 \|\| >=26.0.0`이다 |
