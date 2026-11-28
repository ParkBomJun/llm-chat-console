# 화면 작업자에게 요청하는 변경

코어 작업자가 맡지 않는 파일(`src/components/**` 중 `ChatConsole.tsx` 제외,
`src/app/**`)에 필요한 변경을 적는다. 훅과 타입은 이미 준비돼 있고, 아래가
반영되기 전에도 화면은 동작한다. 각 항목에 "지금은 이렇게 보인다"를 적었다.

- 화면 5차에서 반영된 것(중단된 응답의 표시, 오류 행의 사용량 표시, 데모
  빌드의 표시, 자체 404 페이지, `public/`의 기본 파일 정리, 페이지 제목)도
  지웠다.
- 화면에 반영된 요청은 이 문서에서 지웠다. 화면 4차에서 반영된 아홉 건(저장
  켜기·끄기와 전체 삭제, CSV 내보내기, 실행하지 않은 호출의 사유, 키 없는 승인
  카드, 불러온 대화의 표시, 무료 등급, 모델 선택 폭, 380px 제공자 표시, 중단
  행과 "알 수 없음" 합계)도 지웠다.
- 새 값은 모두 `useChatSession()`이 돌려준다. `ChatConsole.tsx`에서 새
  컴포넌트를 끼우고 그 값을 props로 넘기는 줄은 화면 작업자가 직접 고칠 수
  있다(범위는 `AGENTS.md`의 "담당"). 고친 줄은 보고와 `docs/core-requests.md`에
  적는다. 그 밖의 로직이 필요하면 `docs/core-requests.md`에 요청한다.

## 1. 보안 점검에서 지킬 것 (`src/app/**`, `MessageContent.tsx`, `public/`)

데모 빌드를 기준으로 화면에 그려지는 경로를 점검했다(`docs/SECURITY.md`). 모델
응답, 도구 결과, 대화 제목, 불러온 저장 내용이 스크립트나 HTML로 실행되는 경로는
찾지 못했다. 고칠 결함은 없고, 아래는 그 상태를 지키기 위한 것이다.

배포할 때 응답 헤더로 콘텐츠 보안 정책을 건다: 스크립트는 자기 출처와 해시가
맞는 인라인만, 연결은 자기 출처만 된다. 화면 5차의 자체 404 페이지 덕분에 인라인 스타일
예외(`'unsafe-hashes'`)가 정책에서 빠졌다. 지금 인라인 스타일은 하나도 없다.

- **값을 HTML로 넣지 않는다.** `dangerouslySetInnerHTML`, `innerHTML`은 지금
  `layout.tsx`의 테마 초기화 스크립트 한 곳뿐이다. 그 문자열에 변수나 사용자
  값을 끼워 넣지 않는다(내용이 바뀌면 해시는 빌드가 다시 계산한다).
- **응답 본문에 링크나 이미지를 그리게 되면**(`MessageContent.tsx`):
  - 주소는 `https:`와 `http:`만 받는다. `javascript:`, `data:` 등은 글자로 둔다.
  - 링크에는 `rel="noopener noreferrer"`와 `target="_blank"`를 둔다.
  - 이미지는 그리지 않는다. 다른 사이트의 이미지를 그리면 방문자의 주소가 그
    사이트로 나가고, 정책(`img-src 'self' data:`)에도 막힌다.
  - 마크다운 라이브러리를 들이면 HTML 통과 기능을 끈다.
- **값으로 `style` 속성을 만들지 않는다.** 인라인 `style` 속성은 정책에 막힌다
  (`el.style.x = …`처럼 스크립트로 바꾸는 것은 된다). 지금 컴포넌트에는 없다.
- **다른 사이트의 자원을 넣지 않는다.** 글꼴, 이미지, 스크립트, 분석 도구를
  밖에서 불러오면 정책에 막히고 화면에 오류가 난다. `next/font`처럼 빌드할 때
  결과물에 넣는 방식만 쓴다.

## 2. 대화 목록의 요약 (`ConversationSidebar.tsx`)

요청 3(중단 뒤에도 요약이 "스트리밍 중"으로 남음)을 훅에서 고쳤다. 이제
`Conversation.summaryTag`가 중단 사유에 따라 바뀐다.

| 사유 (`interruptedBy`) | `summaryTag` |
| --- | --- |
| `"user"` (중단 버튼, 대화 전환) | "중단됨" |
| `"key_change"` | "키 변경으로 중단됨" |
| `"reload"` | "새로 고침으로 중단됨" |

- 예전에 "스트리밍 중", "응답 생성 중", "진행 중"으로 저장된 중단 대화도 불러올
  때 같은 글자로 고쳐진다.
- **지금은 이렇게 보인다:** `StatusChip`이 마지막 응답에 `interruptedBy`가 있으면
  요약 대신 "응답 중단됨"을 보여 주므로 사유별 글자는 화면에 나오지 않는다.
  틀린 표시는 아니다. 사유를 목록에서도 보이게 하려면 그 보완(`displayTag`)을
  지우고 `summaryTag`를 그대로 보여 주면 된다. 어느 쪽으로 할지는 화면 쪽에서
  정한다.

## 3. 줄 끝과 `public/`

- 저장소의 글자 파일은 모두 LF로 고정했다(`.gitattributes`). Windows 클론에서
  이번 변경을 받은 뒤 작업 폴더가 깨끗할 때 `npm run eol`을 한 번 실행한다.
  `npm run doctor`의 "추적 파일의 줄 끝"이 "정상"이면 끝이다.
- 화면 테스트에서 저장소의 파일 내용을 읽어야 하면 `readFileSync` 대신
  `@/core/providers/anthropic.testkit`의 `readTextFile`을 쓴다(직접 쓰면
  `scripts/workflow/eol.test.mjs`가 실패한다). 지금 화면 테스트에는 없다.
- `public/**`는 화면 작업자 담당으로 `AGENTS.md`의 표에 넣었다. 그 안의 파일은
  넣은 그대로 공개 사이트에 올라가므로 개인 정보가 든 파일, 다른 회사의
  로고처럼 쓸 권리가 분명하지 않은 파일은 넣지 않는다.

## 4. 키 기억 설정과 잠금 해제 (`SettingsPanel.tsx`, 새 컴포넌트)

16단계에서 API 키를 새로 고친 뒤에도 쓰게 하는 동작을 훅에 넣었다. 값과 함수는
모두 `useChatSession()`의 `keyMemory`와 `keyAuditLogs`에 있다. 자세한 동작은
`docs/ARCHITECTURE.md`의 "키 기억" 절에 있다.

- **지금은 이렇게 보인다:** 고르는 칸이 없으므로 기본값 "저장 안 함"으로만
  동작한다. 화면은 예전과 같다.
- **데모 빌드에서는 아무것도 그리지 않는다.** `keyMemory.enabled`가 false면 이
  절의 화면을 모두 숨긴다(`isDemo`가 true일 때도 false다).

### 설정 화면

| 그릴 것 | 쓸 값과 함수 |
| --- | --- |
| 방식 고르기(셋 중 하나): "저장 안 함"(기본), "탭 닫을 때까지", "암호로 잠가 저장" | `keyMemory.mode` (`"none"`, `"session"`, `"vault"`). 앞의 둘은 `keyMemory.setMode("none" \| "session")` |
| "암호로 잠가 저장"을 고르면 암호 두 칸(입력, 확인)과 만들기 버튼 | `keyMemory.createVault(암호, 확인)` → `Promise<VaultResult>`. 최소 길이는 `keyMemory.minPassphraseLength`(15) |
| 고를 수 없는 환경이면 그 선택지를 끄고 이유를 보여 준다 | `keyMemory.vaultSupport`가 `{ supported: false, reason }`. `insecure_context`: "https 주소나 localhost에서만 쓸 수 있습니다", `no_webcrypto`: 브라우저가 암호화를 지원하지 않음, `storage_unavailable`: 브라우저 저장소를 열 수 없음 |
| 보관함이 열려 있을 때 "잠그기", "암호 바꾸기"(지금 암호, 새 암호, 확인) | `keyMemory.vaultState === "unlocked"`, `keyMemory.lock()`, `keyMemory.changePassphrase(지금, 새, 확인)` |
| "이 브라우저에서 키 지우기" | `keyMemory.eraseStoredKeys()`. 보관함, sessionStorage, 메모리의 키를 지우고 "저장 안 함"으로 돌아간다. 누르기 전에 한 번 확인받는다 |
| 진행 중 표시 | `keyMemory.busy`가 true면 버튼을 끈다(PBKDF2 계산에 수백 ms가 걸린다). `keyMemory.status`가 `"loading"`이면 고르는 칸을 끈다 |

안내 문구로 넣을 것:
- "탭 닫을 때까지": 새로 고쳐도 남고 탭을 닫으면 사라진다. 평문이라 이 페이지의
  스크립트는 읽을 수 있다.
- "암호로 잠가 저장": **암호를 잊으면 복구할 방법이 없다. "이 브라우저에서 키
  지우기"로 지우고 키를 다시 넣는다.**
- 보관함이 있는 채 "저장 안 함"이나 "탭 닫을 때까지"로 바꾸면 보관함이
  지워진다. 잠긴 상태에서 바꾸면 그 안의 키는 잃는다. 바꾸기 전에 확인받는다.
- 화면 문구에 제공자 API 주소를 글자로 적지 않는다(데모 빌드 검사에 걸린다).

### 잠금 해제 화면

| 그릴 것 | 쓸 값과 함수 |
| --- | --- |
| 앱을 열었을 때 보관함이 잠겨 있으면 잠금 해제 요청(암호 한 칸, 해제 버튼). 닫을 수 있어야 하고, 닫아도 mock은 쓸 수 있다 | `keyMemory.vaultState === "locked"`, `keyMemory.unlock(암호)` |
| 보관함을 읽을 수 없으면 지우고 다시 넣으라는 안내 | `keyMemory.vaultState === "unreadable"`, `keyMemory.eraseStoredKeys()` |
| 암호를 잊었을 때의 길 | 같은 화면에 "이 브라우저에서 키 지우기"와 복구 방법이 없다는 안내 |

`VaultResult`는 `{ ok: true }` 또는 `{ ok: false, error }`다. `error`별 문구:

| `error` | 문구 |
| --- | --- |
| `wrong_passphrase` | 암호가 틀렸다는 것만 알린다(남은 횟수, 힌트 없음) |
| `too_short` | 최소 길이(`minPassphraseLength`)를 알린다 |
| `mismatch` | 두 번 넣은 암호가 다르다 |
| `unsupported` | 위 `vaultSupport.reason`의 문구 |
| `unreadable` | 보관함을 읽을 수 없다. 지우고 다시 넣는다 |
| `busy`, `invalid_state`, `vault_exists`, `storage_failed` | 잠시 뒤 다시 시도하라는 일반 문구 |

- 암호 칸은 `type="password"`, `autocomplete="new-password"`(만들기·바꾸기)와
  `"current-password"`(해제)를 쓴다. 입력한 암호는 결과를 받은 뒤 칸에서 지운다.
- 암호와 키를 `console`이나 화면의 다른 곳에 내보내지 않는다.

### 감사 기록

`keyAuditLogs: KeyAuditEntry[]`(최신이 앞)는 도구 감사 로그(`auditLogs`)와 따로
쌓인다. 항목은 `id`, `timestamp`, `action`, 그리고 `mode_change`·`erase`일 때
`fromMode`, `toMode`다. 키와 암호는 들어 있지 않다.

| `action` | 문구 예 |
| --- | --- |
| `mode_change` | 키 기억 방식: (fromMode) → (toMode) |
| `vault_create` | 키 보관함을 만듦 |
| `unlock` / `unlock_failed` | 잠금 해제 / 잠금 해제 실패(암호 틀림) |
| `lock` | 잠금 |
| `passphrase_change` | 보관함 암호를 바꿈 |
| `erase` | 이 브라우저에서 키를 지움 |

- 그릴 곳은 화면 쪽에서 정한다(도구 감사 로그 아래 등). `AuditLogList`에 그대로
  섞으면 "자동 실행" 배지와 모델 표시가 맞지 않으므로 따로 그린다.
- `ChatConsole.tsx`에서 `keyMemory`, `keyAuditLogs`를 구조 분해해 넘기는 줄은
  화면 작업자가 고칠 수 있다(`AGENTS.md`의 "담당").

### 개발 서버 주소

`npm run dev`의 주소가 `http://localhost:3417`로 바뀌었다(포트 고정). 예전
`localhost:3000`의 대화 기록은 넘어오지 않는다. 화면 캡처를 찍을 때도 새 주소를
쓴다.

## 처리한 것 (`docs/core-requests.md`)

| 요청 | 처리 |
| --- | --- |
| 1. `errorCode`, `retryable` 필수 전환 | `FakeErrorData`에서 두 필드가 필수다. `providerCode`는 제공자가 식별자를 주지 않는 오류가 있어 선택 항목으로 남겼다. 저장된 대화를 불러올 때도 두 필드가 없으면 깨진 것으로 본다 |
| 2. 무료 등급 여부 | `ModelInfo.hasFreeTier: boolean`으로 넣었다. 요청은 `ModelPricing`의 선택 필드였지만, 단가가 아니라 모델의 성질이고 모든 모델이 밝히도록 필수로 했다 |
| 3. `skipped` 사유 | `ToolCallState.skipReason`으로 넣었다. 값은 `limit`, `aborted`에 `expired`가 더 있다 |

### 화면 4차의 메모

| 메모 | 처리 |
| --- | --- |
| 1. `ChatConsole.tsx`에 연결한 줄 | 적어 준 일곱 개 prop과 구조 분해 세 줄은 `AGENTS.md`의 허용 범위 안이라 그대로 둔다. 적히지 않은 변경이 하나 있었다: `<main>`의 `className`에 `min-h-0`과 `overflow-hidden`을 더한 줄. 컴포넌트를 끼우거나 값을 넘기는 줄이 아니라 허용 범위 밖이다. 본문이 넘칠 때 피드 안에서만 스크롤되게 하는 고침이라 되돌리지 않고 코어 작업자의 변경으로 받아 두었다. 다음부터 이 파일의 배치나 스타일을 바꿔야 하면 요청으로 적는다 |
| 2. Windows에서 고정 응답이 CRLF로 받아져 테스트 1건 실패 | 10단계에서 처리했다. 고정 응답을 읽는 테스트 도구가 줄 끝을 LF로 맞추고, `.gitattributes`로 `src/core/providers/__fixtures__/**`를 LF로 고정했다 |

### 화면 5차의 메모

| 메모 | 처리 |
| --- | --- |
| 1. `ChatConsole.tsx`에 연결한 줄 | 확인했다. 바뀐 여덟 줄(구조 분해에 `isDemo`, `repositoryUrl` 두 줄, `ConsoleHeader`·`SettingsPanel`·`ChatComposer`에 두 prop씩 여섯 줄)이 모두 `AGENTS.md`의 허용 범위 안이고, 적어 준 내용과 실제 변경이 같다. 적히지 않은 변경은 없었다 |
| 2. Windows에서 `src/core/real.test.ts`가 CRLF 때문에 실패 | 13단계에서 처리했다. 제안한 `split(/\r?\n/)` 대신 줄 끝을 저장소 전체에서 LF로 고정하고(`.gitattributes`), 테스트가 파일을 읽는 길을 줄 끝을 맞추는 도구 하나로 모았다. 위 3절 |
| 3. 중단 시 `summaryTag` 갱신 | 13단계에서 처리했다. `markInterrupted`가 요약을 함께 바꾼다. 위 2절 |
