# 화면 작업자에게 요청하는 변경

코어 작업자가 맡지 않는 파일(`src/components/**` 중 `ChatConsole.tsx` 제외,
`src/app/**`)에 필요한 변경을 적는다. 훅과 타입은 이미 준비돼 있고, 아래가
반영되기 전에도 화면은 동작한다. 각 항목에 "지금은 이렇게 보인다"를 적었다.

- 화면에 반영된 요청은 이 문서에서 지웠다(오류 카드의 분리된 필드, 모델 목록과
  제공자 이름, 도구 호출과 결과 표시, 자동 실행 구분, 반복 한도 안내, 조회 도구
  시나리오, 시스템 프롬프트 칸, 단가 단위, Gemini 키 입력, 새 입력 열, 가짜
  기록 안내).
- 새 값은 모두 `useChatSession()`이 돌려준다. `ChatConsole.tsx`에서 새
  컴포넌트를 끼우고 그 값을 props로 넘기는 줄은 화면 작업자가 직접 고칠 수
  있다(범위는 `AGENTS.md`의 "담당"). 고친 줄은 보고와 `docs/core-requests.md`에
  적는다. 그 밖의 로직이 필요하면 `docs/core-requests.md`에 요청한다.

## 1. 저장 켜기와 끄기, 전체 삭제 (`SettingsPanel.tsx`)

대화와 측정 기록이 이 브라우저(IndexedDB)에 저장된다. 켜고 끄는 스위치와 전체
삭제 버튼이 화면에 없다. 값은 `storage` 객체에 있다.

| 값 | 뜻 |
| --- | --- |
| `storage.status` | `"loading"`(읽는 중), `"ready"`, `"unavailable"`(저장소를 쓸 수 없어 메모리로만 동작), `"off"`(저장소 없이 띄움. 테스트용) |
| `storage.persistenceEnabled` | 지금 저장하고 있는지 |
| `storage.setPersistenceEnabled(enabled)` | 켜고 끈다. **끄면 저장된 내용이 바로 지워진다.** 화면의 내용은 남는다 |
| `storage.eraseAll()` | 전체 삭제. 저장된 내용과 화면의 대화, 측정, 감사 로그, 시스템 프롬프트를 모두 비운다. 키와 저장 설정은 그대로다 |

- **저장 스위치** 옆에 "이 브라우저에만 저장된다. API 키는 저장하지 않는다"는
  설명을 둔다. 끌 때는 저장된 내용이 지워진다는 확인을 받는다.
- **전체 삭제 버튼의 문구에는 "처음 상태로 되돌린다"는 뜻이 드러나야 한다.**
  이 동작은 화면을 비우고 저장소에서도 지우므로, 새로 고치면 처음 방문했을
  때처럼 예시 대화가 다시 나온다. "모두 비우기"와 같은 말로 읽히면 안 된다.
  - 버튼 예: "전체 삭제 후 처음 상태로"
  - 확인 문구 예: "저장된 대화, 측정 기록, 감사 로그, 시스템 프롬프트를 모두
    지우고 처음 상태로 되돌립니다. 새로 고치면 예시 대화가 다시 나타납니다.
    되돌릴 수 없습니다."
- 기존 두 버튼(`ConversationSidebar.tsx`)과의 차이가 문구로 구분돼야 한다.

  | 버튼 | 화면 | 새로 고친 뒤 |
  | --- | --- | --- |
  | 모두 비우기 | 대화, 측정, 감사 로그를 비운다 | 비어 있다(빈 상태가 저장된다) |
  | 기본 가짜 데이터 초기화 | 예시 대화로 되돌린다 | 예시 대화(그 상태가 저장된다) |
  | 전체 삭제 | 시스템 프롬프트까지 비운다 | 처음 방문과 같다(예시 대화) |

- `status`가 `"unavailable"`이면 스위치를 끄고 "이 브라우저에서는 저장할 수
  없다"고 알린다.

## 2. 측정 CSV 내보내기 버튼 (`TelemetryPanel.tsx`)

- `exportTelemetryCsv(scope: "conversation" | "all"): string`. 지금 대화의 행만,
  또는 전체 행을 CSV 문자열로 준다. 맨 앞에 BOM이 들어 있다.
- 버튼 두 개(현재 대화, 전체) 또는 버튼 하나와 선택 메뉴가 필요하다.
- 내려받기는 화면에서 한다. 문자열을 고치지 말고 그대로 쓴다:
  `new Blob([csv], { type: "text/csv;charset=utf-8" })`.
  파일 이름은 `telemetry-YYYYMMDD-HHMM.csv` 정도를 권한다.
- 행이 없으면 머리글만 든 파일이 나온다. 그때는 버튼을 끈다.

## 3. 실행하지 않은 호출의 사유와 만료된 승인 카드 (`ToolApprovalCard.tsx`, `MessageFeed.tsx`)

지금 화면은 `skipped`가 된 호출의 사유를 뒤따르는 메시지에서 짐작한다
(`MessageFeed.tsx`가 `loopStop`이나 중단 문구를 찾아 `"limit" | "interrupted"`로
넘긴다). 사유가 호출에 직접 실려 있으니 그것을 쓴다.

- `ToolCallState.skipReason`: `status`가 `"skipped"`일 때 항상 있다. 타입은
  `ToolSkipReason`(`@/types/console`)이다. `ToolApprovalCard.tsx`가 같은 이름의
  타입을 따로 선언하고 있으니 그것은 지운다.

  | 값 | 뜻 | 표시 예 |
  | --- | --- | --- |
  | `limit` | 메시지 하나당 요청 한도(5회)에 닿았다 | 실행 안 함(한도) |
  | `aborted` | 사용자가 중단했거나 대화를 바꿔 턴이 버려졌다 | 실행 안 함(중단) |
  | `expired` | 응답을 다 받기 전에 새로 고쳐 이어 갈 수 없다 | 새로 고침으로 만료됨 |

- **만료된 승인 카드**: `expired`인 호출의 카드는 `decision: "rejected"`로 닫혀
  있어 지금은 "실행 안 함(한도)"로 보인다. 사용자가 거절한 것도, 한도에 닿은
  것도 아니므로 "새로 고침으로 만료됨"으로 따로 보여 주고, "같은 요청을 다시
  보내면 된다"는 안내를 붙인다.
- 승인 대기 중에 새로 고친 호출은 대부분 만료되지 않고 **대기 상태 그대로
  돌아온다.** 그 카드는 표시를 바꿀 필요가 없다(4절의 키 안내만 더한다).

## 4. 키가 없어 결정할 수 없는 승인 카드 (`ToolApprovalCard.tsx`, `MessageBubble.tsx`)

새로 고치면 키가 지워진다. 설정에서 키를 직접 지워도 같은 상태가 된다. 실제
제공자 모델의 승인 대기 카드가 남아 있는데 그 제공자의 키가 없으면, 승인이나 거절을 눌러도 **결정이 기록되지 않는다**
(`decideTool`이 false를 돌려준다). 모델에게 결과를 보낼 수 없기 때문이다.
카드는 대기 상태로 남고, 키를 넣은 뒤 다시 누르면 답이 이어진다.

지금은 누를 때 대화 끝에 안내 메시지가 한 번 붙는다(일반 모델 말풍선 모양,
기울임 글자). 누르기 전에 알 수 있게 하고, 안내를 콘솔의 메시지로 구분해야 한다.

- `approvalBlockedProviders: string[]`: 지금 대화에 승인 대기 호출이 있는데 키가
  없는 제공자의 id 목록이다. 비어 있으면 막힌 카드가 없다.
- **카드**: 그 메시지의 제공자(`getModelById(message.modelId).provider`)가 이
  목록에 있으면 승인·거절 버튼을 끄고, "○○ 키가 없다. 키를 다시 넣으면 결정할
  수 있다"는 안내와 설정을 여는 버튼을 둔다(새로 고친 경우와 키를 지운 경우
  모두에 맞는 문구로). 제공자 이름은
  `getProviderInfo(id).name`이다. 설정 패널은 `ChatComposer`가 받는
  `onOpenSettings`와 같은 것을 내려 주면 된다.
- **키를 지우거나 바꿀 때의 안내** (`SettingsPanel.tsx`): 응답을 받는 중에 그
  제공자의 키를 지우거나 다른 값으로 바꾸면 받던 응답이 중단된다. 지금은
  사용자가 멈춘 것과 같은 문구("사용자 요청으로 스트리밍이 중단되었습니다")로
  끝난다. `isGenerating`이 true일 때 키 삭제·변경 버튼 옆에 "받고 있는 응답이
  중단된다"는 안내가 있으면 좋다.
- **안내 메시지**: `keyRequired: { provider }`와 `localOnly: true`가 있는
  메시지다. `loopStop` 안내처럼 모델 답변이 아닌 콘솔의 안내로 그린다. 문구는
  `content`를 써도 되고 `keyRequired.provider`로 새로 만들어도 된다.

## 5. 불러온 대화의 표시 (`MessageBubble.tsx`, `ChatComposer.tsx`)

- **새로 고침으로 끊긴 응답**: `interruptedBy: "reload"`가 붙고 본문 끝에
  "(새로 고침으로 스트리밍이 중단되었습니다.)"가 덧붙는다. 지금은 일반 답변과
  같은 모양이다. 사용자가 직접 멈춘 응답과 구분해 보여 준다.
- **읽지 못한 저장 내용**: `storage.restoreOutcome`이 `"version_mismatch"`나
  `"corrupt"`면 "저장된 내용을 읽을 수 없어 빈 상태로 시작했다"는 안내를 한 번
  보여 준다. 그 밖의 값은 `"restored"`, `"none"`이다.
- **키를 다시 넣어야 하는 대화**: 불러온 대화에 실제 모델의 응답이 있어도 키가
  없으면 모델 선택이 mock으로 돌아가 있다. 이 상태로 보내면 mock이 답한다.
  대화의 마지막 응답이 실제 제공자의 것이고 그 키가 없으면, 입력창 근처에
  "이 대화는 ○○ 모델로 진행했다. 키를 다시 넣으면 이어 갈 수 있다"는 안내를 둔다.
  판단은 `message.modelId`의 제공자와 `providersWithKey`로 한다.
- `storage.status`가 `"loading"`인 동안에는 `ChatConsole.tsx`가 본문을 가린다
  (`invisible`, `aria-busy`). 보통 수십 ms다. 다른 표시가 필요하면 요청한다.

## 6. 무료 등급 표시를 모델 정의에서 읽는다 (`telemetryFormat.ts`)

`hasFreeTierPricing`이 모델 id 두 개를 직접 적어 두고 있다
(`FREE_TIER_MODEL_IDS`). 모델 정의에 같은 정보가 있으니 그것을 쓴다.

- `ModelInfo.hasFreeTier: boolean`(`@/core`). 모든 모델에 있다.
  `getModelById(id).hasFreeTier` 또는 목록의 `m.hasFreeTier`로 읽는다.
- true여도 `pricing`은 유료 단가이고 비용은 늘 그 단가로 계산한다. 넣은 키가
  어느 등급인지는 알 수 없으므로, "유료 요금 기준" 표시는 이 값이 true인
  모델에만 붙이면 된다.

## 7. 도구줄의 모델 선택이 좁아 단가가 잘린다 (`ComposerToolbar.tsx`)

모델 선택(`#model-selector`)의 폭이 최대 240px인데, 선택된 항목의 글자가
"이름 · 등급 설명 (입력/출력 단가 단위 · 유료 요금 기준)"이라 뒤쪽 단가가
잘린다. 380px에서는 이름도 다 보이지 않는다.

- **선택된 항목에는 짧은 이름만** 보이게 한다(`m.name`).
- **단가는 펼친 목록의 항목이나 선택 옆의 표시로** 보여 준다. 예: 선택 옆에
  `$4 / $20 · MTok` 같은 작은 글자, 좁은 화면에서는 선택 아래 줄.
- 기본 `<select>`는 선택된 항목과 목록 항목의 글자를 다르게 둘 수 없다. 옵션
  글자를 짧게 하고 단가를 옆 표시로 빼거나, 목록을 직접 그리는 선택 상자로
  바꾼다. 어느 쪽이든 키보드로 고를 수 있어야 한다.
- 키가 없어 꺼진 항목의 사유("키 미입력으로 비활성")는 목록에 남긴다.

## 8. 380px에서 상단의 제공자 표시가 잘린다 (`ConsoleHeader.tsx`)

좁은 화면에서 제목 옆의 제공자 표시가 `selectedProvider`(id)를 그대로 쓴다
(`anthropic`, `gemini`). 제목 "다중 LLM 채팅 콘솔"과 한 줄에 놓여 제목이나 표시가
잘린다.

- 좁은 화면에서는 제목을 줄이거나 제공자 표시를 아이콘과 짧은 이름으로 줄여,
  둘 다 잘리지 않게 한다.
- 표시하는 이름은 id가 아니라 `getProviderInfo(id).name`에서 만든다(짧은 이름이
  필요하면 요청한다).
- 잘려도 무엇인지 알 수 있게 `title`이나 `aria-label`에 전체 이름을 둔다.

## 9. 중단된 요청의 측정 행과 "알 수 없음" 합계 (`TelemetryTable.tsx`, `TelemetryPanel.tsx`, `telemetryFormat.ts`)

중단된 요청(중단 버튼, 키 변경, 대화 전환, 새로 고침)도 이제 측정 행을 남긴다.
제공자에 도착한 요청은 청구될 수 있는데, 사용량은 응답 끝에 오므로 대부분 받지
못한다. 받지 못한 값을 0으로 보여 주면 합계가 실제보다 적어 보인다.

**지금은 이렇게 보인다:** 중단 행이 정상 행처럼 보이고(결과 표시가 `error`가
아니면 정상으로 그린다), 토큰과 비용이 0, 첫 글자 시간이 `0ms`로 나온다. 패널의
합계와 평균 TTFT에도 0으로 들어간다.

새 필드 (`TelemetryEntry`):

| 필드 | 값 | 뜻 |
| --- | --- | --- |
| `outcome` | `"ok"`, `"error"`, **`"aborted"`** | `aborted`는 끝나기 전에 끊긴 요청 |
| `usageStatus` | 없음, `"partial"`, `"unknown"` | 없음: 받은 값 그대로. `partial`: 받은 데까지(실제는 더 많을 수 있다). `unknown`: 받지 못했다 |

`usageStatus === "unknown"`인 행의 `inputTokens`, `outputTokens`,
`cacheReadTokens`, `cacheWriteTokens`, `costCu`는 0이 들어 있지만 **뜻이 없는
값**이다. 화면이 숫자로 읽고 있어 형을 `null`로 바꾸지 않았다.

- **행 (`TelemetryTable.tsx`)**
  - `outcome === "aborted"`면 결과 칸에 "중단"을 보인다(정상, 오류와 다른 표시).
  - `usageStatus === "unknown"`이면 토큰 네 칸과 비용 칸에 `0` 대신 "알 수
    없음"(좁으면 `—`와 `title="알 수 없음"`)을 보인다. 가리는 함수:
    `isUsageUnknown(entry)` (`@/hooks/telemetrySummary`).
  - `usageStatus === "partial"`이면 값을 그대로 보이되 "이상"의 뜻이 드러나게
    한다. 예: 비용 뒤에 `+`, `title="받은 데까지의 값"`.
  - `outcome === "aborted"`이고 `ttftMs === 0`이면 첫 글자 시간에 `0ms` 대신
    `—`를 보인다(첫 글자 전에 끊겼다).
- **합계 (`TelemetryPanel.tsx`, `telemetryFormat.ts`)**
  - 합계는 `summarizeTelemetry(visibleEntries)`(`@/hooks/telemetrySummary`)로
    낸다. 알 수 없는 행을 더하지 않는다.

    | 값 | 내용 |
    | --- | --- |
    | `requestCount` | 요청 수(알 수 없는 요청 포함) |
    | `unknownUsageCount` | 사용량을 알 수 없는 요청 수 |
    | `partialUsageCount` | 일부만 받아 합계에 그만큼만 들어간 요청 수 |
    | `newInputTokens`, `outputTokens`, `cacheReadTokens`, `cacheWriteTokens` | 알 수 없는 행을 뺀 합 |
    | `byCurrency[]` | `{ currency, requestCount, cost, unknownUsageCount }`. 행에 나온 통화만, 나온 순서대로 |

  - `unknownUsageCount > 0`이면 합계 옆에 **"사용량을 알 수 없는 요청 N건"**을
    보인다. 통화별 합계에는 그 통화의 `unknownUsageCount`를 함께 보이면 어느
    합계가 적게 잡혔는지 알 수 있다. 문구 예: "실제 청구액은 더 클 수 있습니다".
  - `partialUsageCount > 0`이면 "일부만 받은 요청 M건"을 함께 보인다.
  - 평균 TTFT는 첫 글자를 받은 행만으로 낸다(`outcome === "aborted" && ttftMs === 0`
    제외).
  - `summarizeTotalsByCurrency`는 CU와 USD를 항상 돌려주지만
    `summarizeTelemetry`의 `byCurrency`는 행에 나온 통화만 준다. 빈 통화도
    보이려면 화면에서 채운다.
- **CSV (2절)**: 열이 하나 늘었다(맨 끝 "사용량": 전체, 일부, 알 수 없음).
  "결과"에는 "중단"이 더 있다. 알 수 없는 행은 토큰과 비용이 빈칸이다.
  문자열은 그대로 내려받게 하면 된다.
- 테스트 픽스처는 고치지 않아도 된다. `usageStatus`는 선택 필드다.

## 처리한 것 (`docs/core-requests.md`)

| 요청 | 처리 |
| --- | --- |
| 1. `errorCode`, `retryable` 필수 전환 | `FakeErrorData`에서 두 필드가 필수다. `providerCode`는 제공자가 식별자를 주지 않는 오류가 있어 선택 항목으로 남겼다. 저장된 대화를 불러올 때도 두 필드가 없으면 깨진 것으로 본다 |
| 2. 무료 등급 여부 | `ModelInfo.hasFreeTier: boolean`으로 넣었다. 요청은 `ModelPricing`의 선택 필드였지만, 단가가 아니라 모델의 성질이고 모든 모델이 밝히도록 필수로 했다. 쓰는 법은 위 6절 |
| 3. `skipped` 사유 | `ToolCallState.skipReason`으로 넣었다. 값은 `limit`, `aborted`에 `expired`가 더 있다. 쓰는 법은 위 3절 |
