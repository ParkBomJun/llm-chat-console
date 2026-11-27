# 화면 작업자에게 요청하는 변경

Claude가 맡지 않는 파일(`src/components/**` 중 `ChatConsole.tsx` 제외,
`src/app/**`)에 필요한 변경을 적는다. 훅과 타입 쪽은 이미 준비돼 있고, 아래가
반영되기 전에도 화면은 지금처럼 mock으로 동작한다.

`useChatSession()`이 새로 돌려주는 값

| 이름 | 뜻 |
| --- | --- |
| `availableModels` | 지금 고를 수 있는 모델. mock 4종 + 키가 있는 제공자의 모델 |
| `providersWithKey` | 키가 들어 있는 제공자 이름 목록. 키 자체는 돌려주지 않는다 |
| `setProviderKey(provider, key)` | 키를 메모리에 넣는다. `null`이나 빈 문자열이면 지운다 |
| `system`, `setSystem(text)` | 시스템 프롬프트 |

`ChatConsole.tsx`에서 이 값들을 props로 내려 주는 일은 Claude가 한다. 받는
컴포넌트의 props가 정해지면 알려 주면 된다.

## 1. 키 입력 화면 (필수)

- Anthropic 키를 입력받아 `setProviderKey("anthropic", key)`를 부른다. 지우기는
  `setProviderKey("anthropic", null)`.
- 키를 `localStorage`, `sessionStorage`, 쿠키, URL에 쓰지 않는다. 입력값을
  컴포넌트 상태에 오래 들고 있지 말고 넘긴 뒤 비운다.
- 입력란은 `type="password"`, `autoComplete="off"`로 둔다.
- 키가 브라우저에서 Anthropic으로 직접 전송되고 새로 고치면 사라진다는 안내가
  필요하다.
- 키가 들어 있는지는 `providersWithKey.includes("anthropic")`로 표시한다.

## 2. 모델 선택 목록 (`ChatComposer.tsx`, 필수)

- 지금은 `MODELS`(mock 4종)를 직접 가져온다. `availableModels`를 props로 받아
  그리도록 바꿔야 키를 넣었을 때 Anthropic 모델이 보인다.
- 단가 표기가 `inputPerMTok / 1000`에 통화를 붙이는 방식이라 USD 모델에는 맞지
  않는다(예: `0.004/0.02 USD`). 통화가 `CU`가 아니면 100만 토큰당 값 그대로
  보여 주는 편이 읽기 쉽다(예: `$4 / $20 per MTok`).

## 3. 측정 패널 (`TelemetryPanel.tsx`)

`TelemetryEntry`에 `currency`, `cacheReadTokens`, `cacheWriteTokens`가 생겼다.

- 비용 열과 합계가 `CU`로 고정돼 있고 `toFixed(2)`를 쓴다. USD 행은
  `0.025712`처럼 작은 값이라 `0.03`이나 `0.00`으로 보인다. `currency`에 따라
  단위와 자릿수를 바꿔야 한다.
- 합계가 통화 구분 없이 더해진다. 통화별로 나눠야 한다.
- 캐시 열이 "재사용 / 미사용" 배지뿐이다. 캐시 읽기·쓰기 토큰 수를 보여 줄
  자리가 필요하다. 캐시에 처음 쓴 요청은 `cacheReused`가 false이고
  `cacheWriteTokens`만 0보다 크다.
- 머리말의 "가상 연산 단위(CU) 기준 · 실제 과금 아님"은 실제 모델 행이 섞이면
  맞지 않는다.

## 4. 오류 카드 (`MessageBubble.tsx`)

- 실제 제공자 오류도 같은 카드에 나온다. `aria-label="가짜 오류 상태 안내"`와
  버튼 문구 "정상 스트림으로 다시 시도"가 실제 오류에는 맞지 않는다.
- 코드 배지에는 제공자의 원래 식별자(예: `authentication_error`,
  `rate_limit_error`)가 들어온다.
- 다시 시도해도 소용없는 오류(`auth`, `invalid_request`)에서 버튼을 숨기려면
  알려 주면 `retryable` 값을 메시지에 실어 주겠다.

## 5. 그 밖

- 시스템 프롬프트 입력란. `setSystem`에 연결한다. 512토큰보다 짧으면 캐시되지
  않는다는 안내가 있으면 좋다.
- 머리말의 `MOCK-ONLY` 배지, 입력창 아래 "모든 응답과 측정값은 클라이언트 가짜
  데이터로만 동작합니다", 응답 유형 선택은 mock 모델일 때만 맞는 내용이다.
- 로딩 문구 "가상 워커에서 첫 글자(TTFT)를 준비하고 있습니다…"도 같다.
- `ToolApprovalCard.tsx`가 `restart_service`의 입력 세 개만 그린다. 실제 모델은
  다른 값을 줄 수 있으니 값이 없을 때 `undefined`가 보이지 않게 해야 한다.
