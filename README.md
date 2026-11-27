# 다중 LLM 채팅 콘솔

여러 모델을 골라 대화하면서 요청마다 토큰, 캐시, 비용, 첫 글자 도달 시간을 재는 콘솔입니다. 백엔드와 로그인은 없습니다.

- **키가 없으면** 가짜 제공자(mock)로 동작합니다. 응답, 도구 호출, 측정값이 모두 브라우저 안에서 만들어지며 외부로 나가는 요청이 없습니다.
- **Anthropic이나 Gemini API 키를 넣으면** 그 키로 해당 API를 브라우저에서 직접 호출합니다. 이때만 외부 API 호출이 생기고 실제 비용이 듭니다. 한 대화 안에서 두 제공자의 모델을 바꿔 가며 보낼 수 있습니다.

## 실제 API 키를 쓸 때

이 콘솔은 **자기 컴퓨터에서 혼자 쓰는 용도**입니다.

- **키는 메모리에만 둡니다.** 설정 패널에 넣은 키는 그 탭의 React 상태에만 있고, `localStorage`, 쿠키, URL, 로그 어디에도 쓰지 않습니다. 새로 고치면 사라집니다.
- **배포한 데모는 mock 전용입니다.** 공개된 주소에서는 키를 넣지 마세요. 실제 키는 로컬에서 실행한 콘솔에만 넣습니다.
- **두 제공자의 공식 문서 모두 이 방식을 권하지 않습니다.** 브라우저에서 직접 호출하면 키가 페이지의 코드와 네트워크 요청에 그대로 드러나서, 그 페이지를 쓰는 사람과 그 페이지에서 도는 스크립트(확장 프로그램 포함)가 키를 읽을 수 있기 때문입니다. 두 문서가 권하는 구조는 키를 가진 자체 백엔드가 API를 대신 호출하는 것입니다. 여기서는 사용자가 자기 키를 자기 브라우저에 직접 넣는 경우로 한정해 이 방식을 씁니다.
- Gemini는 키를 `x-goog-api-key` 헤더로 보내며 별도의 허용 헤더가 없습니다.
- Anthropic의 브라우저 직접 호출에는 `anthropic-dangerous-direct-browser-access: true` 헤더가 필요하고, SDK의 `dangerouslyAllowBrowser` 설정이 이 헤더를 붙입니다. 데이터 미보관(ZDR) 같은 설정이 있는 조직은 이 헤더가 있어도 401을 받습니다.
- 근거: Anthropic [Browser-based applications](https://platform.claude.com/docs/en/manage-claude/authentication#browser-based-applications), Gemini [API keys](https://ai.google.dev/gemini-api/docs/api-key)

도구(`get_worker_status`, `list_recent_alerts`, `restart_service`)는 실제 모델이 호출해도 **아무것도 실행하지 않고** 고정된 가짜 결과만 돌려줍니다.

## 기술 스택

- Next.js (App Router) + React 19
- Anthropic 공식 TypeScript SDK (`@anthropic-ai/sdk`)
- Google GenAI SDK (`@google/genai`, Interactions API)
- TypeScript (`strict: true`)
- Tailwind CSS v4 (단일 스타일 시스템, CSS 모듈 미사용)
- 자체 경량 SVG 아이콘 컴포넌트 (`src/components/Icons.tsx`)

## 주요 화면 구성

1. **좌측 대화 목록 패널**: 대화 세션 전환, 새 대화 생성, 개별/전체 비우기, 초기 예시 대화 복원
2. **중앙 채팅 패널**: 사용자·모델 말풍선, 복사 가능한 코드 블록, 제공자별 모델 선택, 시스템 프롬프트, 스트리밍 출력, 오류 안내와 재시도
3. **도구 호출**: 조회 도구는 승인 없이 바로 실행하고, `restart_service`는 승인 카드에서 승인·거절을 받습니다. 결과를 모델에게 돌려보내 답을 이어 가며, 메시지 하나당 요청은 최대 5회입니다. 승인, 거절, 자동 실행은 모두 감사 로그에 남습니다.
4. **우측 요청별 측정 패널**: 요청마다 1행으로 모델, 입력·출력 토큰, 캐시 읽기·쓰기, 비용(mock은 가상 단위 CU, Anthropic과 Gemini는 USD), 첫 글자 도달 시간(TTFT)을 보여 줍니다.
5. **설정 패널**: 제공자 API 키 입력(메모리 전용)

## 디자인 선정 이유

1. 흔한 보라·파랑 템플릿을 피하고 라이트(제도지 아이보리 `#F5F2EB`·먹색)와 다크(현무암 차콜 `#121413`·미색) 바탕에 황토 테라코타와 청록 스프루스를 배색해 장시간 계측 가독성을 높였다.
2. 캐시 재사용, 도구 승인·거절, 오류를 색상뿐 아니라 아이콘·테두리 선종(실선·점선·이중선)·한글 배지로 이중 구분해 색각 이상 환경에서도 즉시 식별되게 했다.
3. 대화 본문은 `IBM Plex Sans KR`, 모델명·토큰·비용·시간·코드는 `IBM Plex Mono`(`tabular-nums`)로 분리해 측정표의 숫자 열이 흔들리지 않고 수직 정렬되게 했다.
4. 들뜬 둥근 카드 대신 `1px` 헤어라인 구획선과 `6px` 절제된 모서리, `68ch` 본문 읽기 폭을 적용해 380px 모바일 서랍부터 1440px 3단 콘솔까지 밀도 있게 정돈했다.

## 실행 및 빌드

Node.js 22.15 이상(22.x), 24.x, 또는 26 이상이 필요합니다.

```bash
npm install
npm run dev      # 개발 서버
npm run lint
npm test         # 실제 API를 호출하지 않습니다
npm run build
```

실제 키로 어댑터만 따로 확인하려면 아래 명령을 씁니다. 각각 요청 서너 건을 보내며 소액의 비용이 듭니다.

```bash
ANTHROPIC_API_KEY=<키> npm run smoke:anthropic
GEMINI_API_KEY=<키> npm run smoke:gemini
```

구조, 어댑터 계약, 폴더 담당은 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)에 있습니다.
