# 다중 LLM 채팅 콘솔

여러 모델을 골라 대화하면서, 요청 한 건마다 토큰 수, 캐시 사용량, 비용, 첫 글자 도달 시간(TTFT)을 재는 콘솔입니다. 백엔드와 로그인이 없고, 모든 것이 브라우저 안에서 돕니다.

## 무엇을 하는가

- **모델을 바꿔 가며 대화합니다.** Anthropic과 Gemini 모델을 한 대화 안에서 섞어 쓸 수 있습니다.
- **요청마다 측정값을 한 줄로 남깁니다.** 모델, 입력·출력 토큰, 캐시 읽기·쓰기, 비용, TTFT가 오른쪽 측정 패널에 쌓입니다.
- **도구 호출을 왕복시킵니다.** 조회 도구(`get_worker_status`, `list_recent_alerts`)는 바로 실행하고, `restart_service`는 승인 카드에서 승인이나 거절을 받습니다. 결과를 모델에게 돌려보내 답을 이어 가며, 메시지 하나당 요청은 최대 5회입니다. 승인, 거절, 자동 실행은 감사 로그에 남습니다.
- **도구는 아무것도 실행하지 않습니다.** 실제 모델이 호출해도 고정된 가짜 결과만 돌려줍니다.
- **키가 없어도 동작합니다.** 키를 넣지 않으면 가짜 제공자(mock)가 응답, 도구 호출, 측정값을 브라우저 안에서 만들어 내고, 외부로 나가는 요청이 없습니다. mock의 비용은 가상 단위(CU)입니다.

## 실행 방법

Node.js 22.15 이상(22.x), 24.x, 또는 26 이상이 필요합니다.

```bash
npm install
npm run dev      # 개발 서버 (http://localhost:3000)
```

키 없이 열면 mock 모델로 바로 써 볼 수 있습니다. 실제 모델은 설정 패널에 API 키를 넣으면 모델 목록에 나타납니다.

```bash
npm run lint
npm test         # 실제 API를 호출하지 않습니다
npm run build
```

화면 없이 실제 키로 어댑터만 확인하려면 아래 명령을 씁니다. 각각 요청 서너 건을 보내며 소액의 비용이 듭니다. 키는 출력되지 않습니다.

```bash
ANTHROPIC_API_KEY=<키> npm run smoke:anthropic
GEMINI_API_KEY=<키> npm run smoke:gemini
```

## 키 취급 방식

- **키는 메모리에만 둡니다.** 설정 패널에 넣은 키는 그 탭의 React 상태에만 있습니다. `localStorage`, 쿠키, URL, 로그, 오류 메시지 어디에도 쓰지 않습니다.
- **키는 해당 제공자에게만 갑니다.** Anthropic 키는 `api.anthropic.com`으로, Gemini 키는 `generativelanguage.googleapis.com`으로 요청 헤더에 실려 갑니다. 이 콘솔에는 키를 받는 서버가 없습니다.
- **자기 컴퓨터에서 혼자 쓰는 용도입니다.** 공개된 주소에 올린 콘솔에는 키를 넣지 마세요. 공개 배포는 mock 전용으로 씁니다.

## 지원 모델과 단가

단가는 USD, 100만 토큰당 값입니다. 모델 이름과 단가는 **2026-11-27**에 각 제공자의 공식 문서에서 확인했습니다. 이후 바뀐 값은 반영돼 있지 않으며, 정의는 `src/core/models.ts`에 있습니다.

| 모델 | 입력 | 출력 | 캐시 읽기 | 캐시 쓰기 | 무료 등급 |
| --- | --- | --- | --- | --- | --- |
| Claude Opus 5.5 (`claude-opus-5-5`) | 4 | 20 | 0.20 | 5 | 없음 |
| Claude Sonnet 5.5 (`claude-sonnet-5-5`) | 2 | 10 | 0.10 | 2.50 | 없음 |
| Claude Haiku 5.5 (`claude-haiku-5-5`) | 0.10 | 0.50 | 0.01 | 0.125 | 없음 |
| Gemini 4 Neon (`gemini-4-neon`) | 3 | 15 | 0.15 | 해당 없음 | 없음 |
| Gemini 4 Hydrogen (`gemini-4-hydrogen`) | 1.50 | 7.50 | 0.075 | 해당 없음 | 있음 |
| Gemini 3.5 Flash-Lite (`gemini-3.5-flash-lite`) | 0.30 | 2.50 | 0.03 | 해당 없음 | 있음 |

- Claude Haiku 5.5는 전체 입력이 100,000토큰을 넘는 요청에 더 높은 단가(입력 0.50, 출력 2.50, 캐시 읽기 0.05, 캐시 쓰기 0.625)가 붙습니다.
- Anthropic의 캐시 쓰기는 5분 캐시 단가입니다.
- Gemini의 출력에는 생각 토큰이 포함됩니다. Gemini는 캐시가 자동이라 쓰기 요금이 없습니다.
- Gemini 단가는 유료 등급의 표준 요금입니다. 무료 등급 키로 써도 측정 패널에는 유료 단가로 계산한 값이 나옵니다.
- 측정 패널의 비용은 응답의 사용량에 위 단가를 곱한 추정치입니다. 실제 청구액은 각 제공자의 콘솔에서 확인하세요.
- 확인한 문서: Anthropic [모델](https://platform.claude.com/docs/en/about-claude/models/overview)·[단가](https://platform.claude.com/docs/en/about-claude/pricing), Gemini [모델](https://ai.google.dev/gemini-api/docs/models)·[단가](https://ai.google.dev/gemini-api/docs/pricing)

## 알려진 한계

- **브라우저에서 API를 직접 호출합니다.** 키가 페이지의 코드와 네트워크 요청에 그대로 드러나므로, 그 페이지에서 도는 스크립트(확장 프로그램 포함)가 키를 읽을 수 있습니다. 두 제공자의 공식 문서 모두 이 방식을 권하지 않고, 키를 가진 자체 백엔드가 대신 호출하는 구조를 권합니다. 여기서는 사용자가 자기 키를 자기 브라우저에 넣는 경우로 한정해 씁니다. ([Anthropic](https://platform.claude.com/docs/en/manage-claude/authentication#browser-based-applications), [Gemini](https://ai.google.dev/gemini-api/docs/api-key))
- **Anthropic의 브라우저 직접 호출은 조직 설정에 따라 막힙니다.** 데이터 미보관(ZDR) 같은 설정이 있는 조직은 401을 받습니다.
- **새로 고치면 사라집니다.** 키, 대화, 측정 기록, 감사 로그가 모두 메모리에만 있어, 새로 고치거나 탭을 닫으면 처음 상태로 돌아갑니다.
- **Gemini 캐시는 보장되지 않습니다.** 지정하는 방식이 아니라 자동이며, 프롬프트가 모델별 최소 길이(2,048~4,096토큰)를 넘어도 적중하지 않을 수 있습니다. 적중한 만큼만 캐시 읽기에 나타납니다.
- **날짜에 따라 단가가 바뀌는 모델은 넣지 않았습니다.** Gemini 4 Carbon·Argon, Gemini 3.8·3.6 Flash가 그렇습니다.
- **반영하지 않은 요금이 있습니다.** Anthropic의 1시간 캐시·배치·빠른 모드, Gemini의 Flex·배치·검색 연동 요금은 계산에 들어가지 않습니다.
- **실패한 요청은 자동으로 다시 보내지 않습니다.** 오류 카드에서 직접 다시 시도합니다.

## 구성

- Next.js (App Router), React 19, TypeScript (`strict`), Tailwind CSS v4
- Anthropic 공식 TypeScript SDK (`@anthropic-ai/sdk`)
- Google GenAI SDK (`@google/genai`, Interactions API)

구조, 어댑터 계약, 사용량 변환 규칙, 폴더 담당은 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.
