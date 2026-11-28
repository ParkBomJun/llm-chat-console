# 구조와 규칙

다중 LLM 채팅 콘솔이다. 키가 없으면 가짜 제공자(mock)로 돌고, 키가 있으면
Anthropic과 Gemini 모델을 브라우저에서 직접 호출한다. 화면은 제공자가 누구인지 모르고
**어댑터 계약**만 본다.

## 폴더와 담당

담당과 작업 규칙의 기준은 [AGENTS.md](../AGENTS.md)다. 아래 표는 폴더의 내용을
설명하기 위한 것이고, 둘이 다르면 AGENTS.md를 따른다. 사람이 실행하는 절차
(sync, ship)는 [WORKFLOW.md](WORKFLOW.md)에 있다.

| 경로 | 내용 | 담당 |
| --- | --- | --- |
| `src/core/**` | 계약, 모델 정보, 비용 계산, 도구 정의, 제공자 어댑터. React와 무관 | Claude |
| `src/core/types.ts` | 어댑터 계약 | Claude만 수정 |
| `src/hooks/**` | core의 이벤트를 React 상태로 옮기는 접합부 | Claude |
| `src/storage/**` | 대화와 측정 기록의 저장 계층, API 키 보관함(암호화). React와 무관 | Claude |
| `src/types/**` | 화면 상태 타입 | Claude |
| `src/mock/**` | 초기 화면용 가짜 대화와 측정 데이터 | Claude |
| `src/components/ChatConsole.tsx` | 훅과 화면 컴포넌트를 잇는 최상위 컴포넌트 | Claude (컴포넌트를 끼우고 훅 값을 넘기는 줄은 화면 작업자도 고친다. 범위는 AGENTS.md) |
| `scripts/**`, `.githooks/**` | 수동 점검, 작업 흐름 명령(sync, ship, where, setup), 차단 장치 | Claude |
| `README.md`, `AGENTS.md`, `CLAUDE.md`, `docs/**` | 문서와 규칙 | Claude |
| 나머지 `src/components/**` | 화면 컴포넌트 | 화면 작업자 |
| `src/app/**` | Next.js 라우트, 레이아웃, 전역 스타일 | 화면 작업자 |
| `docs/core-requests.md`, `docs/screens/**` | 화면 작업자의 요청과 화면 캡처 | 화면 작업자 |

규칙

1. `src/core/**`는 `react`, `next`, DOM, `@/components`, `@/hooks`, `@/app`을
   가져오지 않는다. core 안에서는 상대 경로로만 가져온다.
2. 화면 쪽은 core를 `@/core`로만 가져온다. `@/core/providers/...` 같은 내부
   경로에 직접 기대지 않는다(테스트 도구는 예외).
3. 상대 담당 파일은 직접 고치지 않는다. Claude가 화면 쪽에 필요한 변경은
   `docs/ui-requests.md`에 적고, 화면 작업자가 계약이나 훅에 필요한 변경은
   Claude에게 요청한다. 계약이 바뀌면 이 문서와 테스트도 같은 커밋에서 고친다.
4. 소스 파일 하나는 300줄을 넘기지 않는다.
5. 키를 저장소(코드, 문서, 테스트 출력, 커밋)에 넣지 않는다.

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
| `system` | 시스템 프롬프트(선택). 제공자가 지원하면 캐시 대상으로 지정한다 |
| `messages` | 시간순 대화 기록. 마지막이 이번에 답할 사용자 메시지 |
| `tools` | 도구 정의 목록 (`name`, `description`, `inputSchema`, `requiresApproval`) |
| `maxOutputTokens` | 이번 응답의 출력 토큰 상한 |
| `signal` | 중단 신호 |

메시지(`ProviderMessage`)의 `content`는 문자열이거나 조각 배열이다.

| 조각 | 들어가는 곳 | 내용 |
| --- | --- | --- |
| `text` | user, assistant | `text` |
| `tool_call` | assistant | `call` (`id`, `name`, `input`) |
| `tool_result` | user | `callId`, `content`, `isError` |
| `opaque` | assistant | `provider`, `data` |

도구 호출이 있는 assistant 메시지 다음에는 그 호출들의 결과를 모두 담은 user
메시지가 와야 한다.

`opaque`는 제공자가 다음 요청에서 그대로 돌려받아야 하는 값이다(예: 모델의
생각 블록). 계약은 `data`를 해석하지 않는다. 만든 어댑터만 읽고, 받은 그대로
원래 자리에 되돌려 보낸다. `provider`가 다른 어댑터는 건너뛴다.

이벤트(`ProviderEvent`)

| `type` | 내용 | 뜻 |
| --- | --- | --- |
| `first_token` | `ttftMs` | 첫 응답 조각 도착 |
| `text_delta` | `text` | 글자 조각 |
| `tool_call` | `call` (`id`, `name`, `input`) | 도구 호출 요청 |
| `usage` | `usage` (입력, 출력, 캐시 읽기, 캐시 쓰기 토큰) | 사용량 |
| `done` | `stopReason` (`end_turn`, `tool_use`, `max_tokens`, `aborted`, `other`), `message` | 종료 |
| `error` | `error` (`code`, `providerCode`, `message`, `detail`, `retryable`), `elapsedMs` | 오류 |

`done.message`는 이번 응답을 대화 기록에 넣을 때 쓸 assistant 메시지다. 조각
순서와 `opaque` 값까지 제공자가 준 그대로 담는다. `tool_use`로 끝났으면 반드시
싣고, 도구 결과를 돌려보낼 때 이 메시지를 고치지 않고 함께 보낸다.

`error.code`는 `auth`, `rate_limit`, `overloaded`, `network`, `invalid_request`,
`unknown` 중 하나다. 분기에는 `code`를 쓰고, `providerCode`는 제공자가 준 원래
식별자로 표시와 진단에만 쓴다.

순서 규칙

1. `first_token`은 최대 한 번이며, 첫 응답 조각(`text_delta` 또는 `tool_call`)
   바로 앞에 온다. 글자 없이 도구 호출만 오는 응답에서도 한 번 나온다.
   응답 조각이 하나도 없으면 나오지 않는다.
2. `usage`는 최대 한 번이며, 오면 종료 이벤트 바로 앞에 온다.
3. 스트림은 `done` 또는 `error` 중 정확히 하나로 끝난다.
4. 중단되면 `done`(`aborted`)으로 끝난다. 이때 `usage`는 없을 수 있다.
5. 첫 응답 조각 전에 실패하면 `first_token` 없이 `error`가 올 수 있다.
6. 어댑터는 예외를 던지지 않는다. 실패는 `error` 이벤트로 알린다.
7. 키 같은 비밀값은 어떤 이벤트에도 넣지 않는다.

그 밖의 약속

- `TokenUsage`의 네 항목은 서로 겹치지 않는다. 전체 입력은
  `inputTokens + cacheReadTokens + cacheWriteTokens`다. 제공자가 다르게 집계하면
  어댑터가 맞춘다.
- 단가는 100만 토큰당 값이다(`ModelPricing`). 프롬프트가 긴 요청에 다른 단가가
  붙는 모델은 `longPrompt`에 적는다. 날짜에 따라 바뀌는 단가는 표현하지
  못한다. 그런 모델(Gemini 4 Carbon·Argon, Gemini 3.8·3.6 Flash)은 등록하지
  않았다. `computeCost`는 반올림하지 않은 값을
  돌려주고, 표시 자릿수는 화면이 정한다.
- 어댑터는 도구를 실행하지 않는다. `tool_call`로 요청만 내보내고, 승인과 실행은
  어댑터 밖에서 한다. `requiresApproval`이 true인 도구는 승인 없이 실행하지 않는다.

## core 구성

| 파일 | 내용 |
| --- | --- |
| `types.ts` | 계약 |
| `models.ts` | 모델 목록, `getAvailableModels`, `getModelById` |
| `pricing.ts` | `computeCost`, `ratesFor`, `totalInputTokens` |
| `messages.ts` | `messageText` |
| `tools.ts` | 가짜 도구 3종의 정의와 고정 결과를 돌려주는 실행기 |
| `toolTurn.ts` | 도구 루프 (`createToolTurn`) |
| `providers/mock.ts`, `providers/mock-script.ts` | 키 없이 도는 가짜 제공자와 그 대본 |
| `providers/anthropic*.ts` | Anthropic 어댑터 (요청 변환, 스트림 처리, 오류 변환) |
| `providers/gemini*.ts` | Gemini 어댑터 (요청 변환, 스텝 조립과 사용량 변환, 스트림 처리, 오류 변환) |
| `index.ts` | 화면 쪽에 내보내는 공개 창구 |

mock 어댑터는 네트워크를 쓰지 않고 정해진 대본을 타이머로 흘려보낸다.
`createMockAdapter({ scenario, seed })`로 만들며, `scenario`는 응답 유형을,
`seed`는 재기동 대상 번호와 캐시 재사용 여부를 정한다. 같은 요청과 같은
`seed`면 같은 이벤트가 나온다. 도구 결과가 담긴 요청을 받으면 그 결과를
요약하는 답으로 이어 간다.

## 도구 루프

`createToolTurn({ adapter, request, executeTool })`이 사용자 메시지 하나에 대한
루프를 맡는다. React와 무관하다.

도구는 셋이며 **실제로는 아무것도 실행하지 않고** 고정된 결과만 돌려준다.

| 도구 | 승인 | 하는 일(가짜) |
| --- | --- | --- |
| `get_worker_status` | 불필요 | 워커 상태 조회 |
| `list_recent_alerts` | 불필요 | 최근 경보 조회 |
| `restart_service` | 필요 | 서비스 재기동 |

흐름

1. `run(signal)`이 요청을 보낸다. 종료 사유가 `tool_use`가 아니면 끝난다.
2. 승인이 필요 없는 호출은 바로 실행한다(`tool_result`, `resolution: "auto"`).
3. 승인이 필요한 호출이 있으면 `awaiting_approval`을 내고 멈춘다. 이때는
   스트림이 돌지 않는다. `decide(callId, "approved" | "rejected")`로 모두
   처리한 뒤 `run`을 다시 부르면 이어 간다.
4. 거절한 호출은 실행하지 않고 `isError` 결과로 돌려보낸다. 모델이 그 결과를
   보고 이어서 답한다.
5. 결과는 호출된 순서대로 user 메시지 하나에 담아, 어댑터가 준 assistant
   메시지 뒤에 붙여 다시 요청한다.
6. 요청은 사용자 메시지 하나당 최대 5회(`DEFAULT_MAX_REQUESTS`)다. 다섯 번째
   응답도 도구를 부르면 그 호출은 실행하지 않고 `end`(`limit`)로 멈춘다.
7. 끝나는 이유는 `completed`, `limit`, `aborted`, `error` 중 하나다.

루프는 대화 기록 뒤에 덧붙이기만 한다. 이미 보낸 메시지, `system`, `tools`를
턴 도중에 고치지 않는다. 화면에서 시스템 프롬프트를 바꿔도 진행 중인 턴에는
처음 값을 보낸다.

## Anthropic 어댑터

`createAnthropicAdapter({ apiKey })`로 만든다. 공식 TypeScript SDK
(`@anthropic-ai/sdk`)로 Messages API를 스트리밍 호출하며, 서버 없이 브라우저에서
직접 보낸다.

- **브라우저 직접 호출**: SDK에 `dangerouslyAllowBrowser: true`를 주면
  `anthropic-dangerous-direct-browser-access: true` 헤더가 붙고, API는 이 헤더가
  있을 때만 브라우저의 교차 출처 요청을 받는다. 키가 브라우저에 노출되므로
  사용자가 자기 키를 직접 넣는 용도로만 쓴다. 공식 문서는 자체 백엔드를 거치는
  방식을 권한다. 데이터 미보관(ZDR) 설정 등이 있는 조직은 이 헤더가 있어도
  401(`CORS requests are not allowed for this Organization`)을 받는다.
- **키**: 어댑터를 만들 때 인자로만 받는다. core는 키를 저장하거나 기록하지
  않고, 오류 설명에 키가 섞여 오면 가린다.
- **스트리밍**: `message_start` → 내용 블록(`content_block_start`,
  `content_block_delta`, `content_block_stop`) → `message_delta` →
  `message_stop` 순서다. `text_delta`는 글자 조각으로, `tool_use` 블록은 입력
  JSON 조각(`input_json_delta`)을 모아 블록이 닫힐 때 `tool_call` 하나로 내보낸다.
  생각 블록(`thinking`)은 내보내지 않으며, 첫 글자 시점은 보이는 첫 조각으로 잰다.
- **사용량**: `input_tokens` → `inputTokens`, `cache_read_input_tokens` →
  `cacheReadTokens`, `cache_creation_input_tokens` → `cacheWriteTokens`,
  `output_tokens` → `outputTokens`. API의 `input_tokens`는 마지막 캐시 지점 뒤의
  입력만 세므로 세 입력 항목이 원래 겹치지 않는다. `message_delta`의 사용량은
  누적값이라 더하지 않고 덮어쓴다.
- **프롬프트 캐시**: `system`이 있으면 그 블록에
  `cache_control: { type: "ephemeral" }`(5분)을 붙인다. 렌더 순서가
  tools → system → messages라 도구 정의와 시스템 프롬프트가 함께 캐시된다.
  최소 길이(여기 등록한 모델은 512토큰)보다 짧으면 오류 없이 캐시되지 않고
  캐시 토큰이 0으로 나온다.
- **종료 사유**: `end_turn`, `tool_use`, `max_tokens`는 그대로, 나머지
  (`stop_sequence`, `pause_turn`, `refusal`, `model_context_window_exceeded`)는
  `other`로 바꾼다. `max_tokens`로 잘려 입력 JSON이 깨진 도구 호출은 버린다.
- **오류**: 아래 표대로 바꾼다. 스트림 도중 오는 `error` 이벤트는 상태 코드가
  없으므로 본문의 `error.type`으로 분류한다. 자동 재시도는 끈다(`maxRetries: 0`).
  측정 패널이 요청 한 건을 한 행으로 보여 주기 때문이다.

| 상태 코드 / 오류 유형 | `code` | 다시 시도 |
| --- | --- | --- |
| 401 `authentication_error`, 403 `permission_error` | `auth` | 아니오 |
| 429 `rate_limit_error` | `rate_limit` | 예 |
| 529 `overloaded_error` | `overloaded` | 예 |
| 400 `invalid_request_error`, 404 `not_found_error`, 413, 422 | `invalid_request` | 아니오 |
| 연결 실패, 응답 도중 끊김, `message_stop` 없이 닫힘 | `network` | 예 |
| 그 밖 (402, 409, 500, 504 등) | `unknown` | 500 이상만 예 |

- **생각 블록과 도구 결과**: 공식 문서에 따르면 도구 호출부터 그 결과에 대한
  답까지가 하나의 assistant 턴이고, 도구 결과를 돌려보낼 때 그 응답의
  `thinking` 블록을 `tool_use` 블록과 함께 **빠짐없이, 고치지 않고, 원래
  순서대로** 보내야 한다. `redacted_thinking` 블록도 같다. 고친 블록은 400으로
  거부된다. 본문이 비어 있는 블록(표시 생략)도 서명이 있으므로 그대로 보낸다.
  어댑터는 응답의 내용 블록 중 글자와 도구 호출이 아닌 것을 `opaque` 조각으로
  `done.message`에 싣고, 요청을 만들 때 그 자리에 그대로 되돌려 넣는다.
- **앞부분 검사**: 여기 등록한 세 모델은 생각 블록을 돌려받을 때 그 블록
  앞의 내용(`system`, `tools`, 앞선 메시지)이 만들 때와 같은지 검사하고,
  다르면 400을 낼 수 있다. 그래서 도구 루프는 덧붙이기만 한다. 지난 턴의 생각
  블록은 다음 사용자 메시지부터는 보내지 않는다(전부 생략하는 것은 허용된다).
  어댑터가 요청을 만들 때 현재 턴의 블록만 남긴다. 지난 턴의 도구 호출과
  결과는 짝지어 계속 보낸다. 이렇게 하면 턴 사이에 시스템 프롬프트를 바꾸거나
  다른 제공자의 모델로 바꿔 보내도 검사에 걸리지 않는다.

아직 하지 않는 것: 거절 시 다른 모델로 넘기는 서버 측 대체(`fallbacks`),
1시간 캐시, 대화 기록 캐시 지점, 생각 내용 표시.

확인한 공식 문서 (2026-11-27, 생각 블록 두 건은 3단계에서 추가 확인)

| 내용 | 주소 |
| --- | --- |
| 브라우저 직접 호출 헤더와 제한 | https://platform.claude.com/docs/en/manage-claude/authentication#browser-based-applications |
| 스트리밍 이벤트 형식과 예시 | https://platform.claude.com/docs/en/build-with-claude/streaming |
| 캐시 지정 방법, 사용량 필드, 최소 길이 | https://platform.claude.com/docs/en/build-with-claude/prompt-caching |
| 오류 상태 코드와 유형 | https://platform.claude.com/docs/en/api/errors |
| 종료 사유 | https://platform.claude.com/docs/en/build-with-claude/handling-stop-reasons |
| 도구 결과와 생각 블록 보존 | https://platform.claude.com/docs/en/build-with-claude/thinking#preserving-thinking-blocks |
| 생각 블록의 앞부분 검사 | https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks |
| 모델 ID | https://platform.claude.com/docs/en/about-claude/models/overview |
| 단가 | https://platform.claude.com/docs/en/about-claude/pricing |
| SDK의 브라우저 지원 설정 | https://github.com/anthropics/anthropic-sdk-typescript |

SDK 1.x는 API 키를 `Authorization: Bearer` 헤더로 보낸다(설치된 1.14.0에서
확인). 인증 헤더는 SDK에 맡기고 직접 만들지 않는다.

## Gemini 어댑터

`createGeminiAdapter({ apiKey })`로 만든다. 공식 SDK(`@google/genai`)로
Interactions API(`POST /interactions`)를 스트리밍 호출하며, 서버 없이
브라우저에서 직접 보낸다. 공식 문서는 Interactions API를 기본으로,
`generateContent`를 기존 연동용(legacy)으로 안내한다.

- **호출과 인증**: 키는 `x-goog-api-key` 헤더로 실린다(주소에 넣지 않는다).
  SDK의 브라우저용 빌드를 그대로 쓰며 별도의 허용 헤더는 없다. 공식 문서는
  운영 환경에서 키를 클라이언트에 두지 말고 백엔드를 거치라고 한다. 여기서는
  사용자가 자기 키를 직접 넣는 용도로만 쓴다.
- **상태 없는 방식**: `store: false`로 서버에 대화를 남기지 않고 기록 전체를
  `input`에 스텝 배열로 매번 보낸다. 제공자를 섞어 쓰려면 기록을 이쪽에서
  들고 있어야 하기 때문이다. 스텝은 `user_input`, `model_output`, `thought`,
  `function_call`, `function_result`다.
- **스트리밍**: `interaction.created` → 스텝마다 `step.start`, `step.delta`,
  `step.stop` → `interaction.completed`(사용량과 상태) 순서다. 글자는
  `text` 델타로 오고, 첫 글자가 `step.start`의 `content`에 실려 오기도 한다.
  함수 호출은 `step.start`에 이름과 id가, `arguments_delta`에 인자 JSON
  조각이 온다. 조각을 모아 스텝이 닫힐 때 `tool_call` 하나로 내보낸다.
- **함께 돌려보내야 하는 값**: 상태 없는 방식에서는 모델이 만든 `thought`
  스텝을 **지난 턴 것까지 모두, 받은 그대로** 다시 보내야 한다. 서명
  (`signature`)이 그 안에 있다. 서명은 `thought` 스텝(과 서버 쪽 도구
  스텝)에만 있고, 글자나 함수 호출 스텝에는 없다. 어댑터는 `thought` 스텝을
  조립해 `opaque` 조각으로 `done.message`에 싣고, 요청을 만들 때 원래 자리에
  그대로 넣는다.
- **사용량 변환**: 아래 규칙으로 겹치지 않는 네 항목에 맞춘다.

  | 계약 | API 값 | 이유 |
  | --- | --- | --- |
  | `inputTokens` | `total_input_tokens − total_cached_tokens + total_tool_use_tokens` | `total_input_tokens`는 캐시된 부분을 포함한 프롬프트 전체다. 도구 사용 토큰은 따로 보고되고 입력 단가로 과금된다 |
  | `cacheReadTokens` | `total_cached_tokens` | 캐시에 적중한 프롬프트 토큰 |
  | `cacheWriteTokens` | 항상 0 | 자동(implicit) 캐시라 쓰기 요금이 없다 |
  | `outputTokens` | `total_output_tokens + total_thought_tokens` | 생각 토큰은 출력에 들어 있지 않고 출력 단가로 과금된다 |

  `total_tool_use_tokens`는 API 문서에 "tool-use 프롬프트의 토큰 수"로 정의돼
  있다. 서버 쪽 도구(URL 컨텍스트, 파일 검색, 도구 검색 등)가 모델에게 넣어 준
  프롬프트이며, 요금 문서는 이를 입력 단가로 과금한다고 적는다("reported as
  tool-use tokens and charged at the input token rate"). 그래서 새 입력에
  더한다. 이 콘솔은 클라이언트 함수 도구만 쓰므로 보통 0이다. 문서의 예시
  응답은 모두 이 값이 0이라, `total_input_tokens`와 겹치지 않는다는 점은
  필드가 따로 정의된 것에서 판단했다.
- **캐시**: 지정할 것이 없다. 앞부분이 같은 요청을 Gemini가 알아서 캐시한다
  (모델에 따라 최소 2,048~4,096토큰). 적중은 보장되지 않으며, 적중하면
  `total_cached_tokens`에 나타난다. 명시적 캐시는 쓰지 않는다.
- **출력 상한**: `generation_config.max_output_tokens`로 보낸다. 생각 토큰도
  이 상한에 포함된다.
- **종료 사유**: 상태 `completed` → `end_turn`, `requires_action` →
  `tool_use`, `incomplete`·`requires_continuation` → `max_tokens`, 그 밖은
  `other`. `failed`와 `cancelled`는 오류로 끝낸다.
- **오류**: 본문의 `error.code`(snake_case)로 분류하고, 없으면 상태 코드로
  분류한다. 스트림 도중 오류는 예외가 아니라 `error` 이벤트로 온다. SDK의
  자동 재시도와 자동 이어받기는 끈다(요청 한 건이 측정 한 행이 되도록).

| 오류 코드 (상태 코드) | `code` | 다시 시도 |
| --- | --- | --- |
| `authentication` (401), `permission_denied` (403) | `auth` | 아니오 |
| `rate_limit_exceeded`, `quota_exceeded`, `too_many_requests` (429) | `rate_limit` | 예 |
| `service_unavailable` (503) | `overloaded` | 예 |
| `invalid_request`, `failed_precondition`, `parameter_unknown`, `not_found`, `model_not_found` (400, 404), `out_of_range` (416) | `invalid_request` | 아니오 |
| 연결 실패, 응답 도중 끊김, `interaction.completed` 없이 닫힘 | `network` | 예 |
| 그 밖 (`payment_required` 402, `api_error` 500, `deadline_exceeded` 504 등) | `unknown` | 500 이상만 예 |

확인한 공식 문서 (2026-11-27)

| 내용 | 주소 |
| --- | --- |
| 호출 방식, 상태 없는 대화, 시스템 지침 | https://ai.google.dev/gemini-api/docs/text-generation |
| 인증 헤더와 키 보안 지침 | https://ai.google.dev/gemini-api/docs/api-key |
| 스트리밍 이벤트 형식 | https://ai.google.dev/gemini-api/docs/streaming |
| 함수 호출 형식, 상태 없는 함수 호출 | https://ai.google.dev/gemini-api/docs/function-calling |
| 생각 스텝, 서명 회신 규칙, 생각 토큰 과금, 출력 상한 | https://ai.google.dev/gemini-api/docs/thinking |
| 사용량 필드, 상태 값, 요청 본문 | https://ai.google.dev/api/interactions-api |
| 자동 캐시와 사용량 표시 | https://ai.google.dev/gemini-api/docs/caching |
| 오류 코드와 전달 방식 | https://ai.google.dev/gemini-api/docs/api-errors |
| 모델 ID | https://ai.google.dev/gemini-api/docs/models |
| 단가 | https://ai.google.dev/gemini-api/docs/pricing |

문서의 REST 예시는 `v1beta` 주소에 `Api-Revision` 헤더를 붙이지만, 설치된
SDK(3.6.1)는 `v1/interactions`로 보낸다. 주소와 헤더는 SDK에 맡긴다.

## 제공자를 섞은 대화

한 대화 안에서 모델을 바꿔 가며 보낼 수 있다. 화면 상태의 응답마다 어댑터가
준 원본 메시지(`providerMessage`)를 들고 있고, 요청할 때 기록 전체를 지금
고른 제공자의 어댑터에 넘긴다. 어느 조각을 어떻게 보낼지는 어댑터가 정한다.

| 조각 | Anthropic으로 보낼 때 | Gemini로 보낼 때 |
| --- | --- | --- |
| 글자 | `text` 블록 | `model_output` / `user_input` 스텝 |
| 도구 호출 | `tool_use` (id 그대로) | `function_call` (id 그대로) |
| 도구 결과 | `tool_result` (`tool_use_id`, `is_error`) | `function_result` (`call_id`, `name`, `is_error`) |
| 자기 제공자의 불투명한 값 | 현재 턴의 것만 | 지난 턴 것까지 모두 |
| 다른 제공자의 불투명한 값 | 건너뜀 | 건너뜀 |

- 도구 호출과 결과는 제공자가 바뀌어도 같은 id로 짝을 유지한다.
- 두 제공자의 규칙이 다르다. Gemini는 자기 `thought` 스텝을 항상 모두
  돌려받아야 하고, Anthropic은 지난 턴의 생각 블록을 생략할 수 있되 보내면
  그 앞의 내용이 바뀌지 않았어야 한다. 제공자를 섞으면 앞의 내용이 달라지므로
  Anthropic에는 현재 턴의 블록만 보낸다.
- 불투명한 값만 있던 메시지는 다른 제공자에게 보낼 때 통째로 빠진다.

## 화면 쪽 흐름

```
ChatConsole ── useChatSession ─┬─ useConversations   대화 상태
     │                         ├─ useTelemetry       요청별 측정
     │                         ├─ useAuditLog        도구 감사 로그
     │                         ├─ useProviderAccess  키, 시스템 프롬프트, 어댑터 선택
     │                         ├─ useProviderStream  이벤트 스트림 실행, 중단
     │                         ├─ useToolTurns       도구 루프를 상태에 반영, 중단된 요청의 측정 행
     │                         ├─ useToolApproval    승인·거절 처리
     │                         ├─ useProviderKeyGuard 키가 바뀌면 그 키를 쓰던 턴을 끊음
     │                         ├─ useKeyMemory       키 기억 방식, 보관함 잠금·해제 (아래 "키 기억")
     │                         └─ useSessionStorage  저장소에서 불러오기, 자동 저장
     │                              └─ useSessionPersistence ── src/storage
     └─ onProviderEvent로 어댑터 이벤트를 구독 (스크롤 따라가기)
```

- `useChatSession.send`가 사용자 메시지마다 도구 루프(`createToolTurn`)를 하나
  만든다. `useToolTurns`가 그 이벤트를 받아 상태에 반영한다.
- 요청 한 건마다 응답 말풍선 하나와 측정 행 하나가 생긴다. 한 턴의 응답들은
  `turnId`로 묶이고 `requestIndex`로 순서를 안다. 끝나기 전에 끊긴 요청도 행을
  남긴다(아래 "중단된 요청의 측정 행").
- 도구 호출은 응답 메시지의 `toolCalls`에 쌓인다. 처리될 때마다(자동 실행,
  승인, 거절) 감사 로그 한 건과 대화의 안내 메시지 한 건을 남긴다.
- 승인을 기다리는 동안에는 스트림이 돌지 않는다. `decideTool`이 결정을
  기록하고, 남은 대기 호출이 없으면 루프를 다시 돌린다. 초기 예시 대화처럼
  루프 없이 남아 있던 승인 요청은 대화 기록에서 루프를 되살려 이어 간다.
- 한도에 닿으면 마지막 응답의 호출을 `skipped`로 닫고, 이유를 적은 화면 전용
  안내 메시지(`loopStop`)를 대화 끝에 붙인다.
- 모델에게 보낼 대화 기록은 `providerHistory.ts`가 화면 상태에서 만든다.
  응답마다 들고 있는 원본 메시지(`providerMessage`)를 쓰고, 결과가 모두 있는
  도구 호출만 호출과 결과를 짝지어 넣는다.
- mock 응답이 든 대화를 실제 모델로 보내게 되면 `sendsFakeHistory`가 true가
  된다.
- `useProviderAccess`가 키를 React 상태로 들고 있는다. 이 훅은 어떤 저장소에도
  쓰지 않는다. 새로 고친 뒤에도 키를 쓰게 하는 것은 사용자가 고른 방식에 따라
  `useKeyMemory`가 한다(기본은 기억하지 않음, 아래 "키 기억"). 저장 계층이 받는
  세션 스냅숏에는 키가 들어갈 자리가 없다. 모델의 제공자가 `mock`이면 mock
  어댑터를, `anthropic`이나 `gemini`이고 그 키가 있으면 해당 어댑터를 만든다.
  실제 제공자의 어댑터는 `@/core/real`(`src/core/real.ts`)로만 만들고, `@/core`는
  내보내지 않는다(아래 "데모 빌드").
- 스트리밍 도중 멈추거나 대화를 전환하면 스트림을 끊고, 채우던 말풍선과 그
  턴에 남은 도구 호출을 닫는다. 끊긴 응답의 본문(`content`)에는 안내 문구를
  붙이지 않는다. 받은 데까지의 글자만 두고 사유를 `interruptedBy`(`user`,
  `key_change`, `reload`)에 적으며, 표시는 화면이 이 필드로 한다. 본문에 붙이면
  마크다운 표시가 그대로 보이고, 다음 요청에 모델의 말처럼 실려 간다.
- 턴은 시작할 때 만든 어댑터(그때의 키)를 끝까지 쓴다. 그래서 키를 지우거나
  바꾸면(`useProviderKeyGuard`) 그 제공자의 모델로 받던 응답을 중단으로
  마무리하고, 메모리에 있던 그 제공자의 턴을 버린다. 예전 키로는 더 요청이
  나가지 않는다. 승인 대기 중이던 호출은 대기 상태로 남고, 결정할 때 대화
  기록에서 턴을 되살린다. 새 키가 있으면 그 키로 이어 가고, 없으면 아래 "저장"
  절의 "키가 없는 동안의 결정"과 같은 흐름이 된다. 같은 키를 다시 넣거나 다른
  제공자의 키를 바꾸는 것은 영향을 주지 않는다.
- 컴포넌트는 상태를 그리고 동작만 호출한다. 타이머나 제공자 세부 사항을 직접
  다루지 않는다.

## 저장

대화, 측정 행, 감사 로그, 시스템 프롬프트를 브라우저에 저장해 새로 고쳐도
남게 한다. 서버나 외부 저장소는 쓰지 않는다. **API 키는 이 저장소에 넣지
않는다.** 키를 기억하는 일은 다른 데이터베이스의 보관함이 한다(아래 "키 기억").

### 저장소 선택: IndexedDB

| | localStorage | IndexedDB |
| --- | --- | --- |
| 한도 | 출처당 약 5MB(브라우저마다 다름) | 디스크 여유 공간의 일정 비율(보통 수백 MB 이상) |
| 쓰기 | 동기. 쓰는 동안 화면이 멈춘다 | 비동기 |
| 값 | 문자열만. 매번 전체를 `JSON.stringify` | 구조화 복제. 객체를 그대로 넣는다 |
| 부분 갱신 | 키 단위 | 키 단위, 여러 키를 한 트랜잭션으로 |

IndexedDB를 골랐다. 이유는 대화의 크기다.

- 컨텍스트가 100만 토큰인 모델을 쓰므로 대화 하나가 수 MB가 될 수 있다.
  응답마다 원본 메시지(`providerMessage`)를 함께 두고, 그 안에 생각 블록의
  서명 같은 긴 불투명한 값이 들어 있다. localStorage의 5MB는 대화 몇 개로 찬다.
- 스트리밍 중에는 상태가 계속 바뀐다. localStorage는 그때마다 전체를 문자열로
  만들어 동기로 써야 해서 입력과 스크롤이 끊긴다.
- 대화를 한 건씩 따로 넣으면 바뀐 대화만 다시 쓸 수 있고, 목록(meta)과 대화를
  한 트랜잭션으로 묶어 중간 상태가 남지 않는다.

저장 계층은 `KeyValueStore`(`readAll`, `write`) 인터페이스에만 기댄다.
브라우저에서는 `createIndexedDbStore()`를, 테스트에서는 `createMemoryStore()`를
쓴다. 메모리 구현도 IndexedDB처럼 넣고 꺼낼 때 구조화 복제를 거친다.

### 저장 형식 (버전 1)

데이터베이스 `llm-chat-console`, 객체 저장소 `session`에 키-값으로 넣는다.

| 키 | 값 |
| --- | --- |
| `meta` | `version`(지금 1), `savedAt`, `conversationIds`(목록 순서), `activeConversationId`, `selectedModelId`, `system`(시스템 프롬프트) |
| `conversation:<id>` | 대화 하나(`Conversation`). 메시지, 도구 호출과 결과, 원본 메시지, 대화별 선택 모델 |
| `telemetry` | 측정 행 배열 |
| `audit` | 감사 로그 배열 |
| `keyAudit` | 키 보관 감사 기록 배열(`KeyAuditEntry`). 없으면 빈 배열로 읽는다 |
| `settings` | `version`, `persistenceEnabled`(저장을 켰는지) |

- **중단 행을 더할 때는 버전을 올리지 않았다(1 그대로).** 측정 행에 선택
  필드 `usageStatus`와 `outcome`의 값 `"aborted"`가 늘었을 뿐이라, 예전에 저장한
  기록은 지금 모양으로도 그대로 맞는다(`usageStatus`가 없으면 사용량을 다 받은
  행이다). 버전을 올리면 옮기는 절차가 없어 기존 기록이 모두 버려진다. 반대로
  예전 코드가 새 기록을 읽으면 모르는 값이라 `corrupt`로 보고 빈 상태로
  시작하는데, 이는 버전이 달랐을 때와 같은 결과다. 있던 필드의 뜻이나 형이
  바뀌어 예전 기록을 그대로 읽으면 틀리게 되는 경우에만 올린다.
- 값의 모양이 바뀌면 `STORAGE_VERSION`을 올린다. 도구 정의(`TOOLS`)의 이름이나
  설명을 바꿀 때도 올린다. 저장된 승인 대기 턴을 이어 보낼 때 그 값이 달라져
  있으면 Anthropic의 앞부분 검사에 걸리기 때문이다.
- 불러올 때 `meta.version`이 다르면 읽지 않는다(`version_mismatch`). 모양이
  하나라도 맞지 않으면 전체를 읽지 않는다(`corrupt`). 두 경우 모두 던지지 않고
  **빈 상태로 시작**하며, 그 뒤 처음 저장할 때 읽지 못한 내용을 치운다.
- 저장된 것이 없으면(처음 방문, 전체 삭제 뒤, 저장을 꺼 둔 경우) 초기 예시
  대화로 시작한다. 이때는 내용이 바뀌기 전까지 아무것도 쓰지 않는다.
- 상태가 바뀌면 250ms 안의 변경을 모아 한 번 쓴다. 불변 갱신이라 참조가 같은
  대화는 다시 쓰지 않는다. 탭을 떠날 때(`pagehide`) 남은 변경을 내보낸다.
- 저장소를 열 수 없으면(`unavailable`) 메모리로만 동작한다.

### 불러온 대화에서 이어 보내기

다음 요청에 필요한 값은 모두 `Conversation` 안에 있고 그대로 저장된다.
응답의 원본 메시지(`providerMessage`)에 조각 순서와 불투명한 값이 들어 있어,
불러온 뒤에도 `providerHistory.ts`가 새로 고치기 전과 같은 기록을 만든다.
제공자별 테스트(`useChatSession.reload.test.ts`)가 새로 고친 경우와 아닌 경우의
요청 본문이 같은지 비교한다.

새로 고치면 사라지는 것은 키와 진행 중이던 요청뿐이다. 키는 다시 넣어야
한다(키 기억 방식을 골랐으면 그 방식대로 돌아온다. 아래 "키 기억").

### 새로 고치던 시점에 진행 중이던 것

불러온 직후 `settleRestored.ts`가 정리한다.

- **받던 중이던 응답**: 받은 데까지 남기고 중단으로 마무리한다
  (`interruptedBy: "reload"`). 그 요청마다 사용량을 알 수 없는 중단 행을 하나
  더한다(`abortedEntriesForReload`). 이렇게 정리한 상태는 다른 변경이 없어도
  한 번 저장해, 다시 불러올 때 같은 행이 그대로 돌아오게 한다.
- **예전에 본문에 붙여 저장한 중단 문구**: 불러올 때 떼고 사유를
  `interruptedBy`로 옮긴다(`liftLegacyInterruptNote`). 그대로 두면 화면에 별표가
  든 문구와 새 표시가 겹치고, 그 문구가 다음 요청에 계속 실려 간다. 붙였던
  문구는 네 가지로 정해져 있어, 응답 본문의 맨 끝에 글자 그대로 있을 때만
  뗀다. 모델이 우연히 같은 문장으로 답을 끝냈다면 그 문장이 사라질 수 있지만,
  가능성이 낮고 잃는 것이 안내 한 줄이라 감수한다. 선택 필드의 값이 늘었을
  뿐이라 저장 형식 버전은 올리지 않았다.
- **승인 대기 중이던 호출**: 그대로 두고, 불러온 뒤에 승인이나 거절을 받는다.
  결정하면 대화 기록에서 도구 루프를 되살려 이어 간다. 그 턴은 응답을 받을
  때의 시스템 프롬프트(`requestSystem`)로 보낸다.
- **키가 없는 동안의 결정**: 새로 고치면 키가 없으므로 그 제공자의 어댑터를 만들
  수 없다. 이때 `decideTool`은 결정을 기록하지 않고 false를 돌려주며, 대화 끝에
  화면 전용 안내(`keyRequired`, `localOnly`)를 한 번 붙인다. 호출은 대기 상태로
  남아 키를 넣은 뒤 다시 결정할 수 있다. 막힌 제공자는
  `approvalBlockedProviders`로 알 수 있다.
- **이어 갈 수 없는 호출**: 응답을 다 받기 전에 끊긴 호출, 자동 실행 결과가
  기록되기 전에 끊긴 호출은 `skipped`, 사유 `expired`로 닫는다.

승인 대기를 유지해도 되는 근거(2026-11-28 확인):

| 확인한 것 | 문서 |
| --- | --- |
| Anthropic: 도구 결과는 새 요청에 앞의 메시지를 그대로 두고 덧붙여 보낸다. 보내는 시한은 적혀 있지 않다 | https://platform.claude.com/docs/en/agents-and-tools/tool-use/handle-tool-calls |
| Anthropic: 앞부분 검사는 내용만 보고 세션, ID, 사용자는 보지 않는다. 같은 내용을 새 요청으로 보내면 통과한다. `system`, `tools`, 앞선 메시지가 바뀌면 실패한다 | https://platform.claude.com/docs/en/build-with-claude/preserved-thinking/prefix-checks |
| Anthropic: 생각 블록의 서명에 만료 시간은 적혀 있지 않다 | https://platform.claude.com/docs/en/build-with-claude/thinking |
| Gemini: 상태 없는 방식에서는 매 요청에 기록 전체를 보내고, 모델이 만든 스텝을 서명까지 그대로 돌려보낸다. 시한이나 서명 만료는 적혀 있지 않다 | https://ai.google.dev/gemini-api/docs/function-calling , https://ai.google.dev/gemini-api/docs/thought-signatures |

문서에 "만료되지 않는다"는 문장이 있는 것은 아니다. 시한과 만료가 적혀 있지
않고, 두 API 모두 서버에 대화를 두지 않는다는 점에서 가능하다고 판단했다.

### 끄기, 전체 삭제, 기존 비우기 동작

| 동작 | 화면 | 저장소 | 새로 고친 뒤 |
| --- | --- | --- | --- |
| 모두 비우기 (`clearAll`) | 대화, 측정, 감사 로그를 비운다 | 빈 상태를 저장한다 | 비어 있다 |
| 기본 가짜 데이터 초기화 (`restoreDefaults`) | 예시 대화로 되돌린다 | 예시 대화를 저장한다 | 예시 대화 |
| 전체 삭제 (`storage.eraseAll`) | 대화, 측정, 감사 로그, 시스템 프롬프트를 비운다 | 내용을 모두 지운다(설정만 남는다) | 처음 방문과 같다(예시 대화) |
| 저장 끄기 (`storage.setPersistenceEnabled(false)`) | 그대로 | 내용을 모두 지우고 더 쓰지 않는다 | 예시 대화, 끈 설정은 유지 |
| 저장 켜기 | 그대로 | 지금 상태를 바로 저장한다 | 그 상태 |

## 키 기억

API 키를 새로 고친 뒤에도 쓰게 한다. 방식은 전체에 하나이고 설정에서 고른다
(`KeyMemoryMode`). 기본은 지금까지와 같은 `none`이다. 제공자별 키는 제공자 ID를
이름으로 하는 묶음(`ProviderKeys`) 하나로 다루므로, 제공자가 늘어도 이 계층은
고치지 않는다.

| 방식 | 둘 곳 | 새로 고침 | 탭·브라우저를 닫으면 |
| --- | --- | --- | --- |
| `none` | 메모리(React 상태)만 | 사라진다 | 사라진다 |
| `session` | `sessionStorage`의 `llm-chat-console:provider-keys` (`{ version: 1, keys }`, 평문) | 남는다 | 사라진다 |
| `vault` | IndexedDB `llm-chat-console-keys`의 객체 저장소 `vault`, 키 `vault` (암호문) | 남는다(잠긴 채) | 남는다(잠긴 채) |

- **다른 데이터베이스다.** 보관함과 방식 설정(`settings`: `{ version: 1, mode }`)은
  대화·측정·감사 기록의 `llm-chat-console`과 다른 데이터베이스에 있다. 그래서
  세션 형식의 버전, 전체 삭제, 저장 끄기, 기본 데이터 초기화, CSV 내보내기와
  섞이지 않는다. 세션의 전체 삭제는 보관함을 지우지 않는다.
- **어떤 방식이든 평문 키를 IndexedDB에 쓰지 않는다.** `session`의 평문은
  `sessionStorage`에만 있다. 측정 행, 감사 기록, CSV, 오류, 콘솔에는 키가 들어갈
  자리가 없다. 보관함 동작의 실패는 이유 코드(`VaultError`)로만 알린다.
- 저장된 내용을 쓰고 읽는 길은 `src/storage/keyMemoryStore.ts`, 암호화는
  `src/storage/keyVault.ts`, 상태와 동작은 `src/hooks/useKeyMemory.ts`다.

### 보관함 형식 (버전 1)

| 필드 | 값 |
| --- | --- |
| `version` | 1 (`VAULT_FORMAT_VERSION`) |
| `kdf` | `{ name: "PBKDF2", hash: "SHA-256", iterations: 600000, salt }`. 솔트는 무작위 16바이트 |
| `cipher` | `{ name: "AES-GCM", iv }`. IV는 무작위 12바이트(96비트), 암호화할 때마다 새로 만든다 |
| `ciphertext` | `{ keys: { [제공자 ID]: 키 } }` JSON을 AES-GCM 256비트로 암호화한 것. 추가 인증 데이터로 `llm-chat-console/key-vault/v1`을 묶는다 |

- 암호와 암호화 키는 저장하지 않는다. 암호에서 만든 키는 추출할 수 없는
  `CryptoKey`(`extractable: false`)로 훅의 메모리(`useRef`)에만 있다.
- 평문을 한 덩어리로 암호화하므로 어느 제공자의 키가 들어 있는지도 밖에서
  보이지 않는다.
- 반복 횟수와 솔트는 기록에 함께 있으므로, 나중에 횟수를 올려도 예전 보관함은
  그 기록의 횟수로 연다. 새 횟수는 보관함을 만들거나 암호를 바꿀 때 들어간다.
- 암호는 15자 이상(코드 포인트로 센다)이고 두 번 넣어 확인한다. 이 보관함은
  암호 하나만으로 지키고, 보관함 파일을 가져간 사람이 오프라인으로 맞혀 보는
  것을 막아야 하므로 단일 인증 수단의 기준을 따랐다.

### 동작 (`useChatSession().keyMemory`)

| 동작 | 하는 일 | 감사 기록 |
| --- | --- | --- |
| `setMode("none")` | sessionStorage와 보관함에 남은 것을 지운다. 메모리의 키는 그대로 쓴다 | `mode_change` |
| `setMode("session")` | 지금 키를 sessionStorage에 쓰고 보관함을 지운다 | `mode_change` |
| `createVault(암호, 확인)` | 새 솔트로 키를 만들어 지금 키를 암호화해 둔다. sessionStorage는 지운다 | `mode_change`, `vault_create` |
| `unlock(암호)` | 연다. 메모리에 키가 없던 제공자에만 키를 넣는다. 틀리면 `wrong_passphrase`만 알린다 | `unlock` / `unlock_failed` |
| `lock()` | 암호화 키와 메모리의 API 키를 버린다 | `lock` |
| `changePassphrase(지금, 새, 확인)` | 지금 암호를 확인한 뒤 새 솔트·새 키로 다시 암호화한다 | `passphrase_change` |
| `eraseStoredKeys()` | 보관함, sessionStorage, 메모리의 키를 지우고 `none`으로 돌아간다. 암호를 잊었을 때 쓰는 길이다(복구 방법은 없다) | `erase` |

- 감사 기록(`keyAuditLogs`, `KeyAuditEntry`)에는 동작, 시각, 바뀌기 전후의
  방식만 있다. 키, 암호, 제공자 이름은 남기지 않는다. 세션 저장소의 `keyAudit`에
  저장되고, 도구 감사 로그와 함께 "모두 비우기"와 전체 삭제로 비워진다.
- 열려 있는 동안 키가 바뀌면 같은 암호화 키로 새 IV를 써서 다시 암호화한다.
  잠긴 동안 넣은 키는 메모리에만 있다가, 잠금 해제 때 보관함의 키와 합쳐 다시
  암호화된다(메모리의 것이 이긴다).
- **잠금 해제는 진행 중인 요청을 끊지 않는다.** 키가 없던 제공자에만 넣으므로
  `useProviderKeyGuard`를 거치지 않는다. 잠그기와 지우기는 가드를 거쳐 키를
  지우므로, 그 키를 쓰던 요청은 기존 동작대로 중단된다.
- 보관함이 잠긴 동안에도 mock은 그대로 쓴다.
- `vault`에서 `none`이나 `session`으로 바꾸면 보관함은 지워진다. 잠긴 채 바꾸면
  그 안의 키는 잃는다.
- 비동기 동작(만들기, 열기, 암호 바꾸기, 지우기)은 하나씩만 돈다(`busy`). 보관함
  쓰기는 차례대로 한다.

### 쓸 수 없는 환경

`SubtleCrypto`는 안전한 주소에서만 있다. `keyMemory.vaultSupport`가
`{ supported: false, reason }`이면 `vault`를 고를 수 없다.

| `reason` | 경우 |
| --- | --- |
| `insecure_context` | `http://`로 연 LAN 주소 등(`localhost`, `127.0.0.1`, `https`는 안전하다) |
| `no_webcrypto` | 브라우저에 WebCrypto가 없다 |
| `storage_unavailable` | 보관함 데이터베이스를 열 수 없다(사생활 보호 모드 등). `session`은 고를 수 있다 |

### 개발 서버 포트

`npm run dev`와 `npm run start`는 포트 3417로 고정했다. 브라우저 저장 공간은
출처(scheme, host, port)별로 나뉘므로, 같은 `localhost:3000`을 쓰는 다른 개발
프로젝트와 대화 기록이나 기억한 키가 섞이지 않게 하려는 것이다. 예전 주소에
쌓인 기록은 새 주소로 넘어오지 않는다(README).

확인한 문서(2026-11-29):

| 확인한 것 | 문서 |
| --- | --- |
| PBKDF2-HMAC-SHA256 권장 반복 횟수 600,000 | https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html |
| 단일 인증 수단인 암호의 최소 길이 15자, 솔트 32비트 이상 | https://pages.nist.gov/800-63-4/sp800-63b/authenticators/ (3.1.1.2) |
| AES-GCM IV는 96비트 권장, 같은 키로 다시 쓰지 않는다 | https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams |
| `deriveKey`의 `extractable`이 false면 내보낼 수 없다 | https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto/deriveKey |
| `SubtleCrypto`는 안전한 주소에서만 | https://developer.mozilla.org/en-US/docs/Web/API/SubtleCrypto |
| 안전한 주소: https, localhost, 127.0.0.0/8 (LAN의 http는 아니다) | https://developer.mozilla.org/en-US/docs/Web/Security/Secure_Contexts |
| sessionStorage는 새로 고침에 남고 탭을 닫으면 지워진다. 출처와 탭별로 나뉜다 | https://developer.mozilla.org/en-US/docs/Web/API/Window/sessionStorage |
| `next dev`, `next start`의 `--port` | 설치된 Next.js 16.4.6의 `node_modules/next/dist/docs/01-app/03-api-reference/06-cli/next.md` |

## 중단된 요청의 측정 행

제공자에 이미 도착한 요청은 끊어도 처리되고 청구될 수 있다. 그래서 끝나기 전에
끊긴 요청도 측정 행을 남기고, 받지 못한 사용량을 0으로 세지 않는다.

| 끊긴 경로 | 행을 남기는 곳 |
| --- | --- |
| 중단 버튼, 키를 지우거나 바꿈, 대화 전환·새 대화·대화 삭제 | `useToolTurns.cancelActive`가 끊는 순간에 남긴다 |
| 새로 고침, 탭 닫기 | 다음에 불러올 때 `abortedEntriesForReload`가 받던 중이던 응답마다 남긴다 |

- 행의 `outcome`은 `"aborted"`다. 사용량은 `usageStatus`로 구분한다.

  | `usageStatus` | 뜻 | 토큰과 비용 필드 |
  | --- | --- | --- |
  | 없음 | 제공자가 준 사용량 그대로 | 그 값 |
  | `"partial"` | 끊기기 전에 받은 데까지. 실제는 더 많을 수 있다 | 받은 값 |
  | `"unknown"` | 전혀 받지 못했다 | 0이 들어 있지만 뜻이 없다. 합계에 넣지 않는다 |

- 숫자 필드를 `null`로 두지 않고 표시 필드를 따로 둔 것은, 화면 코드가 이
  필드들을 숫자로 읽고 있어 형을 바꾸면 화면이 깨지기 때문이다. 합계는
  `summarizeTelemetry`(`src/hooks/telemetrySummary.ts`)가 낸다. 알 수 없는 행은
  더하지 않고 `unknownUsageCount`로 세며(전체와 통화별), 일부만 받은 행은 값을
  더하고 `partialUsageCount`로 센다.
- 두 어댑터는 사용량을 종료 이벤트 바로 앞에서 한 번만 준다(계약의 순서 규칙
  3, 5). 그래서 끊는 순간에는 받은 사용량이 없어 행을 `unknown`으로 남기고,
  끊긴 스트림이 마지막에 넘겨주는 `usage`가 있으면 그 행을 채워 `partial`로
  바꾼다(`useProviderStream`의 `onLateEvent`, `fillLateUsage`). Anthropic은
  `message_start`를 받은 뒤라면 입력 쪽 사용량이 온다. Gemini는 사용량이 끝날
  때만 오므로 끊기면 항상 `unknown`이다. 새로 고침으로 끊긴 요청도 항상
  `unknown`이다.
- 첫 글자 전에 끊긴 요청의 `ttftMs`는 0이다.
- 승인을 기다리는 동안에는 보내 둔 요청이 없으므로, 그때 대화를 바꾸거나 키를
  지워도 행이 생기지 않는다.
- 끝까지 온 응답인데 사용량이 없으면 그 행도 `unknown`이다.
- **오류로 끝난 요청**은 응답이 시작됐는지로 나눈다. 오류 전에 첫 응답 조각이나
  사용량을 받았으면 제공자가 처리하던 중이었으므로 중단과 같은 기준을 쓴다
  (받은 사용량이 있으면 `partial`, 없으면 `unknown`). 아무것도 받기 전에 끝난
  오류(인증 실패, 한도 초과, 과부하 응답 등 HTTP 오류)는 처리되지 않은 요청으로
  보고 전과 같이 0으로 둔다. Anthropic은 `message_start`에 입력 사용량이 있어
  도중 오류가 `partial`이 되고, Gemini는 사용량이 끝에만 와서 `unknown`이 된다.
  mock의 오류 응답은 사용량을 준 뒤 끝나므로 `partial`이다. 응답을 받기 전에
  연결이 끊긴 경우는 요청이 도착했는지 알 수 없지만 0으로 둔다(한계).
- "모두 비우기", "기본 가짜 데이터 초기화", "전체 삭제"는 측정 기록 자체를
  지우므로, 그때 끊긴 요청의 행은 남지 않는다.
- 탭을 닫고 다시 열지 않았거나 저장을 꺼 둔 채 새로 고친 경우에는 행을 남길
  곳이 없다.

## 측정 내보내기

`telemetryToCsv`(`src/core/telemetryCsv.ts`)가 측정 행을 CSV 문자열로 만든다.
훅의 `exportTelemetryCsv("conversation" | "all")`이 화면 상태에서 행을 만들어
넘긴다.

- 열: 시각, 대화 제목, 제공자, 모델, 새 입력, 출력, 캐시 읽기, 캐시 쓰기, 통화,
  비용, 첫 글자 시간(ms), 결과(정상, 오류, 중단), 사용량(전체, 일부, 알 수
  없음). "새 입력"은 캐시분을 뺀 값이다. "사용량" 열은 맨 끝에 더해, 앞의 열
  위치는 그대로다.
- 사용량이 "알 수 없음"인 행은 토큰과 비용 칸이 0이 아니라 빈칸이다.
  스프레드시트의 합계는 빈칸을 건너뛰므로, 알 수 없는 요청 수는 "사용량" 열로
  센다. 첫 글자 전에 끊긴 행은 첫 글자 시간도 빈칸이다.
- 키와 메시지 본문은 행 형식(`TelemetryCsvRow`)에 자리가 없다.
- 맨 앞에 BOM을 두어 엑셀이 UTF-8로 읽게 한다. 줄바꿈은 CRLF다.
- 따옴표, 쉼표, 줄바꿈이 든 셀은 따옴표로 감싼다. `=`, `+`, `-`, `@`, 탭, CR로
  시작하는 글자 셀은 앞에 작은따옴표를 붙여 수식으로 읽히지 않게 한다.

## 데모 빌드

공개 사이트에는 mock 전용 빌드를 올린다. `npm run build:demo`
(`scripts/demo/build.mjs`)가 환경 변수 `NEXT_PUBLIC_DEMO_MODE=1`을 켜고
`next build`를 돌린 뒤 결과물을 검사한다.

| 막는 곳 | 방법 |
| --- | --- |
| 키를 받는 통로 | `useProviderAccess.setProviderKey`가 아무 일도 하지 않는다. 키가 상태에 들어가지 않으므로 실제 모델이 목록에서 꺼진 채로 남는다 |
| 어댑터 생성 | `adapterFactoryFor`가 데모에서는 mock 말고는 만들지 않는다 |
| 키 기억 | `ChatConsole`이 데모에서는 키 저장소를 넘기지 않고, `useKeyMemory`도 데모면 저장소를 무시한다. `keyMemory.enabled`가 false이고 sessionStorage와 보관함을 읽지도 쓰지도 않는다 |
| 번들 | `next.config.ts`가 `@/core/real`을 `src/core/real.demo.ts`로 바꿔 끼운다(`turbopack.resolveAlias`). 이 파일은 SDK를 가져오지 않고 어떤 제공자에도 어댑터를 주지 않는다. 그래서 두 SDK와 어댑터 코드가 번들에 들어가지 않는다 |
| 결과물 검사 | `scripts/demo/check-bundle.mjs`가 `out/`의 모든 파일에서 제공자 API 주소(`api.anthropic.com`, `generativelanguage.googleapis.com`)와 SDK 표식을 찾고, 있으면 파일 이름을 알리며 실패한다 |

- 앞의 둘은 실행 중의 장치이고 뒤의 둘은 빌드의 장치다. 한쪽이 빠져도 다른
  쪽이 막도록 겹쳐 두었다.
- 데모 여부는 `isDemoMode()`(`src/hooks/demoMode.ts`)가 `process.env.
  NEXT_PUBLIC_DEMO_MODE`를 읽어 정한다. Next.js가 `NEXT_PUBLIC_` 값을 빌드할 때
  번들에 상수로 넣으므로 빌드한 뒤에는 바꿀 수 없다. 훅은 `isDemo`와
  `repositoryUrl`(빌드할 때 `NEXT_PUBLIC_REPOSITORY_URL`로 준 https 주소, 없으면
  null)을 돌려준다.
- 실제 어댑터를 `@/core`에서 내보내지 않는 것은, 화면과 훅이 `@/core`를 가져올
  때 SDK가 함께 딸려 오지 않게 하기 위해서다. 바꿔 끼우는 대상을 파일 하나로
  좁혀야 번들에서 확실히 빠진다. `real.ts`와 `real.demo.ts`가 같은 이름을
  내보내는지는 테스트가 본다.
- 데모 빌드는 정적 내보내기(`output: "export"`)다. 정적 내보내기에서는 Cache
  Components를 켤 수 없어 데모에서만 끈다(로컬 빌드는 그대로 켠다).
- 글꼴은 빌드할 때 내려받아 결과물에 들어가므로, 실행 중에 외부로 나가는
  요청이 없다.
- 로컬 빌드(`npm run build`)의 결과물에는 위 주소와 표식이 들어 있다. 검사가
  실제로 걸러 낸다는 것은 이렇게 확인했다.
- 확인한 문서(2026-11-28, 설치된 Next.js 16.4.6의 `node_modules/next/dist/docs`):
  `01-app/02-guides/static-exports.md`, `01-app/02-guides/environment-variables.md`,
  `01-app/03-api-reference/05-config/01-next-config-js/turbopack.md`.
- 빌드가 끝나면 `scripts/demo/headers.mjs`가 응답 헤더 설정
  (`out/staticwebapp.config.json`)을 만든다. 저장소 루트의 같은 이름 파일이
  틀이고, 결과물의 인라인 스크립트와 스타일의 해시를 채운다. 헤더의 내용과
  이유는 [SECURITY.md](SECURITY.md), 배포 절차는 [DEPLOY.md](DEPLOY.md)에 있다.
- 사이트 루트(`/`)에 올리는 것을 전제로 한다. 하위 경로 배포(`basePath`)는
  없다.

## 제공자를 추가할 때

1. `src/core/providers/<이름>.ts`에 `ProviderAdapter`를 구현한다.
2. 제공자의 스트림을 위 이벤트와 순서 규칙에 맞게 바꾼다.
3. `models.ts`에 모델과 단가를 추가하고, 확인한 날짜와 주소를 주석에 적는다.
4. 순서 규칙(정상, 도구 요청, 오류, 중단)을 테스트로 고정한다.
   `providers/mock.testkit.ts`의 `expectContractOrder`를 그대로 쓸 수 있다.
5. `src/core/real.ts`의 `realAdapterFactory`에 제공자를 추가한다. SDK를 쓰는
   코드는 이 파일을 거쳐서만 화면 쪽에 닿게 한다.

## 확인 명령

```bash
npm run dev               # 개발 서버 (http://localhost:3417, 포트 고정. 아래 "키 기억")
npm run lint
npm test                  # 제품 테스트 뒤에 작업 흐름 테스트. 실제 API를 호출하지 않는다
npm run build
npm run build:demo        # mock 전용 정적 사이트(out/), 응답 헤더 설정, 결과물 검사
npm run serve:demo        # out/을 배포용 응답 헤더로 띄운다 (http://127.0.0.1:4173)
npm run audit:history     # 공개 전 점검: 커밋 기록 전체에서 키 형태와 개인 정보를 찾는다
npm run smoke:anthropic   # 수동 점검. ANTHROPIC_API_KEY로 실제 API를 호출한다
npm run smoke:gemini      # 수동 점검. GEMINI_API_KEY로 실제 API를 호출한다
```
