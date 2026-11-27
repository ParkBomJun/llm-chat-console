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

## 8. Gemini 키 입력과 모델 묶음 (`SettingsPanel.tsx`, `ChatComposer.tsx`)

제공자 `gemini`(이름 "Google Gemini")와 모델 3종이 생겼다
(`gemini-4-neon`, `gemini-4-hydrogen`, `gemini-3.5-flash-lite`).

- **키 입력**: `setProviderKey("gemini", key)`. 지금 설정 패널은
  `KEYED_PROVIDERS`에 Anthropic만 적혀 있어 Gemini 키를 넣을 곳이 없다.
  2절의 `PROVIDERS.filter((p) => p.needsKey)`로 바꾸면 자동으로 생긴다.
  키 안내 문구와 발급 주소는 제공자마다 다르다(Gemini는 Google AI Studio).
- **모델 묶음**: 모델 선택 목록이 `MOCK_MODELS`와 `ANTHROPIC_MODELS`를 직접
  이어 붙이고 있어 Gemini 모델이 키가 없을 때 보이지 않고, 묶음 제목도
  `PROVIDER_TITLES`에 없어 `gemini`로 나온다. `ALL_MODELS`와
  `getProviderInfo(id).name`으로 바꾸면 해결된다.
- **하단 안내 문구**가 "현재 gemini 제공자 API로"처럼 id를 그대로 쓴다.
  `getProviderInfo(id).name`을 쓰면 "Google Gemini"로 나온다.
- Gemini 4 Hydrogen과 3.5 Flash-Lite는 무료 등급이 있다. 측정 패널의 비용은
  유료 등급 표준 요금으로 계산한 값이라는 안내가 있으면 좋다.

## 9. 측정 패널의 "입력" 열이 캐시 열과 겹쳐 읽힌다 (`TelemetryTable.tsx`)

`TelemetryEntry.inputTokens`는 캐시를 포함한 **전체 입력**이다
(새 입력 + 캐시 읽기 + 캐시 쓰기). 그런데 열 이름이 "입력"이고 바로 옆에
"캐시 읽기", "캐시 쓰기" 열이 있어, 세 열을 더해야 전체인 것처럼 읽힌다.
실제로는 캐시분이 "입력"에 이미 들어 있다. 둘 중 하나로 고친다.

- 열 이름을 "전체 입력"으로 바꾸거나,
- 값을 새 입력만 보여 준다:
  `inputTokens - cacheReadTokens - cacheWriteTokens`. 이쪽이 계약의
  `TokenUsage`(겹치지 않는 네 항목)와 같은 뜻이라 권한다.

합계 줄도 같은 기준으로 맞춘다. 필요하면 `TelemetryEntry`에 새 입력만 담은
필드를 따로 추가해 주겠다.

## 10. 가짜 기록이 든 대화를 실제 모델로 보낼 때의 안내

초기 예시 대화처럼 mock 응답이 든 대화에서 실제 제공자 모델을 고르면, 그
가짜 기록이 대화 기록으로 실제 모델에게 전송된다(비용도 든다).

- `useChatSession()`이 `sendsFakeHistory: boolean`을 돌려준다. 지금 대화에
  mock 응답이 있고 고른 모델이 실제 제공자일 때 true다.
- true일 때 입력창 근처에 "이 대화에는 가짜 기록이 들어 있다. 보내면 그
  기록이 실제 모델에게 전송된다"는 안내를 보여 준다. 새 대화로 시작하도록
  권하는 버튼이 있으면 좋다.
- `ChatConsole.tsx`에서 이 값을 props로 내려 주는 일은 Claude가 한다. 받을
  컴포넌트와 prop 이름이 정해지면 알려 주면 된다.

## 11. 2차 요청에서 생긴 필드

`origin/ui`의 2차 커밋이 아직 이 브랜치에 병합되지 않아, 요청 문서의 원문을
보지 못하고 요청 제목만으로 처리했다. 이름이나 모양이 요청과 다르면 알려 주면
맞춘다.

### 무료 등급 여부: `ModelInfo.hasFreeTier` (`@/core`)

- 모든 모델에 있는 `boolean`이다. 지금 true인 모델은 `gemini-4-hydrogen`과
  `gemini-3.5-flash-lite`다.
- true여도 `pricing`은 유료 단가이고, 측정 패널의 비용은 늘 그 단가로
  계산한다. 넣은 키가 어느 등급인지는 알 수 없다. 그래서 "무료 등급 키라면
  실제 청구는 0일 수 있다"는 안내를 이 값이 true인 모델에만 붙이면 된다.
- 8절에서 모델 id로 구분하던 부분은 이 필드로 바꾼다.

### 실행하지 않은 도구 호출의 사유: `ToolCallState.skipReason`

- `status`가 `"skipped"`일 때 항상 있고, 그 밖에는 없다.
  타입은 `ToolSkipReason = "limit" | "aborted"`(`@/types/console`).
- `limit`: 메시지 하나당 요청 한도(5회)에 닿아 루프가 멈췄다. 같은 턴 끝에
  `loopStop` 안내 메시지가 따라온다.
- `aborted`: 사용자가 중단했거나, 대화를 바꾸거나 지워서 진행 중이던 턴이
  버려졌다.
- 승인 카드가 대기 중이었다면 지금처럼 `decision: "rejected"`로 닫힌다.
  카드 문구를 사유에 맞추려면 같은 `callId`의 `skipReason`을 보면 된다.

### 오류의 `errorCode`, `retryable`: 아직 선택 항목이다

훅이 만드는 오류와 초기 예시 대화에는 두 값이 항상 들어 있다. 타입만 아직
선택이다. 지금 이 브랜치의 `ui-console.test.tsx`가 두 필드 없이
`FakeErrorData`를 만들고 있어, 필수로 바꾸면 타입 검사가 깨지기 때문이다.
2차 커밋이 병합되면 바로 필수로 바꾼다.

## 12. 저장과 내보내기

대화와 측정 기록이 브라우저(IndexedDB)에 저장되고, 측정을 CSV로 내보낼 수
있게 됐다. 훅은 준비돼 있고 화면이 없다. 모두 `useChatSession()`이 돌려준다.
`ChatConsole.tsx`에서 props로 내려 주는 일은 Claude가 하니, 받을 컴포넌트와
prop 이름을 알려 주면 된다.

### 내보내기 버튼 (`TelemetryPanel.tsx`)

- `exportTelemetryCsv(scope: "conversation" | "all"): string`. 지금 대화의 행만,
  또는 전체 행을 CSV 문자열로 준다. 맨 앞에 BOM이 들어 있다.
- 버튼 두 개(현재 대화, 전체) 또는 버튼 하나와 선택 메뉴가 필요하다.
- 내려받기는 화면에서 한다. 문자열을 고치지 말고 그대로 쓴다:
  `new Blob([csv], { type: "text/csv;charset=utf-8" })`.
  파일 이름은 `telemetry-YYYYMMDD-HHMM.csv` 정도를 권한다.
- 행이 없으면 머리글만 든 파일이 나온다. 그때는 버튼을 끄는 편이 낫다.

### 저장 켜기와 끄기, 전체 삭제 (`SettingsPanel.tsx`)

`storage` 객체에 있다.

| 값 | 뜻 |
| --- | --- |
| `storage.status` | `"loading"`(읽는 중), `"ready"`, `"unavailable"`(저장소를 쓸 수 없어 메모리로만 동작), `"off"`(저장소 없이 띄움. 테스트용) |
| `storage.persistenceEnabled` | 지금 저장하고 있는지 |
| `storage.setPersistenceEnabled(enabled)` | 켜고 끈다. **끄면 저장된 내용이 바로 지워진다.** 화면의 내용은 남는다 |
| `storage.eraseAll()` | 전체 삭제. 저장된 내용과 화면의 대화, 측정, 감사 로그, 시스템 프롬프트를 모두 비운다. 키는 건드리지 않는다 |
| `storage.restoreOutcome` | `"restored"`, `"none"`, `"version_mismatch"`, `"corrupt"` |

- 켜기·끄기 스위치 옆에 "이 브라우저에만 저장된다. API 키는 저장하지 않는다"는
  설명이 필요하다. 끌 때는 저장된 내용이 지워진다는 확인을 받는다.
- 전체 삭제는 되돌릴 수 없으므로 확인을 받는다.
- 기존 두 버튼과의 차이를 문구로 구분해야 한다.
  - "모두 비우기": 화면을 비우고 그 빈 상태가 저장된다. 새로 고쳐도 비어 있다.
  - "기본 가짜 데이터 초기화": 예시 대화로 되돌리고 그 상태가 저장된다.
  - "전체 삭제": 저장소에서 지운다. 새로 고치면 처음 방문한 것처럼 예시
    대화가 나온다.
- `status`가 `"unavailable"`이면 스위치를 끄고 "이 브라우저에서는 저장할 수
  없다"고 알린다.
- `restoreOutcome`이 `"version_mismatch"`나 `"corrupt"`면 "저장된 내용을 읽을 수
  없어 빈 상태로 시작했다"는 안내를 한 번 보여 준다.
- `status`가 `"loading"`인 동안에는 `ChatConsole.tsx`가 본문을 가린다
  (`invisible`, `aria-busy`). 보통 수십 ms다. 다른 표시를 원하면 알려 달라.

### 불러온 대화의 표시 (`MessageBubble.tsx`)

- 새로 고칠 때 받던 중이던 응답에는 `interruptedBy: "reload"`가 붙고, 본문
  끝에 "(새로 고침으로 스트리밍이 중단되었습니다.)"가 덧붙는다. 사용자가 직접
  멈춘 응답과 구분해 보여 주려면 이 필드를 쓴다.
- 불러온 대화에서 실제 제공자 모델을 쓰려면 키를 다시 넣어야 한다. 키가 없는
  동안에는 모델 선택이 mock으로 돌아가 있다. 대화에 실제 모델의 응답이 있는데
  그 제공자의 키가 없으면 "키를 다시 넣어야 이어 보낼 수 있다"는 안내가 있으면
  좋다. 판단은 `message.modelId`의 제공자와 `providersWithKey`로 한다.

### 만료된 승인 카드 (`ToolApprovalCard.tsx`)

- 승인 대기 중에 새로 고친 호출은 대부분 **그대로 대기 상태로 돌아온다.**
  승인이나 거절을 누르면 이어 간다. 표시를 바꿀 필요가 없다.
- 다만 실제 제공자의 호출인데 키를 아직 다시 넣지 않았으면, 결정은 기록되지만
  모델에게 결과를 보내지 못한다(다음에 메시지를 보낼 때 함께 간다). 이때는
  버튼 옆에 "키를 넣은 뒤 결정하면 답이 이어진다"는 안내를 권한다.
- 이어 갈 수 없는 호출은 `status: "skipped"`, `skipReason: "expired"`로 닫혀
  온다. 응답을 다 받기 전에 새로 고친 경우다. 카드는 `decision: "rejected"`로
  닫혀 있으니, 같은 `callId`의 `skipReason`이 `"expired"`면 "거절됨" 대신
  "새로 고침으로 만료됨"으로 보여 준다. `ToolSkipReason`에 `"expired"`가
  추가됐다(11절의 `limit`, `aborted`에 더해).

## 처리한 것 (`docs/core-requests.md`)

| 요청 | 처리 |
| --- | --- |
| 1. 오류 필드 분리 | 위 1절 |
| 2. 전체 모델 목록과 제공자 이름 | 위 2절 |
| 3. `retry`의 mock 시나리오 의존 | mock 모델일 때만 `"code_reply"`를 넘긴다. 실제 제공자에는 넘기지 않는다 |
| 4. 테스트 경로 | `vitest.config.mts`의 include에 `src/components/**/*.test.tsx`를 넣었다. `ui-console.test.tsx`의 8건이 `npm test`에서 모두 통과한다. `package.json`의 `engines.node`는 `^22.15.0 \|\| ^24.0.0 \|\| >=26.0.0`이다 |
